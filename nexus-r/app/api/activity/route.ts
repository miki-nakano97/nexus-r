import { env } from 'cloudflare:workers';
import { authorize, failure, HttpError } from '../../lib/server';
import { listActivity } from '../../lib/activity-store';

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
    const limit = Number(params.get('limit') || 5000);
    if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw new HttpError(400, 'Límite no válido.');
    const games = await listActivity(user, since.toISOString(), limit);
    const stories = await env.DB!.prepare("SELECT id,json_extract(data,'$.title') AS title,updated FROM records WHERE user=? AND kind='story' ORDER BY updated DESC")
      .bind(user).all<{ id: string; title: string; updated: string }>();
    return Response.json({ games, stories: stories.results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
