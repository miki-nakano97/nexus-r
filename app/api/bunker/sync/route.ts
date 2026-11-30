import { env } from 'cloudflare:workers';
import { failure, HttpError, readBody, readJson } from '../../../lib/server';
import { bearer, photoKey, photosIn, safePhoto, sha256 } from '../../../lib/cloud';
import { sniffFile } from '../../../lib/assets';
import { parseBunker } from '../../../lib/bunker';

/**
 * Lo que envía Bunker Diario 2.3 con su clave de vínculo (`Authorization: Bearer nxb_...`), sin sesión:
 * Cloudflare Access deja pasar esta ruta y la clave es la que decide de quién es.
 * POST: el resumen (el mismo JSON de /v1/resumen). Responde qué fotos faltan.
 * PUT ?foto=<nombre>: una foto de progreso que el resumen usa (JPG o PNG, hasta 10 MB).
 */
async function owner(req: Request) {
  const token = bearer(req);
  if (!token) throw new HttpError(401, 'Falta la clave de vínculo.');
  const row = await env.DB!.prepare('SELECT user FROM bunker_links WHERE token_hash=?').bind(await sha256(token)).first<{ user: string }>();
  if (!row) throw new HttpError(401, 'Esta clave de vínculo ya no vale. Vincula el búnker otra vez desde NEXUS.');
  return row.user;
}

export async function POST(req: Request) {
  try {
    const user = await owner(req);
    const data = parseBunker(await readJson(req, 1_000_000));
    if (!data) throw new HttpError(400, 'El resumen del búnker no tiene el formato esperado.');
    const now = new Date().toISOString();
    await env.DB!.batch([
      env.DB!.prepare('INSERT INTO bunker_snapshots(user,data,updated) VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET data=excluded.data, updated=excluded.updated').bind(user, JSON.stringify(data), now),
      env.DB!.prepare('UPDATE bunker_links SET last_sync=? WHERE user=?').bind(now, user),
    ]);
    const missing: string[] = [];
    for (const name of photosIn(data)) if (!(await env.BUCKET!.head(photoKey(user, name)))) missing.push(name);
    return Response.json({ ok: true, faltan: missing }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function PUT(req: Request) {
  try {
    const user = await owner(req);
    const name = new URL(req.url).searchParams.get('foto') || '';
    if (!safePhoto(name)) throw new HttpError(400, 'Nombre de foto no válido.');
    const snap = await env.DB!.prepare('SELECT data FROM bunker_snapshots WHERE user=?').bind(user).first<{ data: string }>();
    const data = snap ? parseBunker(JSON.parse(snap.data)) : null;
    if (!data || !photosIn(data).includes(name)) throw new HttpError(409, 'Esa foto no está en el último resumen. Envía primero el resumen.');
    const bytes = await readBody(req, 10 * 1024 * 1024);
    const type = sniffFile(bytes);
    if (type !== 'image/jpeg' && type !== 'image/png') throw new HttpError(415, 'La foto debe ser JPG o PNG.');
    await env.BUCKET!.put(photoKey(user, name), bytes, { httpMetadata: { contentType: type } });
    return Response.json({ ok: true });
  } catch (error) { return failure(error); }
}
