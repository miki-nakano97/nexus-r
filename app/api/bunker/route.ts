import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { isCloud, linkKey, missingTable, newToken, photoKey, safePhoto, sha256, snapshotLive } from '../../lib/cloud';
import { parseBunker } from '../../lib/bunker';

/**
 * Bunker Diario en internet. GET: el último resumen que envió el búnker de esta cuenta (o, con
 * `?foto=`, una foto de progreso). POST {action:'link'}: crea la clave de vínculo (se ve una sola vez;
 * vincular otra vez invalida la anterior). POST {action:'unlink'}: la anula y borra el resumen.
 */
export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const foto = new URL(req.url).searchParams.get('foto');
    if (foto !== null) {
      if (!safePhoto(foto)) throw new HttpError(404, 'Foto no disponible.');
      const obj = await env.BUCKET!.get(photoKey(user, foto));
      if (!obj) throw new HttpError(404, 'Foto no disponible.');
      return new Response(obj.body, { headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      } });
    }
    const cloud = isCloud(env.NEXUS_AUTH);
    try {
      const link = await env.DB!.prepare('SELECT created,last_sync FROM bunker_links WHERE user=?').bind(user).first<{ created: string; last_sync: string | null }>();
      const snap = await env.DB!.prepare('SELECT data,updated FROM bunker_snapshots WHERE user=?').bind(user).first<{ data: string; updated: string }>();
      const data = snap ? parseBunker(JSON.parse(snap.data)) : null;
      return Response.json({ cloud, link: link ? { created: link.created, lastSync: link.last_sync } : null, data, updated: snap?.updated ?? null, live: snapshotLive(snap?.updated ?? null) },
        { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      if (missingTable(e)) return Response.json({ cloud, link: null, data: null, updated: null, live: false }, { headers: { 'Cache-Control': 'no-store' } });
      throw e;
    }
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const body = await readJson(req, 1000) as { action?: string };
    if (body?.action === 'link') {
      if (!isCloud(env.NEXUS_AUTH)) throw new HttpError(409, 'El búnker se vincula desde NEXUS en internet. En este PC, NEXUS ya lo lee directamente.');
      const token = newToken();
      await env.DB!.batch([
        env.DB!.prepare('DELETE FROM bunker_links WHERE user=?').bind(user),
        env.DB!.prepare('INSERT INTO bunker_links(token_hash,user,created,last_sync) VALUES(?,?,?,NULL)').bind(await sha256(token), user, new Date().toISOString()),
      ]);
      return Response.json({ key: linkKey(new URL(req.url).origin, token) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (body?.action === 'unlink') {
      await env.DB!.batch([
        env.DB!.prepare('DELETE FROM bunker_links WHERE user=?').bind(user),
        env.DB!.prepare('DELETE FROM bunker_snapshots WHERE user=?').bind(user),
      ]);
      return Response.json({ ok: true });
    }
    throw new HttpError(400, 'Acción no válida.');
  } catch (error) { return failure(error); }
}
