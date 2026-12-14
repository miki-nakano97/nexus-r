import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError, readBody } from '../../lib/server';
import { byteRange, sniffFile } from '../../lib/assets';
import { ownKey, referencedKeys, userPrefix } from '../../lib/references';
import { isCloud, quotaBytes, quotaProblem } from '../../lib/cloud';

/** Lo que ocupa ya una cuenta (solo se mira en NEXUS en internet, antes de aceptar otra subida). */
async function usage(user: string) {
  let bytes = 0, files = 0, cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await env.BUCKET!.list({ prefix: userPrefix(user), cursor });
    for (const o of page.objects) { bytes += o.size; files++; }
    if (!page.truncated) break;
    cursor = page.cursor;
  }
  return { bytes, files };
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data'))
      throw new HttpError(415, 'Selecciona un archivo para subir.');
    const body = await readBody(req, 21 * 1024 * 1024);
    let form: FormData;
    try { form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData(); }
    catch { throw new HttpError(400, 'La subida está incompleta. Vuelve a seleccionar el archivo.'); }
    const file = form.get('file');
    if (!(file instanceof File) || file.size > 20 * 1024 * 1024 || !file.size)
      throw new HttpError(400, 'Selecciona un archivo de hasta 20 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffFile(bytes);
    if (!type) throw new HttpError(400, 'El archivo está incompleto o no es un PDF, PNG, JPG o WebP válido.');
    const purpose = form.get('purpose');
    if ((purpose === 'pdf' && type !== 'application/pdf') || (purpose === 'image' && !type.startsWith('image/')))
      throw new HttpError(400, purpose === 'pdf' ? 'El manuscrito debe ser un PDF.' : 'Selecciona una imagen para esta ficha.');
    if (isCloud(env.NEXUS_AUTH)) {
      const problem = quotaProblem(await usage(user), bytes.length, quotaBytes(env.NEXUS_QUOTA_MB));
      if (problem) throw new HttpError(413, problem);
    }
    const key = encodeURIComponent(user) + '/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    return Response.json({ url: '/api/files?key=' + encodeURIComponent(key) },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

async function serve(req: Request, head = false) {
  try {
    const user = await authorize(req);
    const key = new URL(req.url).searchParams.get('key') || '';
    if (!key.startsWith(encodeURIComponent(user) + '/')) throw new HttpError(404, 'Archivo no disponible.');
    const meta = await env.BUCKET!.head(key);
    if (!meta) throw new HttpError(404, 'Archivo no disponible.');
    const headers = new Headers({
      'Content-Type': meta.httpMetadata?.contentType || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes',
      'Content-Length': String(meta.size), 'ETag': meta.httpEtag,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    if (head) return new Response(null, { headers });
    const rangeHeader = req.headers.get('range');
    const useRange = rangeHeader && (!req.headers.get('if-range') || req.headers.get('if-range') === meta.httpEtag);
    const range = useRange ? byteRange(rangeHeader, meta.size) : undefined;
    if (useRange && !range) {
      headers.set('Content-Range', 'bytes */' + meta.size); headers.set('Content-Length', '0');
      return new Response(null, { status: 416, headers });
    }
    const obj = await env.BUCKET!.get(key, range ? { range } : undefined);
    if (!obj) throw new HttpError(404, 'Archivo no disponible.');
    if (range) {
      headers.set('Content-Length', String(range.length));
      headers.set('Content-Range', 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + meta.size);
    }
    return new Response(obj.body, { status: range ? 206 : 200, headers });
  } catch (error) { return failure(error); }
}

export const GET = (req: Request) => serve(req);
export const HEAD = (req: Request) => serve(req, true);


/** Only remove unreferenced uploads owned by this user. */
export async function DELETE(req: Request) {
  try {
    const user = await authorize(req);
    const key = ownKey(user, new URL(req.url).searchParams.get('key') || '');
    if ((await referencedKeys(user)).has(key))
      throw new HttpError(409, 'El archivo está en uso en una ficha. Quítalo de la ficha antes de eliminarlo.');
    await env.BUCKET!.delete(key);
    return Response.json({ ok: true });
  } catch (error) { return failure(error); }
}

