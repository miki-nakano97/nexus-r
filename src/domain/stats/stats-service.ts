// Estadísticas de la comunidad: solo partidas organizadas con el bot, nunca datos de Riot.
// No guarda nada: cada cifra se calcula a partir de las partidas terminadas.

import type { Db } from '../../db/database.ts';
import type { TeamSide } from '../teams/strategy.ts';
import { durationMinutes, groupGames, guildInsights, playerTable, relations, versus, type Game, type GuildInsights, type PlayerLine, type Relations, type Tally, type Versus } from './insights.ts';
import { StatsRepository, type MatchCounts, type PlayedMatch } from './stats-repository.ts';

export const PAGE_SIZE = 10;
/** Para ordenar por porcentaje hace falta un mínimo de partidas: 1 de 1 no es un 100 % que valga. */
export const MIN_GAMES_FOR_WIN_RATE = 3;
const RECENT = 10;
const DAY_MS = 86_400_000;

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
  worstLossStreak: number;
  /** Últimos resultados, del más reciente al más antiguo. */
  recent: Outcome[];
  /** Con qué lado ha jugado y cuánto ha ganado con cada uno. */
  sides: Record<TeamSide, Tally>;
  /** Por tamaño de equipo, del más jugado al menos. */
  formats: (Tally & { teamSize: number })[];
  last30: Tally;
  firstAt: string | null;
  lastAt: string | null;
  /** Duración media de sus partidas (del inicio al resultado), si se sabe. */
  averageMinutes: number | null;
};

/** Lo que enseña /perfil del lado de la comunidad. */
export type PlayerProfile = { stats: PlayerStats; relations: Relations; standing: { position: number; of: number } | null };
export type GuildStats = GuildInsights & { counts: MatchCounts };
export type VersusResult = Versus;

export const RANKING_ORDERS = ['wins', 'winrate', 'played', 'streak'] as const;
export type RankingOrder = (typeof RANKING_ORDERS)[number];
/** `streak` es la racha en curso: positiva si gana, negativa si pierde. */
export type RankingRow = { position: number; discordId: string; displayName: string; played: number; wins: number; losses: number; winRate: number; streak: number; bestWinStreak: number };

export type HistoryEntry = { number: number; teamSize: number; winner: TeamSide; finishedAt: string; minutes: number | null; team: TeamSide | null; outcome: Outcome | null };
export type Page<T> = { entries: T[]; page: number; pages: number; total: number };

const outcomeOf = (match: PlayedMatch): Outcome => (match.team === match.winner ? 'win' : 'loss');

const longestRun = (outcomes: Outcome[], kind: Outcome): number => {
  let best = 0;
  let run = 0;
  for (const outcome of outcomes) {
    run = outcome === kind ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

/** Resume las partidas de un jugador (de la más reciente a la más antigua). */
export function summarize(matches: PlayedMatch[], now: Date = new Date()): PlayerStats {
  const outcomes = matches.map(outcomeOf);
  const wins = outcomes.filter((o) => o === 'win').length;

  let streak: PlayerStats['streak'] = null;
  if (outcomes.length) {
    let length = 1;
    while (length < outcomes.length && outcomes[length] === outcomes[0]) length++;
    streak = { kind: outcomes[0]!, length };
  }

  const tally = (list: PlayedMatch[]): Tally => ({ played: list.length, wins: list.filter((m) => outcomeOf(m) === 'win').length });
  const sizes = [...new Set(matches.map((m) => m.teamSize))];
  const durations = matches.map((m) => durationMinutes(m.startedAt, m.finishedAt)).filter((m): m is number => m !== null);

  return {
    played: outcomes.length,
    wins,
    losses: outcomes.length - wins,
    winRate: outcomes.length ? wins / outcomes.length : null,
    streak,
    bestWinStreak: longestRun(outcomes, 'win'),
    worstLossStreak: longestRun(outcomes, 'loss'),
    recent: outcomes.slice(0, RECENT),
    sides: { blue: tally(matches.filter((m) => m.team === 'blue')), red: tally(matches.filter((m) => m.team === 'red')) },
    formats: sizes.map((teamSize) => ({ teamSize, ...tally(matches.filter((m) => m.teamSize === teamSize)) })).sort((x, y) => y.played - x.played || y.teamSize - x.teamSize),
    last30: tally(matches.filter((m) => now.getTime() - Date.parse(m.finishedAt) <= 30 * DAY_MS)),
    firstAt: matches[matches.length - 1]?.finishedAt ?? null,
    lastAt: matches[0]?.finishedAt ?? null,
    averageMinutes: durations.length ? Math.round(durations.reduce((sum, m) => sum + m, 0) / durations.length) : null,
  };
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
  streak: (a, b) => b.bestWinStreak - a.bestWinStreak || b.streak - a.streak || b.wins - a.wins || byName(a, b),
};

const toRow = (line: PlayerLine): RankingRow => ({ position: 0, discordId: line.discordId, displayName: line.displayName, played: line.played, wins: line.wins, losses: line.losses, winRate: line.winRate, streak: line.streak, bestWinStreak: line.bestWinStreak });

export class StatsService {
  private readonly repo: StatsRepository;
  private readonly now: () => Date;

  constructor(options: { db: Db; now?: () => Date }) {
    this.repo = new StatsRepository(options.db);
    this.now = options.now ?? (() => new Date());
  }

  private games(guildId: string): Game[] {
    return groupGames(this.repo.games(guildId));
  }

  private rows(games: Game[], order: RankingOrder): RankingRow[] {
    return playerTable(games)
      .filter((line) => order !== 'winrate' || line.played >= MIN_GAMES_FOR_WIN_RATE)
      .map(toRow)
      .sort(SORTERS[order])
      .map((row, index) => ({ ...row, position: index + 1 }));
  }

  player(guildId: string, discordId: string): PlayerStats {
    return summarize(this.repo.playedBy(guildId, discordId), this.now());
  }

  /** Estadísticas, compañeros y rivales, y el puesto en el ranking por victorias. */
  profile(guildId: string, discordId: string): PlayerProfile {
    const games = this.games(guildId);
    const rows = this.rows(games, 'wins');
    const own = rows.find((row) => row.discordId === discordId);
    return { stats: this.player(guildId, discordId), relations: relations(games, discordId), standing: own ? { position: own.position, of: rows.length } : null };
  }

  /** Clasificación del servidor. Por porcentaje solo entran quienes tienen un mínimo de partidas. */
  ranking(guildId: string, order: RankingOrder = 'wins', page = 1): Page<RankingRow> {
    return paginate(this.rows(this.games(guildId), order), page);
  }

  /** La fila de un jugador en ese orden, o null si todavía no entra. */
  standing(guildId: string, discordId: string, order: RankingOrder = 'wins'): RankingRow | null {
    return this.rows(this.games(guildId), order).find((row) => row.discordId === discordId) ?? null;
  }

  /** Dos jugadores: cuánto han jugado juntos y cuánto enfrentados. */
  versus(guildId: string, a: string, b: string): VersusResult {
    return versus(this.games(guildId), a, b);
  }

  /** Las cifras del servidor entero. */
  guild(guildId: string): GuildStats {
    return { ...guildInsights(this.games(guildId), { now: this.now(), minGames: MIN_GAMES_FOR_WIN_RATE }), counts: this.repo.counts(guildId) };
  }

  /** Partidas terminadas del servidor o, con `discordId`, las de ese jugador con su resultado. */
  history(guildId: string, options: { discordId?: string; page?: number } = {}): Page<HistoryEntry> {
    const page = options.page ?? 1;
    const base = (m: { number: number; teamSize: number; winner: TeamSide; startedAt: string | null; finishedAt: string }) => ({ number: m.number, teamSize: m.teamSize, winner: m.winner, finishedAt: m.finishedAt, minutes: durationMinutes(m.startedAt, m.finishedAt) });
    if (options.discordId) {
      const played = this.repo.playedBy(guildId, options.discordId);
      return paginate(played.map((m): HistoryEntry => ({ ...base(m), team: m.team, outcome: outcomeOf(m) })), page);
    }
    const total = this.repo.countFinished(guildId);
    const shape = paginate(Array.from({ length: total }), page);
    const entries = this.repo.finished(guildId, PAGE_SIZE, (shape.page - 1) * PAGE_SIZE).map((m): HistoryEntry => ({ ...base(m), team: null, outcome: null }));
    return { ...shape, entries };
  }
}
