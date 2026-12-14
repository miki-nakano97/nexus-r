import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError } from '../../lib/server';

/**
 * The achievement log saved by each Steam review (table steam_achievements).
 *  ?view=log (default)   every unlocked achievement, compact: [appid, unlocktime|0, percent|null, name, icon]
 *  ?view=game&appid=N    every achievement of one game, unlocked or not
 *  ?view=hunt            the easiest pending achievements in started games, and games one to three steps from 100 %
 * Only games still in the library are returned. Without the table (older install) every view is empty.
 */
type Row = { appid: number; apiname: string; name: string; description: string; icon: string; icon_gray: string; hidden: number; achieved: number; unlocktime: number | null; percent: number | null };
const headers = { 'Cache-Control': 'no-store' };

/** Icons live under one CDN path; sending only the file name keeps the full log small. */
export function compactIcon(appid: number, icon: string) {
  const m = icon.match(/\/steamcommunity\/public\/images\/apps\/(\d+)\/([A-Za-z0-9._-]+)$/);
  return m && Number(m[1]) === appid ? m[2] : icon;
}

async function steamIdFor(user: string) {
  const saved = await env.DB!.prepare('SELECT steam_id FROM steam_connections WHERE user=?').bind(user).all<{ steam_id: string }>();
  if (saved.results[0]) return saved.results[0].steam_id;
  const last = await env.DB!.prepare('SELECT steam_id FROM steam_achievements WHERE user=? ORDER BY updated DESC LIMIT 1').bind(user).all<{ steam_id: string }>();
  return last.results[0]?.steam_id || null;
}

async function libraryGames(user: string) {
  const rows = await env.DB!.prepare("SELECT id,json_extract(data,'$.appid') AS appid FROM records WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam'")
    .bind(user).all<{ id: string; appid: number | null }>();
  return new Map(rows.results.filter(r => Number.isInteger(r.appid)).map(r => [r.appid as number, r.id]));
}

export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const params = new URL(req.url).searchParams;
    const view = params.get('view') || 'log';
    if (!['log', 'game', 'hunt'].includes(view)) throw new HttpError(400, 'Vista no válida.');
    let steamId: string | null;
    try { steamId = await steamIdFor(user); }
    catch (error) { if (/no such table/i.test(String(error))) return Response.json({ steamId: null, games: {}, unlocks: [], achievements: [], easy: [], almost: [] }, { headers }); throw error; }
    const games = await libraryGames(user);
    const owned = (appid: number) => games.has(appid);

    if (view === 'game') {
      const appid = Number(params.get('appid'));
      if (!Number.isInteger(appid) || appid <= 0) throw new HttpError(400, 'Juego no válido.');
      if (!steamId || !owned(appid)) return Response.json({ appid, achievements: [] }, { headers });
      const rows = await env.DB!.prepare('SELECT appid,apiname,name,description,icon,icon_gray,hidden,achieved,unlocktime,percent FROM steam_achievements WHERE user=? AND steam_id=? AND appid=? ORDER BY achieved DESC,unlocktime DESC,percent DESC,name')
        .bind(user, steamId, appid).all<Row>();
      return Response.json({ appid, achievements: rows.results.map(r => ({ apiname: r.apiname, name: r.name, description: r.description, icon: r.icon, iconGray: r.icon_gray, hidden: r.hidden === 1, achieved: r.achieved === 1, unlocktime: r.unlocktime, percent: r.percent })) }, { headers });
    }

    if (view === 'hunt') {
      if (!steamId) return Response.json({ easy: [], almost: [] }, { headers });
      // One pass per query (no correlated subqueries): with ~20 000 rows a per-row EXISTS took close to a minute.
      const perGame = await env.DB!.prepare('SELECT appid,SUM(achieved) AS got,SUM(1-achieved) AS pending,MAX(CASE WHEN achieved=0 THEN COALESCE(percent,0) END) AS easiest FROM steam_achievements WHERE user=? AND steam_id=? GROUP BY appid')
        .bind(user, steamId).all<{ appid: number; got: number; pending: number; easiest: number | null }>();
      const started = perGame.results.filter(g => g.got > 0 && g.pending > 0 && owned(g.appid));
      const easy = started.length ? await env.DB!.prepare('SELECT appid,apiname,name,description,icon_gray,hidden,percent FROM steam_achievements WHERE user=? AND steam_id=? AND achieved=0 AND percent IS NOT NULL AND appid IN (SELECT value FROM json_each(?)) ORDER BY percent DESC,name LIMIT 60')
        .bind(user, steamId, JSON.stringify(started.map(g => g.appid))).all<Row>() : { results: [] as Row[] };
      const closeIds = started.filter(g => g.pending <= 3).sort((a, b) => a.pending - b.pending || (b.easiest ?? 0) - (a.easiest ?? 0) || a.appid - b.appid).map(g => g.appid).slice(0, 12);
      const pending = closeIds.length ? await env.DB!.prepare('SELECT appid,apiname,name,description,icon_gray,hidden,percent FROM steam_achievements WHERE user=? AND steam_id=? AND achieved=0 AND appid IN (SELECT value FROM json_each(?)) ORDER BY percent DESC,name')
        .bind(user, steamId, JSON.stringify(closeIds)).all<Row>() : { results: [] as Row[] };
      const item = (r: Row) => ({ appid: r.appid, game: games.get(r.appid)!, apiname: r.apiname, name: r.name, description: r.description, icon: r.icon_gray, hidden: r.hidden === 1, percent: r.percent });
      return Response.json({
        easy: easy.results.filter(r => owned(r.appid)).slice(0, 24).map(item),
        almost: closeIds.map(appid => ({ appid, game: games.get(appid)!, pending: pending.results.filter(r => r.appid === appid).map(item) })),
      }, { headers });
    }

    if (!steamId) return Response.json({ steamId: null, games: {}, unlocks: [] }, { headers });
    const rows = await env.DB!.prepare('SELECT appid,name,icon,unlocktime,percent FROM steam_achievements WHERE user=? AND steam_id=? AND achieved=1')
      .bind(user, steamId).all<Pick<Row, 'appid' | 'name' | 'icon' | 'unlocktime' | 'percent'>>();
    const present = rows.results.filter(r => owned(r.appid));
    const map: Record<string, string> = {};
    for (const r of present) map[r.appid] = games.get(r.appid)!;
    return Response.json({ steamId, games: map, unlocks: present.map(r => [r.appid, r.unlocktime || 0, r.percent ?? null, r.name, compactIcon(r.appid, r.icon)]) }, { headers });
  } catch (error) { return failure(error); }
}
