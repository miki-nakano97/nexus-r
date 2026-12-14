// Reglas de una partida, de la creación al comienzo. No sabe nada de Discord.
//
//   open ──cerrar──▶ closed ──sortear──▶ teams ──empezar──▶ in_progress
//     ▲                 │                  │ ▲
//     └──── reabrir ────┴──────────────────┘ └─ volver a sortear
//   cualquiera de ellos ──cancelar──▶ cancelled
//
// Cada operación es una transacción síncrona que comprueba el estado antes de cambiarlo:
// dos clics a la vez nunca apuntan a alguien dos veces ni dejan equipos a medias.

import { recordAudit } from '../../audit/audit-log.ts';
import { transaction, type Db } from '../../db/database.ts';
import { PlayerRepository } from '../players/player-repository.ts';
import { randomStrategy, type Rng, type TeamStrategy } from '../teams/strategy.ts';
import { ACTIVE, MatchRepository, PRE_START, type Match, type MatchDetails, type MatchStatus } from './match-repository.ts';

export const TEAM_SIZES = [5, 4, 3, 2, 1] as const;
export const DEFAULT_TEAM_SIZE = 5;

/** Quién pide la acción. `isAdmin` lo decide la capa de Discord (permiso «Gestionar servidor»). */
export type Actor = { id: string; isAdmin: boolean };
export type PlayerRef = { id: string; displayName: string };

export type MatchError =
  | 'not_found'
  | 'not_open' // ya no admite inscripciones
  | 'full'
  | 'already_joined'
  | 'in_other_match' // ya está en otra partida sin empezar de este servidor (`other`)
  | 'not_joined'
  | 'forbidden' // solo quien la creó o un administrador
  | 'wrong_state' // la partida no está en el estado que pide la acción
  | 'too_few'
  | 'odd_count' // número impar de jugadores: no se pueden hacer dos equipos
  | 'needs_confirmation' // faltan jugadores: hay que confirmar el cierre con un formato menor
  | 'not_participant' // el resultado solo lo indican y confirman los jugadores de la partida
  | 'already_voted' // ya había confirmado ese resultado
  | 'same_result'; // la corrección no cambia nada

/** `match` trae el estado actual siempre que la partida exista, también en los errores, para refrescar la pantalla. */
export type MatchResult = { ok: true; match: MatchDetails } | { ok: false; error: MatchError; match: MatchDetails | null; other?: number; count?: number };

/** Resultado correcto con el estado actual de la partida. Lo comparten MatchService y ResultService. */
export const okResult = (repo: MatchRepository, matchId: number): MatchResult => ({ ok: true, match: repo.getDetails(matchId)! });
export const failResult = (repo: MatchRepository, error: MatchError, match: { id: number } | null): { ok: false; error: MatchError; match: MatchDetails | null } => ({ ok: false, error, match: match ? repo.getDetails(match.id) : null });

export type MatchServiceOptions = { db: Db; now?: () => Date; rng?: Rng; strategy?: TeamStrategy };

export class MatchService {
  private readonly db: Db;
  private readonly repo: MatchRepository;
  private readonly players: PlayerRepository;
  private readonly now: () => Date;
  private readonly rng: Rng;
  private readonly strategy: TeamStrategy;

  constructor(options: MatchServiceOptions) {
    this.db = options.db;
    this.repo = new MatchRepository(options.db);
    this.players = new PlayerRepository(options.db);
    this.now = options.now ?? (() => new Date());
    this.rng = options.rng ?? Math.random;
    this.strategy = options.strategy ?? randomStrategy;
  }

  get(matchId: number): MatchDetails | null {
    return this.repo.getDetails(matchId);
  }

  getByNumber(guildId: string, number: number): MatchDetails | null {
    const match = this.repo.findByNumber(guildId, number);
    return match ? this.repo.getDetails(match.id) : null;
  }

  /** Partidas vivas del servidor (de abiertas a en juego), por número. */
  listActive(guildId: string): MatchDetails[] {
    return this.repo.listByStatus(guildId, ACTIVE).map((m) => this.repo.getDetails(m.id)!);
  }

  listOpen(guildId: string): Match[] {
    return this.repo.listByStatus(guildId, ['open']);
  }

  canManage(match: Match, actor: Actor): boolean {
    return actor.isAdmin || match.createdBy === actor.id;
  }

  /** Crea la partida. Quien la crea queda apuntado, salvo que ya esté en otra sin empezar. */
  create(input: { guildId: string; guildName: string; creator: PlayerRef; teamSize?: number }): MatchDetails {
    const teamSize = input.teamSize ?? DEFAULT_TEAM_SIZE;
    if (!(TEAM_SIZES as readonly number[]).includes(teamSize)) throw new RangeError(`Formato no admitido: ${teamSize}`);
    const now = this.now();
    return transaction(this.db, () => {
      this.players.upsertPlayer(input.creator.id, input.creator.displayName, now);
      const number = this.repo.takeMatchNumber(input.guildId, input.guildName, now);
      const id = this.repo.insertMatch({ guildId: input.guildId, number, formatSize: teamSize, createdBy: input.creator.id }, now);
      if (!this.repo.findPreStartMatchOf(input.guildId, input.creator.id, id)) this.repo.addParticipant(id, input.creator.id, now);
      return this.repo.getDetails(id)!;
    });
  }

  /** Recuerda en qué mensaje de Discord vive la partida, para poder actualizarlo después. */
  attachMessage(matchId: number, channelId: string, messageId: string): void {
    this.repo.attachMessage(matchId, channelId, messageId);
  }

  join(matchId: number, player: PlayerRef): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (match.status !== 'open') return this.fail('not_open', match);
      if (this.repo.isParticipant(matchId, player.id)) return this.fail('already_joined', match);
      if (this.repo.countParticipants(matchId) >= match.teamSize * 2) return this.fail('full', match);
      const other = this.repo.findPreStartMatchOf(match.guildId, player.id, matchId);
      if (other) return { ...this.fail('in_other_match', match), other: other.number };
      this.players.upsertPlayer(player.id, player.displayName, now);
      this.repo.addParticipant(matchId, player.id, now);
      return this.ok(matchId);
    });
  }

  /**
   * Salir antes de que empiece. Si las inscripciones ya estaban cerradas o los equipos hechos,
   * la partida vuelve a abrirse: con un jugador menos, los equipos ya no valen.
   */
  leave(matchId: number, discordId: string): MatchResult {
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (!PRE_START.includes(match.status)) return this.fail('wrong_state', match);
      if (!this.repo.removeParticipant(matchId, discordId)) return this.fail('not_joined', match);
      if (match.status !== 'open') this.reopenRow(match);
      return this.ok(matchId);
    });
  }

  /**
   * Cierra las inscripciones. Con la partida completa cierra sin más. Si faltan jugadores pero
   * son pares, pide confirmación (`needs_confirmation`) y, con `allowPartial`, cierra con un
   * formato menor: 8 apuntados a un 5 vs 5 juegan un 4 vs 4.
   */
  close(matchId: number, actor: Actor, allowPartial = false): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (!this.canManage(match, actor)) return this.fail('forbidden', match);
      if (match.status !== 'open') return this.fail('wrong_state', match);
      const count = this.repo.countParticipants(matchId);
      if (count < 2) return { ...this.fail('too_few', match), count };
      if (count % 2 !== 0) return { ...this.fail('odd_count', match), count };
      if (count < match.teamSize * 2 && !allowPartial) return { ...this.fail('needs_confirmation', match), count };
      if (!this.repo.transition(matchId, ['open'], 'closed', { team_size: count / 2, closed_at: now.toISOString() })) return this.fail('wrong_state', match);
      return this.ok(matchId);
    });
  }

  /** Vuelve a abrir las inscripciones: borra los equipos y recupera el formato original. */
  reopen(matchId: number, actor: Actor): MatchResult {
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (!this.canManage(match, actor)) return this.fail('forbidden', match);
      if (match.status !== 'closed' && match.status !== 'teams') return this.fail('wrong_state', match);
      this.reopenRow(match);
      return this.ok(matchId);
    });
  }

  /** Sortea los equipos (o los vuelve a sortear). */
  drawTeams(matchId: number, actor: Actor): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return this.fail('not_found', null);
      if (!this.canManage(match, actor)) return this.fail('forbidden', match);
      if (match.status !== 'closed' && match.status !== 'teams') return this.fail('wrong_state', match);

      const players = match.participants.map((p) => ({ discordId: p.discordId, ranks: p.ranks }));
      const split = this.strategy.split(players, match.teamSize, this.rng);
      assertValidSplit(split.blue, split.red, players.map((p) => p.discordId), match.teamSize);

      this.repo.clearTeams(matchId);
      split.blue.forEach((id, i) => this.repo.setTeam(matchId, id, 'blue', i + 1));
      split.red.forEach((id, i) => this.repo.setTeam(matchId, id, 'red', i + 1));
      this.repo.transition(matchId, ['closed', 'teams'], 'teams', { team_strategy: this.strategy.name, teams_at: now.toISOString() });
      return this.ok(matchId);
    });
  }

  /** Da los equipos por buenos: a partir de aquí ya no se puede salir ni volver a sortear. */
  start(matchId: number, actor: Actor): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (!this.canManage(match, actor)) return this.fail('forbidden', match);
      if (!this.repo.transition(matchId, ['teams'], 'in_progress', { started_at: now.toISOString() })) return this.fail('wrong_state', match);
      return this.ok(matchId);
    });
  }

  cancel(matchId: number, actor: Actor, reason: string | null = null): MatchResult {
    const now = this.now();
    const cancellable: MatchStatus[] = ['open', 'closed', 'teams', 'in_progress'];
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getMatch(matchId);
      if (!match) return this.fail('not_found', null);
      if (!this.canManage(match, actor)) return this.fail('forbidden', match);
      if (!this.repo.transition(matchId, cancellable, 'cancelled', { cancelled_at: now.toISOString() })) return this.fail('wrong_state', match);
      recordAudit(this.db, { guildId: match.guildId, actorId: actor.id, action: 'match.cancel', entityType: 'match', entityId: String(match.id), before: { status: match.status }, after: { status: 'cancelled' }, reason, at: now });
      return this.ok(matchId);
    });
  }

  private reopenRow(match: Match): void {
    this.repo.clearTeams(match.id);
    this.repo.transition(match.id, ['closed', 'teams'], 'open', { team_size: match.formatSize, team_strategy: null, closed_at: null, teams_at: null });
  }

  private ok(matchId: number): MatchResult {
    return okResult(this.repo, matchId);
  }

  private fail(error: MatchError, match: Match | null): { ok: false; error: MatchError; match: MatchDetails | null } {
    return failResult(this.repo, error, match);
  }
}

/** Una estrategia mal hecha no puede dejar a nadie fuera, repetido o en un equipo de más. */
function assertValidSplit(blue: string[], red: string[], expected: string[], teamSize: number): void {
  const all = [...blue, ...red];
  const valid = blue.length === teamSize && red.length === teamSize && new Set(all).size === all.length && all.length === expected.length && expected.every((id) => all.includes(id));
  if (!valid) throw new Error('El reparto de equipos no es válido: no coincide con los jugadores apuntados.');
}
