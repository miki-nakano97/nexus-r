// Persistencia de servidores, partidas y participantes. Único sitio con SQL sobre estas tablas.

import { z } from 'zod';
import type { Db, Row } from '../../db/database.ts';
import type { RankEntry } from '../../riot/client.ts';
import type { TeamSide } from '../teams/strategy.ts';

export const MATCH_STATUSES = ['open', 'closed', 'teams', 'in_progress', 'awaiting_result', 'finished', 'cancelled'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** Estados en los que la partida aún no ha empezado: un jugador solo puede estar en una así por servidor. */
export const PRE_START: readonly MatchStatus[] = ['open', 'closed', 'teams'];
/** Estados «vivos»: aparecen en /partida lista. */
export const ACTIVE: readonly MatchStatus[] = ['open', 'closed', 'teams', 'in_progress', 'awaiting_result'];

export type Match = {
  id: number;
  guildId: string;
  number: number;
  status: MatchStatus;
  formatSize: number;
  teamSize: number;
  createdBy: string;
  channelId: string | null;
  messageId: string | null;
  teamStrategy: string | null;
  createdAt: string;
  closedAt: string | null;
  teamsAt: string | null;
  startedAt: string | null;
  cancelledAt: string | null;
};

export type Participant = {
  discordId: string;
  displayName: string;
  team: TeamSide | null;
  slot: number | null;
  joinedAt: string;
  /** «Nombre#TAG» si tiene cuenta vinculada. */
  riotId: string | null;
  ranks: RankEntry[];
};

export type MatchDetails = Match & { participants: Participant[]; creatorName: string };

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
const ranksSchema = z.array(z.object({ queue: z.string(), tier: z.string(), division: z.string(), lp: z.number(), wins: z.number(), losses: z.number() }));

function parseRanks(value: unknown): RankEntry[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed = ranksSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

const toMatch = (row: Row): Match => ({
  id: Number(row.id),
  guildId: String(row.guild_id),
  number: Number(row.number),
  status: row.status as MatchStatus,
  formatSize: Number(row.format_size),
  teamSize: Number(row.team_size),
  createdBy: String(row.created_by),
  channelId: text(row.channel_id),
  messageId: text(row.message_id),
  teamStrategy: text(row.team_strategy),
  createdAt: String(row.created_at),
  closedAt: text(row.closed_at),
  teamsAt: text(row.teams_at),
  startedAt: text(row.started_at),
  cancelledAt: text(row.cancelled_at),
});

const placeholders = (list: readonly unknown[]) => list.map(() => '?').join(', ');

export class MatchRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** Crea el servidor si no existe y devuelve el número de la siguiente partida, ya reservado. */
  takeMatchNumber(guildId: string, guildName: string, now: Date): number {
    const at = now.toISOString();
    this.db
      .prepare(
        `INSERT INTO guilds (guild_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
      )
      .run(guildId, guildName, at, at);
    const row = this.db.prepare('UPDATE guilds SET next_match_number = next_match_number + 1 WHERE guild_id = ? RETURNING next_match_number - 1 AS number').get(guildId);
    return Number(row!.number);
  }

  insertMatch(input: { guildId: string; number: number; formatSize: number; createdBy: string }, now: Date): number {
    const result = this.db
      .prepare(`INSERT INTO matches (guild_id, number, status, format_size, team_size, created_by, created_at) VALUES (?, ?, 'open', ?, ?, ?, ?)`)
      .run(input.guildId, input.number, input.formatSize, input.formatSize, input.createdBy, now.toISOString());
    return Number(result.lastInsertRowid);
  }

  getMatch(id: number): Match | null {
    const row = this.db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
    return row ? toMatch(row) : null;
  }

  getDetails(id: number): MatchDetails | null {
    const match = this.getMatch(id);
    if (!match) return null;
    const participants = this.db
      .prepare(
        `SELECT p.discord_id, pl.display_name, p.team, p.slot, p.joined_at, a.game_name, a.tag_line, a.ranks
         FROM match_participants p
         JOIN players pl ON pl.discord_id = p.discord_id
         LEFT JOIN riot_accounts a ON a.discord_id = p.discord_id AND a.unlinked_at IS NULL
         WHERE p.match_id = ? ORDER BY p.id`,
      )
      .all(id)
      .map(
        (row): Participant => ({
          discordId: String(row.discord_id),
          displayName: String(row.display_name),
          team: row.team === null ? null : (row.team as TeamSide),
          slot: row.slot === null ? null : Number(row.slot),
          joinedAt: String(row.joined_at),
          riotId: row.game_name === null ? null : `${String(row.game_name)}#${String(row.tag_line)}`,
          ranks: parseRanks(row.ranks),
        }),
      );
    const creator = this.db.prepare('SELECT display_name FROM players WHERE discord_id = ?').get(match.createdBy);
    return { ...match, participants, creatorName: creator ? String(creator.display_name) : '' };
  }

  findByNumber(guildId: string, number: number): Match | null {
    const row = this.db.prepare('SELECT * FROM matches WHERE guild_id = ? AND number = ?').get(guildId, number);
    return row ? toMatch(row) : null;
  }

  listByStatus(guildId: string, statuses: readonly MatchStatus[]): Match[] {
    return this.db
      .prepare(`SELECT * FROM matches WHERE guild_id = ? AND status IN (${placeholders(statuses)}) ORDER BY number`)
      .all(guildId, ...statuses)
      .map(toMatch);
  }

  /** Otra partida sin empezar de ese servidor en la que el jugador ya está apuntado. */
  findPreStartMatchOf(guildId: string, discordId: string, exceptMatchId: number): Match | null {
    const row = this.db
      .prepare(
        `SELECT m.* FROM matches m JOIN match_participants p ON p.match_id = m.id
         WHERE m.guild_id = ? AND p.discord_id = ? AND m.id <> ? AND m.status IN (${placeholders(PRE_START)}) ORDER BY m.number LIMIT 1`,
      )
      .get(guildId, discordId, exceptMatchId, ...PRE_START);
    return row ? toMatch(row) : null;
  }

  countParticipants(matchId: number): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM match_participants WHERE match_id = ?').get(matchId)!.n);
  }

  isParticipant(matchId: number, discordId: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 AS x FROM match_participants WHERE match_id = ? AND discord_id = ?').get(matchId, discordId));
  }

  addParticipant(matchId: number, discordId: string, now: Date): void {
    this.db.prepare('INSERT INTO match_participants (match_id, discord_id, joined_at) VALUES (?, ?, ?)').run(matchId, discordId, now.toISOString());
  }

  removeParticipant(matchId: number, discordId: string): boolean {
    return Number(this.db.prepare('DELETE FROM match_participants WHERE match_id = ? AND discord_id = ?').run(matchId, discordId).changes) === 1;
  }

  setTeam(matchId: number, discordId: string, team: TeamSide, slot: number): void {
    this.db.prepare('UPDATE match_participants SET team = ?, slot = ? WHERE match_id = ? AND discord_id = ?').run(team, slot, matchId, discordId);
  }

  clearTeams(matchId: number): void {
    this.db.prepare('UPDATE match_participants SET team = NULL, slot = NULL WHERE match_id = ?').run(matchId);
  }

  /**
   * Cambia de estado solo si la partida sigue en uno de los estados esperados. Devuelve false
   * si otro clic se adelantó: así dos acciones simultáneas nunca se pisan.
   */
  transition(matchId: number, from: readonly MatchStatus[], to: MatchStatus, set: Partial<Record<'team_size' | 'team_strategy' | 'closed_at' | 'teams_at' | 'started_at' | 'cancelled_at', string | number | null>> = {}): boolean {
    const columns = Object.keys(set) as (keyof typeof set)[];
    const assignments = ['status = ?', ...columns.map((c) => `${c} = ?`)].join(', ');
    const result = this.db
      .prepare(`UPDATE matches SET ${assignments} WHERE id = ? AND status IN (${placeholders(from)})`)
      .run(to, ...columns.map((c) => set[c] ?? null), matchId, ...from);
    return Number(result.changes) === 1;
  }

  attachMessage(matchId: number, channelId: string, messageId: string): void {
    this.db.prepare('UPDATE matches SET channel_id = ?, message_id = ? WHERE id = ?').run(channelId, messageId, matchId);
  }
}
