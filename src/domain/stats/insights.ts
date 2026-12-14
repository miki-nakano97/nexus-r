// Estadísticas detalladas, como funciones puras sobre las partidas terminadas de un servidor.
// Nada de esto se guarda: sale siempre de las partidas, así que una corrección de resultado
// o una partida anulada cambian todas las cifras a la vez.

import type { TeamSide } from '../teams/strategy.ts';

export type Member = { discordId: string; displayName: string };
/** Una partida terminada con sus dos equipos. */
export type Game = { matchId: number; number: number; teamSize: number; winner: TeamSide; startedAt: string | null; finishedAt: string; blue: Member[]; red: Member[] };
/** Una fila de la consulta: un jugador en una partida terminada. */
export type GameRow = Omit<Game, 'blue' | 'red'> & Member & { team: TeamSide };

export type Tally = { played: number; wins: number };
export type Partner = Member & Tally;

/** Mínimo de partidas con (o contra) alguien para que cuente como compañero o rival. */
export const MIN_SHARED_GAMES = 2;
/**
 * La hora de fin es la del resultado confirmado, no la del final de la partida de LoL. Si
 * nadie lo confirma hasta el día siguiente, esa «duración» no dice nada: no se cuenta.
 */
export const MAX_DURATION_MINUTES = 180;
const DAY_MS = 86_400_000;

export const rate = (tally: Tally): number | null => (tally.played ? tally.wins / tally.played : null);

/** Minutos entre el inicio y el resultado, o null si no se sabe o no es creíble. */
export function durationMinutes(startedAt: string | null, finishedAt: string | null): number | null {
  if (!startedAt || !finishedAt) return null;
  const minutes = (Date.parse(finishedAt) - Date.parse(startedAt)) / 60_000;
  return Number.isFinite(minutes) && minutes >= 1 && minutes <= MAX_DURATION_MINUTES ? Math.round(minutes) : null;
}

export function averageMinutes(games: { startedAt: string | null; finishedAt: string }[]): number | null {
  const known = games.map((game) => durationMinutes(game.startedAt, game.finishedAt)).filter((m): m is number => m !== null);
  return known.length ? Math.round(known.reduce((sum, m) => sum + m, 0) / known.length) : null;
}

/** Agrupa las filas por partida, de la más antigua a la más reciente. */
export function groupGames(rows: GameRow[]): Game[] {
  const games = new Map<number, Game>();
  for (const row of rows) {
    let game = games.get(row.matchId);
    if (!game) {
      game = { matchId: row.matchId, number: row.number, teamSize: row.teamSize, winner: row.winner, startedAt: row.startedAt, finishedAt: row.finishedAt, blue: [], red: [] };
      games.set(row.matchId, game);
    }
    game[row.team].push({ discordId: row.discordId, displayName: row.displayName });
  }
  return [...games.values()].sort((a, b) => a.finishedAt.localeCompare(b.finishedAt) || a.matchId - b.matchId);
}

const sideOf = (game: Game, discordId: string): TeamSide | null => (game.blue.some((m) => m.discordId === discordId) ? 'blue' : game.red.some((m) => m.discordId === discordId) ? 'red' : null);
const other = (side: TeamSide): TeamSide => (side === 'blue' ? 'red' : 'blue');

// ───────────────────────── Compañeros y rivales ─────────────────────────

export type Relations = {
  /** Con quién gana más. */
  bestDuo: Partner | null;
  /** Con quién ha jugado más veces en el mismo equipo. */
  frequentDuo: Partner | null;
  /** Rival contra el que más pierde. `wins` son las victorias del jugador contra él. */
  nemesis: Partner | null;
  /** Rival al que más gana. */
  victim: Partner | null;
};

function bump(map: Map<string, Partner>, member: Member, won: boolean): void {
  const entry = map.get(member.discordId) ?? { ...member, played: 0, wins: 0 };
  entry.played++;
  if (won) entry.wins++;
  entry.displayName = member.displayName;
  map.set(member.discordId, entry);
}

const pick = (entries: Partner[], score: (p: Partner) => number, valid: (p: Partner) => boolean): Partner | null =>
  entries
    .filter((p) => p.played >= MIN_SHARED_GAMES && valid(p))
    .sort((a, b) => score(b) - score(a) || b.played - a.played || a.displayName.localeCompare(b.displayName, 'es') || a.discordId.localeCompare(b.discordId))[0] ?? null;

export function relations(games: Game[], discordId: string): Relations {
  const mates = new Map<string, Partner>();
  const rivals = new Map<string, Partner>();
  for (const game of games) {
    const side = sideOf(game, discordId);
    if (!side) continue;
    const won = game.winner === side;
    for (const mate of game[side]) if (mate.discordId !== discordId) bump(mates, mate, won);
    for (const rival of game[other(side)]) bump(rivals, rival, won);
  }
  const withMates = [...mates.values()];
  const against = [...rivals.values()];
  const losses = (p: Partner) => p.played - p.wins;
  const bestDuo = pick(withMates, (p) => p.wins, (p) => p.wins > 0);
  const frequent = pick(withMates, (p) => p.played, () => true);
  return {
    bestDuo,
    // Si es la misma persona, no se repite.
    frequentDuo: frequent && frequent.discordId !== bestDuo?.discordId ? frequent : null,
    nemesis: pick(against, losses, (p) => losses(p) > p.wins),
    victim: pick(against, (p) => p.wins, (p) => p.wins > losses(p)),
  };
}

// ───────────────────────── Cara a cara ─────────────────────────

export type VersusGame = { number: number; teamSize: number; finishedAt: string; together: boolean; aWon: boolean; bWon: boolean };
export type Versus = {
  /** Partidas en el mismo equipo. */
  together: Tally;
  /** Partidas en equipos contrarios: cuántas ganó cada uno. */
  against: { played: number; aWins: number; bWins: number };
  /** Las últimas en las que coincidieron, de la más reciente a la más antigua. */
  recent: VersusGame[];
};

export function versus(games: Game[], a: string, b: string, recentLimit = 5): Versus {
  const result: Versus = { together: { played: 0, wins: 0 }, against: { played: 0, aWins: 0, bWins: 0 }, recent: [] };
  for (const game of games) {
    const sideA = sideOf(game, a);
    const sideB = sideOf(game, b);
    if (!sideA || !sideB) continue;
    const aWon = game.winner === sideA;
    const bWon = game.winner === sideB;
    if (sideA === sideB) {
      result.together.played++;
      if (aWon) result.together.wins++;
    } else {
      result.against.played++;
      if (aWon) result.against.aWins++;
      else result.against.bWins++;
    }
    result.recent.unshift({ number: game.number, teamSize: game.teamSize, finishedAt: game.finishedAt, together: sideA === sideB, aWon, bWon });
  }
  result.recent = result.recent.slice(0, recentLimit);
  return result;
}

// ───────────────────────── Tabla de jugadores ─────────────────────────

export type PlayerLine = Member & Tally & { losses: number; winRate: number; streak: number; bestWinStreak: number; lastAt: string };

/** Una línea por jugador. `streak` es la racha en curso: positiva si gana, negativa si pierde. */
export function playerTable(games: Game[]): PlayerLine[] {
  const lines = new Map<string, PlayerLine & { run: number }>();
  for (const game of games) {
    for (const side of ['blue', 'red'] as const) {
      const won = game.winner === side;
      for (const member of game[side]) {
        const line = lines.get(member.discordId) ?? { ...member, played: 0, wins: 0, losses: 0, winRate: 0, streak: 0, bestWinStreak: 0, lastAt: game.finishedAt, run: 0 };
        line.displayName = member.displayName;
        line.played++;
        if (won) line.wins++;
        else line.losses++;
        line.streak = won ? Math.max(line.streak, 0) + 1 : Math.min(line.streak, 0) - 1;
        line.run = won ? line.run + 1 : 0;
        line.bestWinStreak = Math.max(line.bestWinStreak, line.run);
        line.lastAt = game.finishedAt;
        lines.set(member.discordId, line);
      }
    }
  }
  return [...lines.values()].map(({ run: _run, ...line }) => ({ ...line, winRate: line.wins / line.played }));
}

// ───────────────────────── El servidor entero ─────────────────────────

export type GuildInsights = {
  finished: number;
  players: number;
  sideWins: Record<TeamSide, number>;
  formats: { teamSize: number; played: number }[];
  averageMinutes: number | null;
  longest: { number: number; minutes: number } | null;
  shortest: { number: number; minutes: number } | null;
  firstAt: string | null;
  lastAt: string | null;
  last7: number;
  last30: number;
  /** El día (UTC, AAAA-MM-DD) con más partidas. */
  busiestDay: { day: string; played: number } | null;
  records: {
    mostPlayed: PlayerLine | null;
    mostWins: PlayerLine | null;
    /** Con un mínimo de partidas (`minGames`). */
    bestRate: PlayerLine | null;
    bestStreak: PlayerLine | null;
    /** La racha de victorias más larga que sigue viva (de 2 o más). */
    hottest: PlayerLine | null;
  };
};

const top = (lines: PlayerLine[], score: (l: PlayerLine) => number, valid: (l: PlayerLine) => boolean = () => true): PlayerLine | null =>
  lines.filter(valid).sort((a, b) => score(b) - score(a) || b.wins - a.wins || b.played - a.played || a.displayName.localeCompare(b.displayName, 'es') || a.discordId.localeCompare(b.discordId))[0] ?? null;

export function guildInsights(games: Game[], options: { now: Date; minGames: number }): GuildInsights {
  const now = options.now.getTime();
  const since = (days: number) => games.filter((game) => now - Date.parse(game.finishedAt) <= days * DAY_MS).length;
  const lines = playerTable(games);

  const formats = new Map<number, number>();
  const days = new Map<string, number>();
  for (const game of games) {
    formats.set(game.teamSize, (formats.get(game.teamSize) ?? 0) + 1);
    const day = game.finishedAt.slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  const timed = games.map((game) => ({ number: game.number, minutes: durationMinutes(game.startedAt, game.finishedAt) })).filter((g): g is { number: number; minutes: number } => g.minutes !== null);
  const byMinutes = [...timed].sort((a, b) => a.minutes - b.minutes || a.number - b.number);
  const busiest = [...days.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];

  return {
    finished: games.length,
    players: lines.length,
    sideWins: { blue: games.filter((g) => g.winner === 'blue').length, red: games.filter((g) => g.winner === 'red').length },
    formats: [...formats.entries()].map(([teamSize, played]) => ({ teamSize, played })).sort((a, b) => b.played - a.played || b.teamSize - a.teamSize),
    averageMinutes: averageMinutes(games),
    longest: timed.length > 1 ? byMinutes[byMinutes.length - 1]! : null,
    shortest: timed.length > 1 ? byMinutes[0]! : null,
    firstAt: games[0]?.finishedAt ?? null,
    lastAt: games[games.length - 1]?.finishedAt ?? null,
    last7: since(7),
    last30: since(30),
    busiestDay: busiest && busiest[1] > 1 ? { day: busiest[0], played: busiest[1] } : null,
    records: {
      mostPlayed: top(lines, (l) => l.played),
      mostWins: top(lines, (l) => l.wins, (l) => l.wins > 0),
      bestRate: top(lines, (l) => l.winRate, (l) => l.played >= options.minGames),
      bestStreak: top(lines, (l) => l.bestWinStreak, (l) => l.bestWinStreak >= 2),
      hottest: top(lines, (l) => l.streak, (l) => l.streak >= 2),
    },
  };
}
