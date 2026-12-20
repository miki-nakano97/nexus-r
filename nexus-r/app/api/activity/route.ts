import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError } from '../../lib/server';
import { listActivity,type GameEvent } from '../../lib/activity-store';

/**
 * Gaming history plus the last edit of each story, for the activity feed and the yearly report.
 * ?since=<ISO date> (default: 400 days ago), ?limit=<1..5000> (default 5000).
 */
export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const params = new URL(req.url).searchParams;
    const sinceParam = params.get('since');
    const since = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 400 * 86400000);
    if (!Number.isFinite(since.getTime())) throw new HttpError(400, 'Fecha de inicio no válida.');
    // Calendar boundaries come from the user's local midnight, converted to UTC.
    if (params.get('calendar') === '1') {
      const end = new Date(params.get('until') || '');
      if (!sinceParam || !Number.isFinite(end.getTime()) || end <= since || +end - +since > 367 * 86400000)
        throw new HttpError(400, 'Intervalo del calendario no válido.');
      const before = params.get('before') || end.toISOString();
      const cursor = params.get('cursor') || '';
      if (!Number.isFinite(Date.parse(before)) || before !== new Date(before).toISOString() ||
          before > end.toISOString() || before < since.toISOString() || cursor.length > 100)
        throw new HttpError(400, 'Posición del calendario no válida.');
      const first = await env.DB!.prepare('SELECT min(at) AS at FROM game_activity WHERE user=?')
        .bind(user).first<{at:string|null}>();
      const rows = await env.DB!.prepare(
        'SELECT id,game,title,kind,at,since,delta,total,source FROM game_activity WHERE user=? AND at>=? AND at<? AND (at<? OR (at=? AND id>?)) ORDER BY at DESC,id ASC LIMIT 1001'
      ).bind(user,since.toISOString(),end.toISOString(),before,before,cursor).all<GameEvent>();
      return Response.json({first:first?.at??null,games:rows.results.slice(0,1000),more:rows.results.length>1000},
        {headers:{'Cache-Control':'no-store'}});
    }
    const limit = Number(params.get('limit') || 5000);
    if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw new HttpError(400, 'Límite no válido.');
    const games = await listActivity(user, since.toISOString(), limit);
    const stories = await env.DB!.prepare("SELECT id,json_extract(data,'$.title') AS title,updated FROM records WHERE user=? AND kind='story' ORDER BY updated DESC")
      .bind(user).all<{ id: string; title: string; updated: string }>();
    return Response.json({ games, stories: stories.results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
