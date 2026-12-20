import { env } from 'cloudflare:workers';
import { localFileKey, type Entry } from './model';
import { HttpError } from './server';

export async function validateAttachments(entry: Entry, user: string) {
  const refs = [
    { url: entry.cover, type: 'image/' },
    ...entry.characters.map(c => ({ url: c.image, type: 'image/' })),
    ...entry.characters.flatMap(c => (c.transformations||[]).map(t=>({url:t.image,type:'image/'}))),
    { url: entry.pdf, type: 'application/pdf' },
    ...(entry.moments || []).flatMap(m => [{ url: m.video, type: 'video/' }, { url: m.poster, type: 'image/' }]),
  ];
  // Limit concurrent R2 operations for large character collections.
  for (const ref of refs) {
    if (!ref.url || ref.url.startsWith('https://')) continue;
    const key = localFileKey(ref.url);
    if (!key || !key.startsWith(encodeURIComponent(user) + '/'))
      throw new HttpError(400, 'El archivo adjunto no pertenece a tu archivo personal.');
    const object = await env.BUCKET!.head(key);
    if (!object) throw new HttpError(400, 'No se encuentra un archivo adjunto. Vuelve a subirlo.');
    if (!object.httpMetadata?.contentType?.startsWith(ref.type))
      throw new HttpError(400, ref.type === 'image/' ? 'La portada, los personajes y los momentos necesitan una imagen.' : ref.type === 'video/' ? 'Cada momento necesita un vídeo MP4.' : 'El manuscrito debe ser un PDF.');
  }
}

export function sniffFile(bytes: Uint8Array): string | null {
  const text = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
  if (bytes.length >= 12 && /^%PDF-\d\.\d/.test(text(0, 8)) &&
      new TextDecoder().decode(bytes.slice(-2048)).includes('%%EOF')) return 'application/pdf';
  if (bytes.length >= 33 &&
      [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n) &&
      text(12,16) === 'IHDR') return 'image/png';
  if (bytes.length >= 12 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
      bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217) return 'image/jpeg';
  if (bytes.length >= 20 && text(0,4) === 'RIFF' && text(8,12) === 'WEBP' &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(text(12,16))) return 'image/webp';
  return null;
}

// Marcas de MP4 (ISO BMFF) que los navegadores reproducen. QuickTime (qt) queda fuera.
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4VH', 'M4VP', 'dash', 'mp71', 'MSNV', 'f4v ']);

/**
 * Vídeo de Momentos: un MP4 entero. Las cajas de primer nivel tienen que encadenarse justo hasta el final,
 * empezar por ftyp y llevar la cabecera de la película (moov) y los datos (mdat); un archivo cortado no pasa.
 */
export function sniffVideo(bytes: Uint8Array): string | null {
  if (bytes.length < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const seen = new Set<string>();
  let at = 0, first = '';
  while (at < bytes.length) {
    if (bytes.length - at < 8) return null;
    let size = view.getUint32(at), header = 8;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (!/^[\x20-\x7e]{4}$/.test(type)) return null;
    if (size === 1) {
      if (bytes.length - at < 16) return null;
      const big = view.getBigUint64(at + 8);
      if (big > BigInt(bytes.length - at)) return null;
      size = Number(big); header = 16;
    } else if (size === 0) size = bytes.length - at;
    if (size < header || at + size > bytes.length) return null;
    if (!first) first = type;
    seen.add(type);
    at += size;
  }
  if (first !== 'ftyp' || !seen.has('moov') || !seen.has('mdat')) return null;
  return MP4_BRANDS.has(String.fromCharCode(...bytes.subarray(8, 12))) ? 'video/mp4' : null;
}

/** A single byte range, including open-ended and suffix ranges. */
export function byteRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2]) || !size) return null;
  let start: number, end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix); end = size - 1;
  } else {
    start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) return null;
    end = Math.min(end, size - 1);
  }
  return { offset: start, length: end - start + 1 };
}

