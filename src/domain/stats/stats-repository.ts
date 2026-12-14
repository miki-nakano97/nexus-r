// Consultas de solo lectura para estadísticas, ranking e historial.
// Todo sale de las partidas terminadas (`finished`) con ganador: una partida cancelada o
// anulada deja de contar sola, y una corrección de resultado cambia las cifras al instante.

import type { Db, Row } from '../../db/database.ts';
import type { TeamSide } from '../teams/strategy.ts';
import type { GameRow } from './insights.ts';

export type FinishedMatch = { matchId: number; number: number; teamSize: number; winner: TeamSide; startedAt: string | null; finishedAt: string };
/** Una partida terminada vista desde un jugador. */
export type PlayedMatch = FinishedMatch & { team: TeamSide };
/** Todas las partidas del servidor, cuenten o no para las estadísticas. */
export type MatchCounts = { total: number; finished: number; cancelled: number; active: number };

const COUNTS = `m.status = 'finished' AND m.winner IS NOT NULL`;

const toFinished = (row: Row): FinishedMatch => ({
  matchId: Number(row.id),
  number: Number(row.number),
  teamSize: Number(row.team_size),
  winner: row.winner as TeamSide,
  startedAt: row.started_at === null || row.started_at === undefined ? null : String(row.started_at),
  finishedAt: String(row.finished_at),
});

export class StatsRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** Partidas terminadas de un jugador en un servidor, de la más reciente a la más antigua. */
  playedBy(guildId: string, discordId: string): PlayedMatch[] {
    return this.db
      .prepare(
        `SELECT m.id, m.number, m.team_size, m.winner, m.started_at, m.finished_at, p.team
         FROM matches m JOIN match_participants p ON p.match_id = m.id
         WHERE m.guild_id = ? AND p.discord_id = ? AND p.team IS NOT NULL AND ${COUNTS}
         ORDER BY m.finished_at DESC, m.id DESC`,
      )
      .all(guildId, discordId)
      .map((row) => ({ ...toFinished(row), team: row.team as TeamSide }));
  }

  /** Cada jugador de cada partida terminada del servidor: la base de todas las estadísticas detalladas. */
  games(guildId: string): GameRow[] {
    return this.db
      .prepare(
        `SELECT m.id, m.number, m.team_size, m.winner, m.started_at, m.finished_at, p.team, p.discord_id, pl.display_name
         FROM matches m JOIN match_participants p ON p.match_id = m.id JOIN players pl ON pl.discord_id = p.discord_id
         WHERE m.guild_id = ? AND p.team IS NOT NULL AND ${COUNTS}
         ORDER BY m.finished_at, m.id, p.team, p.slot`,
      )
      .all(guildId)
      .map((row) => ({ ...toFinished(row), team: row.team as TeamSide, discordId: String(row.discord_id), displayName: String(row.display_name) }));
  }

  counts(guildId: string): MatchCounts {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN ${COUNTS} THEN 1 ELSE 0 END) AS finished,
                SUM(CASE WHEN m.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM matches m WHERE m.guild_id = ?`,
      )
      .get(guildId)!;
    const total = Number(row.total);
    const finished = Number(row.finished ?? 0);
    const cancelled = Number(row.cancelled ?? 0);
    return { total, finished, cancelled, active: total - finished - cancelled };
  }

  countFinished(guildId: string): number {
    return Number(this.db.prepare(`SELECT COUNT(*) AS n FROM matches m WHERE m.guild_id = ? AND ${COUNTS}`).get(guildId)!.n);
  }

  /** Partidas terminadas del servidor, de la más reciente a la más antigua. */
  finished(guildId: string, limit: number, offset: number): FinishedMatch[] {
    return this.db
      .prepare(`SELECT m.id, m.number, m.team_size, m.winner, m.started_at, m.finished_at FROM matches m WHERE m.guild_id = ? AND ${COUNTS} ORDER BY m.finished_at DESC, m.id DESC LIMIT ? OFFSET ?`)
      .all(guildId, limit, offset)
      .map(toFinished);
  }
}
