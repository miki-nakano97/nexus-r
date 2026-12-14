import type { Entry } from './model';
import { gamingGroup, gamingRankings } from './gaming';

export const rouletteModes = {
  fresh: { label: 'Sin estrenar', hint: 'Juegos que nunca has abierto' },
  close: { label: 'Casi al 100 %', hint: 'Los más cerca de completar sus logros' },
  progress: { label: 'En progreso', hint: 'Partidas empezadas' },
  any: { label: 'Cualquiera', hint: 'Toda tu biblioteca' },
} as const;
export type RouletteMode = keyof typeof rouletteModes;

export function roulettePool(entries: Entry[], mode: RouletteMode) {
  const games = entries.filter(e => e.kind === 'game');
  if (mode === 'fresh') return games.filter(e => gamingGroup(e) === 'No jugados');
  if (mode === 'close') return gamingRankings(games).closest.slice(0, 30);
  if (mode === 'progress') return games.filter(e => gamingGroup(e) === 'En progreso');
  return games;
}

/**
 * The faces a spin shows, ending on the chosen game. Consecutive faces never repeat (when the pool
 * allows it), so the reel always looks like it is moving. `random` returns [0, 1).
 */
export function spinSequence<T>(pool: T[], steps: number, random: () => number = Math.random): T[] {
  if (!pool.length) return [];
  const faces: T[] = [];
  let last = -1;
  for (let i = 0; i < Math.max(1, steps); i++) {
    let index = Math.floor(random() * pool.length);
    if (pool.length > 1 && index === last) index = (index + 1) % pool.length;
    faces.push(pool[index]); last = index;
  }
  return faces;
}

/** Delay before each face: fast at first, slowing down like a real reel (ease-out). */
export function spinDelays(steps: number, from = 55, to = 420) {
  return Array.from({ length: steps }, (_, i) => Math.round(from + (to - from) * Math.pow(i / Math.max(1, steps - 1), 2.2)));
}
