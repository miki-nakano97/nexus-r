import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { entrySchema } from '../../lib/model';
import { validateAttachments } from '../../lib/assets';

export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const rows = await env.DB!.prepare('SELECT data FROM records WHERE user=? ORDER BY updated DESC, id ASC')
      .bind(user).all<{data:string}>();
    return Response.json({ entries: rows.results.map(r => JSON.parse(r.data)) },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const parsed = entrySchema.safeParse(await readJson(req, 2_000_000));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    const entry = parsed.data;
    delete entry.achievements; // Achievement verification is exclusively server-owned.
    await validateAttachments(entry, user);
    await env.DB!.prepare("INSERT INTO records (id,user,kind,data,updated) VALUES (?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET data=json_set(excluded.data,'$.achievements',CASE WHEN json_extract(records.data,'$.appid')=json_extract(excluded.data,'$.appid') AND json_extract(excluded.data,'$.platform')='Steam' AND excluded.kind='game' THEN json_extract(records.data,'$.achievements') ELSE NULL END),updated=excluded.updated,kind=excluded.kind")
      .bind(entry.id, user, entry.kind, JSON.stringify(entry), new Date().toISOString()).run();
    const stored=await env.DB!.prepare('SELECT data FROM records WHERE user=? AND id=?').bind(user,entry.id).all<{data:string}>();
    return Response.json({ entry: JSON.parse(stored.results[0].data) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function DELETE(req: Request) {
  try {
    const user = await authorize(req);
    const id = new URL(req.url).searchParams.get('id');
    if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new HttpError(400, 'Falta un identificador de ficha válido.');
    await env.DB!.prepare('DELETE FROM records WHERE user=? AND id=?').bind(user, id).run();
    return Response.json({ ok: true });
  } catch (error) { return failure(error); }
}

