/**
 * NEXUS-R en internet: perfiles por cuenta y vínculo con el Bunker Diario de cada persona.
 * Lógica pura (sin `cloudflare:workers`), para que las pruebas la usen sin Worker.
 */
import { z } from 'zod';

/** El usuario del simulador local: en cada PC, el archivo de quien lo usa. */
export const LOCAL_OWNER = 'local_seedy';

export const profileSchema = z.object({
  name: z.string().trim().max(40),
  psn: z.string().trim().regex(/^([A-Za-z][A-Za-z0-9_-]{2,15})?$/, 'El usuario de PSN tiene de 3 a 16 letras, cifras, - o _.'),
});
export type Profile = z.infer<typeof profileSchema>;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const DEFAULT_NAME = 'Jugador';

/**
 * Perfil guardado o, si no hay, uno neutro: «Jugador» en este PC y el nombre del email en internet.
 * `saved` dice si la persona ya eligió su nombre (si no, Archivo le da la bienvenida y se lo pide).
 * El programa no lleva el nombre de nadie: se puede pasar a otra persona tal cual.
 */
export function profileFor(user: string, email: string, stored: unknown, fullName: string | null = null): Profile & { saved: boolean } {
  const saved = profileSchema.safeParse(stored);
  const given = (fullName ?? '').trim().split(/\s+/)[0]?.slice(0, 40) ?? '';
  const fallback: Profile = user === LOCAL_OWNER ? { name: DEFAULT_NAME, psn: '' }
    : given ? { name: given, psn: '' }
    : { name: capitalize((email.split('@')[0] || DEFAULT_NAME).replace(/[._-]+/g, ' ').trim()).slice(0, 40) || DEFAULT_NAME, psn: '' };
  if (!saved.success) return { ...fallback, saved: false };
  return { name: saved.data.name || fallback.name, psn: saved.data.psn, saved: true };
}

export const initial = (name: string) => (name.trim().charAt(0) || 'N').toUpperCase();

/** Nombres de foto que manda Bunker Diario (p. ej. 2026-11-30_115333_pesaje.jpg). */
export const safePhoto = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(jpe?g|png)$/i.test(name) && !name.includes('..');
export const photoKey = (user: string, name: string) => 'bunker/' + encodeURIComponent(user) + '/' + name;

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
export async function sha256(text: string) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
function b64url(bytes: Uint8Array) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function newToken() { return 'nxb_' + b64url(crypto.getRandomValues(new Uint8Array(32))); }
export const tokenShape = /^nxb_[A-Za-z0-9_-]{43}$/;

/** La «clave de vínculo» que se pega en Bunker Diario: NEXUS1.<origen en base64url>.<token>. */
export function linkKey(origin: string, token: string) {
  return 'NEXUS1.' + b64url(new TextEncoder().encode(origin)) + '.' + token;
}
export function parseLinkKey(key: string): { origin: string; token: string } | null {
  const m = /^NEXUS1\.([A-Za-z0-9_-]+)\.(nxb_[A-Za-z0-9_-]{43})$/.exec(key.trim());
  if (!m) return null;
  try {
    const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(m[1].length / 4) * 4, '='));
    const origin = new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)));
    const u = new URL(origin);
    if (u.protocol !== 'https:' || u.origin !== origin) return null;
    return { origin, token: m[2] };
  } catch { return null; }
}

export const bearer = (req: Request) => {
  const m = /^Bearer (nxb_[A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization') || '');
  return m ? m[1] : null;
};

/** Fotos que el resumen usa (las que tiene sentido guardar). */
export function photosIn(data: { peso: { foto: string | null }[] }) {
  return [...new Set(data.peso.map(p => p.foto).filter((f): f is string => !!f && safePhoto(f)))];
}

/** «En vivo» si el búnker envió algo en los últimos 20 minutos. */
export const snapshotLive = (updated: string | null, now = Date.now()) => !!updated && now - Date.parse(updated) < 20 * 60_000;

/** NEXUS en internet (cuentas por persona): con Google o con Cloudflare Access. En un PC, no. */
export const isCloud = (mode: string | undefined) => mode === 'google' || mode === 'access';
export const authProvider = (mode: string | undefined): 'google' | 'access' | null => mode === 'google' || mode === 'access' ? mode : null;

/** Espacio para archivos subidos (PDF e imágenes) por cuenta en internet. */
export const DEFAULT_QUOTA_MB = 500;
export const MAX_FILES = 400;
export function quotaBytes(setting: string | undefined) {
  const mb = Number(setting);
  return (Number.isFinite(mb) && mb >= 1 ? Math.min(mb, 50_000) : DEFAULT_QUOTA_MB) * 1024 * 1024;
}
const megas = (bytes: number) => { const mb = bytes / 1048576; return (mb < 10 ? mb.toFixed(1).replace('.', ',') : String(Math.round(mb))) + ' MB'; };
/** Por qué no cabe un archivo nuevo, o null si cabe. */
export function quotaProblem(used: { bytes: number; files: number }, add: number, limit: number): string | null {
  if (used.files >= MAX_FILES) return 'Has llegado al máximo de ' + MAX_FILES + ' archivos. Borra los que no uses en Tus datos.';
  if (used.bytes + add > limit) return 'No cabe: tu cuenta tiene ' + megas(limit) + ' para archivos, llevas ' + megas(used.bytes) + ' y este ocupa ' + megas(add) + '. Borra los que no uses en Tus datos.';
  return null;
}

/** Lo que hay que escribir para borrar la cuenta (evita un borrado por un clic de más). */
export const DELETE_PHRASE = 'BORRAR MI CUENTA';
/** Todas las tablas con datos de una persona (columna `user`). Al añadir una tabla, apuntarla aquí. */
export const USER_TABLES = [
  'records', 'steam_connections', 'game_activity', 'steam_achievements',
  'anime_library', 'anime_settings', 'anime_shelves', 'anime_shelf_items', 'anime_characters', 'anime_activity', 'anime_migrations', 'anime_series',
  'story_chapters', 'writing_log', 'profiles', 'bunker_links', 'bunker_snapshots', 'accounts',
] as const;

export const missingTable = (e: unknown) => /no such table/i.test(String((e as Error)?.message || e));
