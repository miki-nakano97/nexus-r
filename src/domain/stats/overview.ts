// Cifras generales del bot, de todos los servidores a la vez. Solo recuentos y nombres de
// servidor: ningún dato de jugadores. Es lo que el bot enseña a NEXUS por su API local.

import type { Db } from '../../db/database.ts';
import { averageMinutes, durationMinutes } from './insights.ts';

export type GuildOverview = { guildId: string; name: string; matches: number; finished: number; active: number; cancelled: number; players: number; blueWins: number; redWins: number; lastActivity: string | null };
export type RecentMatch = { guildId: string; guildName: string; number: number; teamSize: number; status: string; winner: string | null; at: string; players: number; minutes: number | null };
/** Lo que se sabe de las partidas terminadas, sumando todos los servidores. */
export type OverviewDetail = {
  blueWins: number;
  redWins: number;
  formats: { teamSize: number; matches: number }[];
  averageMinutes: number | null;
  /** Partidas terminadas por día (UTC), del más antiguo a hoy, con los días a cero. */
  daily: { day: string; matches: number }[];
  /** Jugadores distintos apuntados a alguna partida en los últimos 30 días. */
  activePlayers: number;
};
export const DAILY_DAYS = 14;
const DAY_MS = 86_400_000;
export type Overview = {
  players: number;
  linkedAccounts: number;
  matches: number;
  finished: number;
  active: number;
  cancelled: number;
  guilds: GuildOverview[];
  recent: RecentMatch[];
  detail: OverviewDetail;
};

const LAST_CHANGE = `COALESCE(m.finished_at, m.cancelled_at, m.started_at, m.teams_at, m.closed_at, m.created_at)`;

export function readOverview(db: Db, recentLimit = 8, now: Date = new Date()): Overview {
  const count = (sql: string) => Number(db.prepare(sql).get()!.n);
  const guilds: GuildOverview[] = db
    .prepare(
      `SELECT g.guild_id, g.name, COUNT(m.id) AS matches,
              SUM(CASE WHEN m.status = 'finished' AND m.winner IS NOT NULL THEN 1 ELSE 0 END) AS finished,
              SUM(CASE WHEN m.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              SUM(CASE WHEN m.status = 'finished' AND m.winner = 'blue' THEN 1 ELSE 0 END) AS blue_wins,
              SUM(CASE WHEN m.status = 'finished' AND m.winner = 'red' THEN 1 ELSE 0 END) AS red_wins,
              (SELECT COUNT(DISTINCT p.discord_id) FROM match_participants p JOIN matches pm ON pm.id = p.match_id WHERE pm.guild_id = g.guild_id AND pm.status <> 'cancelled') AS players,
              MAX(${LAST_CHANGE}) AS last_activity
       FROM guilds g LEFT JOIN matches m ON m.guild_id = g.guild_id
       GROUP BY g.guild_id, g.name`,
    )
    .all()
    .map((row) => {
      const matches = Number(row.matches);
      const finished = Number(row.finished ?? 0);
      const cancelled = Number(row.cancelled ?? 0);
      return { guildId: String(row.guild_id), name: String(row.name), matches, finished, cancelled, active: matches - finished - cancelled, players: Number(row.players ?? 0), blueWins: Number(row.blue_wins ?? 0), redWins: Number(row.red_wins ?? 0), lastActivity: row.last_activity === null ? null : String(row.last_activity) };
    });
  const recent: RecentMatch[] = db
    .prepare(
      `SELECT m.number, m.team_size, m.status, m.winner, m.started_at, m.finished_at, ${LAST_CHANGE} AS at, g.guild_id, g.name,
              (SELECT COUNT(*) FROM match_participants p WHERE p.match_id = m.id) AS players
       FROM matches m JOIN guilds g ON g.guild_id = m.guild_id
       ORDER BY at DESC, m.id DESC LIMIT ?`,
    )
    .all(recentLimit)
    .map((row) => ({ guildId: String(row.guild_id), guildName: String(row.name), number: Number(row.number), teamSize: Number(row.team_size), status: String(row.status), winner: row.winner === null ? null : String(row.winner), at: String(row.at), players: Number(row.players), minutes: row.status === 'finished' ? durationMinutes(row.started_at === null ? null : String(row.started_at), row.finished_at === null ? null : String(row.finished_at)) : null }));

  // Detalle de las partidas terminadas: lados, formatos, duración y actividad por día.
  const finishedRows = db
    .prepare(`SELECT m.team_size, m.started_at, m.finished_at FROM matches m WHERE m.status = 'finished' AND m.winner IS NOT NULL`)
    .all()
    .map((row) => ({ teamSize: Number(row.team_size), startedAt: row.started_at === null ? null : String(row.started_at), finishedAt: String(row.finished_at) }));
  const formats = new Map<number, number>();
  const perDay = new Map<string, number>();
  for (const row of finishedRows) {
    formats.set(row.teamSize, (formats.get(row.teamSize) ?? 0) + 1);
    const day = row.finishedAt.slice(0, 10);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const daily = Array.from({ length: DAILY_DAYS }, (_, index) => {
    const day = new Date(now.getTime() - (DAILY_DAYS - 1 - index) * DAY_MS).toISOString().slice(0, 10);
    return { day, matches: perDay.get(day) ?? 0 };
  });
  const activePlayers = Number(
    db
      .prepare(`SELECT COUNT(DISTINCT p.discord_id) AS n FROM match_participants p JOIN matches m ON m.id = p.match_id WHERE m.status <> 'cancelled' AND ${LAST_CHANGE} >= ?`)
      .get(new Date(now.getTime() - 30 * DAY_MS).toISOString())!.n,
  );

  const sum = (key: 'matches' | 'finished' | 'active' | 'cancelled') => guilds.reduce((total, guild) => total + guild[key], 0);
  return {
    players: count('SELECT COUNT(*) AS n FROM players'),
    linkedAccounts: count('SELECT COUNT(*) AS n FROM riot_accounts WHERE unlinked_at IS NULL'),
    matches: sum('matches'),
    finished: sum('finished'),
    active: sum('active'),
    cancelled: sum('cancelled'),
    guilds,
    recent,
    detail: {
      blueWins: guilds.reduce((total, guild) => total + guild.blueWins, 0),
      redWins: guilds.reduce((total, guild) => total + guild.redWins, 0),
      formats: [...formats.entries()].map(([teamSize, matches]) => ({ teamSize, matches })).sort((x, y) => y.matches - x.matches || y.teamSize - x.teamSize),
      averageMinutes: averageMinutes(finishedRows),
      daily,
      activePlayers,
    },
  };
}
