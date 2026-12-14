// Reparto de jugadores en dos equipos. Hoy solo existe el aleatorio; un reparto equilibrado
// (por rango, elo interno o rendimiento) será otra `TeamStrategy` apuntada en STRATEGIES,
// sin tocar el resto del bot. Por eso cada jugador ya llega con su clasificación.

import type { RankEntry } from '../../riot/client.ts';

export type Rng = () => number;
export type TeamSide = 'blue' | 'red';
export type TeamPlayer = { discordId: string; ranks: RankEntry[] };
export type TeamSplit = { blue: string[]; red: string[] };

export type TeamStrategy = {
  name: string;
  /** Recibe exactamente `2 × teamSize` jugadores y devuelve los identificadores de cada equipo, en orden. */
  split(players: readonly TeamPlayer[], teamSize: number, rng: Rng): TeamSplit;
};

export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const randomStrategy: TeamStrategy = {
  name: 'random',
  split(players, teamSize, rng) {
    const ids = shuffle(players, rng).map((p) => p.discordId);
    return { blue: ids.slice(0, teamSize), red: ids.slice(teamSize, teamSize * 2) };
  },
};

export const STRATEGIES: Record<string, TeamStrategy> = { [randomStrategy.name]: randomStrategy };
