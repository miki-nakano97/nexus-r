// Consultas de solo lectura para estadísticas, ranking e historial.
// Todo sale de las partidas terminadas (`finished`) con ganador: una partida cancelada o
// anulada deja de contar sola, y una corrección de resultado cambia las cifras al instante.

import type { Db, Row } from '../../db/database.ts';
import type { TeamSide } from '../teams/strategy.ts';

export type FinishedMatch = { matchId: number; number: number; teamSize: number; winner: TeamSide; finishedAt: string };
/** Una partida terminada vista desde un jugador. */
export type PlayedMatch = FinishedMatch & { team: TeamSide };
export type Standing = { discordId: string; displayName: string; played: number; wins: number };

const COUNTS = `m.status = 'finished' AND m.winner IS NOT NULL`;

const toFinished = (row: Row): FinishedMatch => ({
  matchId: Number(row.id),
  number: Number(row.number),
  teamSize: Number(row.team_size),
  winner: row.winner as TeamSide,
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
        `SELECT m.id, m.number, m.team_size, m.winner, m.finished_at, p.team
         FROM matches m JOIN match_participants p ON p.match_id = m.id
         WHERE m.guild_id = ? AND p.discord_id = ? AND p.team IS NOT NULL AND ${COUNTS}
         ORDER BY m.finished_at DESC, m.id DESC`,
      )
      .all(guildId, discordId)
      .map((row) => ({ ...toFinished(row), team: row.team as TeamSide }));
  }

  /** Partidas y victorias de cada jugador del servidor. Sin orden: lo decide quien lo pide. */
  standings(guildId: string): Standing[] {
    return this.db
      .prepare(
        `SELECT p.discord_id, pl.display_name, COUNT(*) AS played, SUM(CASE WHEN p.team = m.winner THEN 1 ELSE 0 END) AS wins
         FROM matches m JOIN match_participants p ON p.match_id = m.id JOIN players pl ON pl.discord_id = p.discord_id
         WHERE m.guild_id = ? AND p.team IS NOT NULL AND ${COUNTS}
         GROUP BY p.discord_id, pl.display_name`,
      )
      .all(guildId)
      .map((row) => ({ discordId: String(row.discord_id), displayName: String(row.display_name), played: Number(row.played), wins: Number(row.wins) }));
  }

  countFinished(guildId: string): number {
    return Number(this.db.prepare(`SELECT COUNT(*) AS n FROM matches m WHERE m.guild_id = ? AND ${COUNTS}`).get(guildId)!.n);
  }

  /** Partidas terminadas del servidor, de la más reciente a la más antigua. */
  finished(guildId: string, limit: number, offset: number): FinishedMatch[] {
    return this.db
      .prepare(`SELECT m.id, m.number, m.team_size, m.winner, m.finished_at FROM matches m WHERE m.guild_id = ? AND ${COUNTS} ORDER BY m.finished_at DESC, m.id DESC LIMIT ? OFFSET ?`)
      .all(guildId, limit, offset)
      .map(toFinished);
  }
}
