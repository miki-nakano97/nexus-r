// Cifras generales del bot, de todos los servidores a la vez. Solo recuentos y nombres de
// servidor: ningún dato de jugadores. Es lo que el bot enseña a NEXUS por su API local.

import type { Db } from '../../db/database.ts';

export type GuildOverview = { guildId: string; name: string; matches: number; finished: number; active: number; cancelled: number; lastActivity: string | null };
export type RecentMatch = { guildId: string; guildName: string; number: number; teamSize: number; status: string; winner: string | null; at: string };
export type Overview = {
  players: number;
  linkedAccounts: number;
  matches: number;
  finished: number;
  active: number;
  cancelled: number;
  guilds: GuildOverview[];
  recent: RecentMatch[];
};

const LAST_CHANGE = `COALESCE(m.finished_at, m.cancelled_at, m.started_at, m.teams_at, m.closed_at, m.created_at)`;

export function readOverview(db: Db, recentLimit = 8): Overview {
  const count = (sql: string) => Number(db.prepare(sql).get()!.n);
  const guilds: GuildOverview[] = db
    .prepare(
      `SELECT g.guild_id, g.name, COUNT(m.id) AS matches,
              SUM(CASE WHEN m.status = 'finished' AND m.winner IS NOT NULL THEN 1 ELSE 0 END) AS finished,
              SUM(CASE WHEN m.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              MAX(${LAST_CHANGE}) AS last_activity
       FROM guilds g LEFT JOIN matches m ON m.guild_id = g.guild_id
       GROUP BY g.guild_id, g.name`,
    )
    .all()
    .map((row) => {
      const matches = Number(row.matches);
      const finished = Number(row.finished ?? 0);
      const cancelled = Number(row.cancelled ?? 0);
      return { guildId: String(row.guild_id), name: String(row.name), matches, finished, cancelled, active: matches - finished - cancelled, lastActivity: row.last_activity === null ? null : String(row.last_activity) };
    });
  const recent: RecentMatch[] = db
    .prepare(
      `SELECT m.number, m.team_size, m.status, m.winner, ${LAST_CHANGE} AS at, g.guild_id, g.name
       FROM matches m JOIN guilds g ON g.guild_id = m.guild_id
       ORDER BY at DESC, m.id DESC LIMIT ?`,
    )
    .all(recentLimit)
    .map((row) => ({ guildId: String(row.guild_id), guildName: String(row.name), number: Number(row.number), teamSize: Number(row.team_size), status: String(row.status), winner: row.winner === null ? null : String(row.winner), at: String(row.at) }));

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
  };
}
