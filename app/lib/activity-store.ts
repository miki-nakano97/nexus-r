import { env } from 'cloudflare:workers';
import type { GameEvent } from './activity';

/** Rows of drizzle/0003_activity.sql; the shared type lives in ./activity (client-safe). */
export type { GameEvent };

// Steam reports whole minutes; anything below that is floating-point noise.
const EPSILON = 1e-6;

export function activityStatement(user: string, event: Omit<GameEvent, 'id'>) {
  return env.DB!.prepare('INSERT INTO game_activity (user,id,game,title,kind,at,since,delta,total,source) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(user, crypto.randomUUID(), event.game, event.title, event.kind, event.at, event.since, event.delta, event.total, event.source);
}

/** Playtime gained since the previous value, or null when nothing was played (or the total went down). */
export function playtimeGain(previous: number | undefined, current: number) {
  if (previous === undefined) return null;
  const delta = current - previous;
  return delta > EPSILON ? delta : null;
}

export async function listActivity(user: string, since: string, limit: number) {
  const rows = await env.DB!.prepare('SELECT id,game,title,kind,at,since,delta,total,source FROM game_activity WHERE user=? AND at>=? ORDER BY at DESC,id LIMIT ?')
    .bind(user, since, limit).all<GameEvent>();
  return rows.results;
}
