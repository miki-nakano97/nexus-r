// Resultado de una partida: quién lo indica, quién lo confirma y cómo se corrige.
//
//   in_progress ──un jugador indica el ganador──▶ awaiting_result ──confirma el otro equipo──▶ finished
//        ▲                                              │
//        └──────────── alguien no está de acuerdo ──────┘
//
// La API de Riot no devuelve las partidas personalizadas, así que el resultado lo dan los
// propios jugadores. Vale cuando lo ha confirmado al menos un jugador de cada equipo: quien
// pierde no tiene motivo para mentir. Un administrador que no juega puede confirmarlo él solo,
// y siempre puede fijar, corregir o anular una partida, dejando constancia en `audit_log`.

import { auditFor, recordAudit, type AuditRecord } from '../../audit/audit-log.ts';
import { transaction, type Db } from '../../db/database.ts';
import type { TeamSide } from '../teams/strategy.ts';
import { MatchRepository, type MatchDetails, type MatchStatus, type ResultSource } from './match-repository.ts';
import { failResult, okResult, type Actor, type MatchError, type MatchResult } from './match-service.ts';

const RESULT_STATES: readonly MatchStatus[] = ['in_progress', 'awaiting_result', 'finished'];

/** Por qué no se puede fijar ese resultado, o null si se puede. */
export function checkSetResult(match: MatchDetails, winner: TeamSide): MatchError | null {
  if (!RESULT_STATES.includes(match.status)) return 'wrong_state';
  if (match.status === 'finished' && match.winner === winner) return 'same_result';
  return null;
}

/** Por qué no se puede anular, o null si se puede. */
export function checkAnnul(match: MatchDetails): MatchError | null {
  return match.status === 'cancelled' ? 'wrong_state' : null;
}

const teamOf = (match: MatchDetails, discordId: string): TeamSide | null => match.participants.find((p) => p.discordId === discordId)?.team ?? null;

/** Equipos que todavía no han confirmado la propuesta pendiente. */
export function teamsPending(match: MatchDetails): TeamSide[] {
  const confirmed = new Set((match.proposal?.confirmedBy ?? []).map((id) => teamOf(match, id)));
  return (['blue', 'red'] as const).filter((side) => !confirmed.has(side));
}

export class ResultService {
  private readonly db: Db;
  private readonly repo: MatchRepository;
  private readonly now: () => Date;

  constructor(options: { db: Db; now?: () => Date }) {
    this.db = options.db;
    this.repo = new MatchRepository(options.db);
    this.now = options.now ?? (() => new Date());
  }

  /** Un jugador (o un administrador) indica quién ha ganado. Queda pendiente de confirmar. */
  propose(matchId: number, actor: Actor, winner: TeamSide): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return failResult(this.repo, 'not_found', null);
      const plays = teamOf(match, actor.id) !== null;
      if (!plays && !actor.isAdmin) return failResult(this.repo, 'not_participant', match);
      if (match.status !== 'in_progress') return failResult(this.repo, 'wrong_state', match);

      const proposalId = this.repo.insertProposal(matchId, winner, actor.id, now);
      if (plays) this.repo.addConfirmation(proposalId, actor.id, now); // quien lo propone ya lo da por bueno
      this.repo.transition(matchId, ['in_progress'], 'awaiting_result');
      return okResult(this.repo, matchId);
    });
  }

  /**
   * Confirma el resultado propuesto. Con un jugador de cada equipo, la partida termina.
   * Un administrador que no juega la termina con su sola confirmación.
   */
  confirm(matchId: number, actor: Actor): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return failResult(this.repo, 'not_found', null);
      const proposal = match.proposal;
      if (match.status !== 'awaiting_result' || !proposal) return failResult(this.repo, 'wrong_state', match);

      if (teamOf(match, actor.id) !== null) {
        if (!this.repo.addConfirmation(proposal.id, actor.id, now)) return failResult(this.repo, 'already_voted', match);
        const current = this.repo.getDetails(matchId)!;
        if (teamsPending(current).length === 0) this.finish(current, proposal.winner, 'vote', actor.id, now);
        return okResult(this.repo, matchId);
      }

      if (!actor.isAdmin) return failResult(this.repo, 'not_participant', match);
      this.finish(match, proposal.winner, 'admin', actor.id, now);
      recordAudit(this.db, { guildId: match.guildId, actorId: actor.id, action: 'match.result.set', entityType: 'match', entityId: String(match.id), before: { status: match.status, winner: null }, after: { status: 'finished', winner: proposal.winner }, reason: 'Confirmado por un administrador', at: now });
      return okResult(this.repo, matchId);
    });
  }

  /** Alguien no está de acuerdo: la propuesta se descarta y la partida vuelve a «en juego». */
  reject(matchId: number, actor: Actor): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return failResult(this.repo, 'not_found', null);
      if (teamOf(match, actor.id) === null && !actor.isAdmin) return failResult(this.repo, 'not_participant', match);
      if (match.status !== 'awaiting_result' || !match.proposal) return failResult(this.repo, 'wrong_state', match);
      this.repo.resolveProposal(match.proposal.id, 'rejected', actor.id, now);
      this.repo.transition(matchId, ['awaiting_result'], 'in_progress');
      return okResult(this.repo, matchId);
    });
  }

  /** Administración: fija el resultado de una partida en juego o corrige el de una terminada. */
  setResult(matchId: number, actor: Actor, winner: TeamSide, reason: string): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return failResult(this.repo, 'not_found', null);
      if (!actor.isAdmin) return failResult(this.repo, 'forbidden', match);
      const problem = checkSetResult(match, winner);
      if (problem) return failResult(this.repo, problem, match);

      if (match.proposal) this.repo.resolveProposal(match.proposal.id, 'superseded', actor.id, now);
      // Al corregir se conserva la fecha en que terminó: el historial no cambia de orden.
      this.repo.transition(matchId, [match.status], 'finished', { winner, result_source: 'admin', finished_at: match.finishedAt ?? now.toISOString() });
      recordAudit(this.db, {
        guildId: match.guildId,
        actorId: actor.id,
        action: match.status === 'finished' ? 'match.result.correct' : 'match.result.set',
        entityType: 'match',
        entityId: String(match.id),
        before: { status: match.status, winner: match.winner },
        after: { status: 'finished', winner },
        reason,
        at: now,
      });
      return okResult(this.repo, matchId);
    });
  }

  /** Administración: anula una partida en cualquier estado. Deja de contar en las estadísticas. */
  annul(matchId: number, actor: Actor, reason: string): MatchResult {
    const now = this.now();
    return transaction(this.db, (): MatchResult => {
      const match = this.repo.getDetails(matchId);
      if (!match) return failResult(this.repo, 'not_found', null);
      if (!actor.isAdmin) return failResult(this.repo, 'forbidden', match);
      const problem = checkAnnul(match);
      if (problem) return failResult(this.repo, problem, match);

      if (match.proposal) this.repo.resolveProposal(match.proposal.id, 'superseded', actor.id, now);
      this.repo.transition(matchId, [match.status], 'cancelled', { cancelled_at: now.toISOString() });
      recordAudit(this.db, { guildId: match.guildId, actorId: actor.id, action: 'match.annul', entityType: 'match', entityId: String(match.id), before: { status: match.status, winner: match.winner }, after: { status: 'cancelled' }, reason, at: now });
      return okResult(this.repo, matchId);
    });
  }

  /** Todo lo que se ha cambiado a mano en una partida, por orden. */
  auditTrail(matchId: number): AuditRecord[] {
    return auditFor(this.db, 'match', String(matchId));
  }

  private finish(match: MatchDetails, winner: TeamSide, source: ResultSource, by: string, now: Date): void {
    if (match.proposal) this.repo.resolveProposal(match.proposal.id, 'accepted', by, now);
    this.repo.transition(match.id, ['awaiting_result'], 'finished', { winner, result_source: source, finished_at: now.toISOString() });
  }
}
