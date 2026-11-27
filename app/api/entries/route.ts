import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { entrySchema } from '../../lib/model';
import { validateAttachments } from '../../lib/assets';
import { activityStatement, playtimeGain } from '../../lib/activity-store';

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
    // Manual playtime (PlayStation and other non-Steam games) also feeds the history. Steam hours
    // come from Steam, so editing them by hand records nothing: the next sync would undo it.
    const previous = await env.DB!.prepare('SELECT kind,data FROM records WHERE user=? AND id=?').bind(user, entry.id).all<{kind:string,data:string}>();
    const old = previous.results[0]?.kind === 'game' ? JSON.parse(previous.results[0].data) as { platform?: string; hours?: number } : null;
    const manualGain = entry.kind === 'game' && entry.platform !== 'Steam' && old && old.platform === entry.platform ? playtimeGain(old.hours, entry.hours) : null;
    const now = new Date().toISOString();
    await env.DB!.batch([
      env.DB!.prepare("INSERT INTO records (id,user,kind,data,updated) VALUES (?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET data=json_set(excluded.data,'$.achievements',CASE WHEN json_extract(records.data,'$.appid')=json_extract(excluded.data,'$.appid') AND json_extract(excluded.data,'$.platform')='Steam' AND excluded.kind='game' THEN json_extract(records.data,'$.achievements') ELSE NULL END),updated=excluded.updated,kind=excluded.kind")
        .bind(entry.id, user, entry.kind, JSON.stringify(entry), now),
      ...(manualGain === null ? [] : [activityStatement(user, { game: entry.id, title: entry.title, kind: 'playtime', at: now, since: null, delta: manualGain, total: entry.hours, source: 'manual' })]),
    ]);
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
    // A story takes its chapters with it; the writing history keeps its own titles, like game_activity.
    try { await env.DB!.prepare('DELETE FROM story_chapters WHERE user=? AND story=?').bind(user, id).run(); }
    catch (error) { if (!/no such table/i.test(String(error))) throw error; }
    return Response.json({ ok: true });
  } catch (error) { return failure(error); }
}

