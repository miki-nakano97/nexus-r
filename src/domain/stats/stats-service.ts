// Estadísticas de la comunidad: solo partidas organizadas con el bot, nunca datos de Riot.
// No guarda nada: cada cifra se calcula a partir de las partidas terminadas.

import type { Db } from '../../db/database.ts';
import type { TeamSide } from '../teams/strategy.ts';
import { StatsRepository, type PlayedMatch } from './stats-repository.ts';

export const PAGE_SIZE = 10;
/** Para ordenar por porcentaje hace falta un mínimo de partidas: 1 de 1 no es un 100 % que valga. */
export const MIN_GAMES_FOR_WIN_RATE = 3;
const RECENT = 5;

export type Outcome = 'win' | 'loss';

export type PlayerStats = {
  played: number;
  wins: number;
  losses: number;
  /** De 0 a 1; null sin partidas. */
  winRate: number | null;
  /** Racha en curso. */
  streak: { kind: Outcome; length: number } | null;
  bestWinStreak: number;
  /** Últimos resultados, del más reciente al más antiguo. */
  recent: Outcome[];
};

export const RANKING_ORDERS = ['wins', 'winrate', 'played'] as const;
export type RankingOrder = (typeof RANKING_ORDERS)[number];
export type RankingRow = { position: number; discordId: string; displayName: string; played: number; wins: number; losses: number; winRate: number };

export type HistoryEntry = { number: number; teamSize: number; winner: TeamSide; finishedAt: string; team: TeamSide | null; outcome: Outcome | null };
export type Page<T> = { entries: T[]; page: number; pages: number; total: number };

const outcomeOf = (match: PlayedMatch): Outcome => (match.team === match.winner ? 'win' : 'loss');

/** Resume las partidas de un jugador (de la más reciente a la más antigua). */
export function summarize(matches: PlayedMatch[]): PlayerStats {
  const outcomes = matches.map(outcomeOf);
  const wins = outcomes.filter((o) => o === 'win').length;

  let streak: PlayerStats['streak'] = null;
  if (outcomes.length) {
    let length = 1;
    while (length < outcomes.length && outcomes[length] === outcomes[0]) length++;
    streak = { kind: outcomes[0]!, length };
  }

  let bestWinStreak = 0;
  let run = 0;
  for (const outcome of outcomes) {
    run = outcome === 'win' ? run + 1 : 0;
    bestWinStreak = Math.max(bestWinStreak, run);
  }

  return { played: outcomes.length, wins, losses: outcomes.length - wins, winRate: outcomes.length ? wins / outcomes.length : null, streak, bestWinStreak, recent: outcomes.slice(0, RECENT) };
}

/** Parte una lista en páginas; una página fuera de rango se ajusta a la última. */
export function paginate<T>(all: T[], page: number, size = PAGE_SIZE): Page<T> {
  const pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return { entries: all.slice((current - 1) * size, current * size), page: current, pages, total: all.length };
}

const byName = (a: RankingRow, b: RankingRow) => a.displayName.localeCompare(b.displayName, 'es') || a.discordId.localeCompare(b.discordId);
const SORTERS: Record<RankingOrder, (a: RankingRow, b: RankingRow) => number> = {
  wins: (a, b) => b.wins - a.wins || b.winRate - a.winRate || b.played - a.played || byName(a, b),
  winrate: (a, b) => b.winRate - a.winRate || b.wins - a.wins || byName(a, b),
  played: (a, b) => b.played - a.played || b.wins - a.wins || byName(a, b),
};

export class StatsService {
  private readonly repo: StatsRepository;

  constructor(options: { db: Db }) {
    this.repo = new StatsRepository(options.db);
  }

  player(guildId: string, discordId: string): PlayerStats {
    return summarize(this.repo.playedBy(guildId, discordId));
  }

  /** Clasificación del servidor. Por porcentaje solo entran quienes tienen un mínimo de partidas. */
  ranking(guildId: string, order: RankingOrder = 'wins', page = 1): Page<RankingRow> {
    const rows = this.repo
      .standings(guildId)
      .filter((s) => order !== 'winrate' || s.played >= MIN_GAMES_FOR_WIN_RATE)
      .map((s): RankingRow => ({ position: 0, discordId: s.discordId, displayName: s.displayName, played: s.played, wins: s.wins, losses: s.played - s.wins, winRate: s.wins / s.played }))
      .sort(SORTERS[order])
      .map((row, index) => ({ ...row, position: index + 1 }));
    return paginate(rows, page);
  }

  /** Partidas terminadas del servidor o, con `discordId`, las de ese jugador con su resultado. */
  history(guildId: string, options: { discordId?: string; page?: number } = {}): Page<HistoryEntry> {
    const page = options.page ?? 1;
    if (options.discordId) {
      const played = this.repo.playedBy(guildId, options.discordId);
      return paginate(played.map((m): HistoryEntry => ({ number: m.number, teamSize: m.teamSize, winner: m.winner, finishedAt: m.finishedAt, team: m.team, outcome: outcomeOf(m) })), page);
    }
    const total = this.repo.countFinished(guildId);
    const shape = paginate(Array.from({ length: total }), page);
    const entries = this.repo.finished(guildId, PAGE_SIZE, (shape.page - 1) * PAGE_SIZE).map((m): HistoryEntry => ({ number: m.number, teamSize: m.teamSize, winner: m.winner, finishedAt: m.finishedAt, team: null, outcome: null }));
    return { ...shape, entries };
  }
}
