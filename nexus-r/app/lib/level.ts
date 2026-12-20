import { totalWords, totalChapters, type WritingSummary } from './writing';
import { isPerfect, type Entry } from './model';
import type { Badge } from './badges';
import type { Archive } from '../anime/model';
import { bunkerXp, type BunkerData } from './bunker';
import { viewings } from './movies';
import { countBeings, countLore } from './album';

/** Level titles: the first level of each rank. */
export const ranks: [number, string][] = [
  [1, 'Novato'], [5, 'Iniciado'], [10, 'Explorador'], [18, 'Cazador'], [26, 'Élite'],
  [35, 'Maestro'], [45, 'Gran maestro'], [60, 'Leyenda'], [80, 'Mito'],
];
const STEP = 40;

/** Total XP needed to reach a level: 40 · (L − 1)². Level 1 starts at 0 XP. */
export function xpForLevel(level: number) { return STEP * (Math.max(1, level) - 1) ** 2; }
export function levelFor(xp: number) { return Math.floor(Math.sqrt(Math.max(0, xp) / STEP)) + 1; }
export function rankFor(level: number) { return ranks.reduce((name, [from, title]) => level >= from ? title : name, ranks[0][1]); }
export function nextRank(level: number) { return ranks.find(([from]) => from > level) || null; }

export type XpSource = { id: string; label: string; count: number; each: number; xp: number };

/**
 * NEXUS level from what is in the archive today. Every source is a real number the user can see
 * elsewhere; weekly missions add their reward on top.
 */
export function nexusLevel(entries: Entry[], anime: Archive | null, badgeList: Badge[], missionsDone = 0, writing: WritingSummary | null = null, bunker: BunkerData | null = null) {
  const bx = bunkerXp(bunker);
  const games = entries.filter(e => e.kind === 'game');
  const stories = entries.filter(e => e.kind === 'story');
  const unlocked = games.reduce((n, e) => n + (e.platform === 'Steam' && e.achievements?.state === 'verified' ? e.achievements.unlocked : 0), 0);
  const library = anime?.library || [];
  const source = (id: string, label: string, count: number, each: number): XpSource => ({ id, label, count, each, xp: count * each });
  const sources = [
    source('hours', 'Horas de juego', Math.floor(games.reduce((n, e) => n + e.hours, 0)), 10),
    source('achievements', 'Logros desbloqueados', unlocked, 5),
    source('perfect', 'Juegos al 100 %', games.filter(isPerfect).length, 250),
    source('episodes', 'Episodios de anime', library.reduce((n, x) => n + x.personal.watched, 0), 15),
    source('anime', 'Temporadas terminadas', library.filter(x => x.personal.status === 'Completado').length, 100),
    source('stories', 'Historias', stories.length, 300),
    source('characters', 'Personajes', countBeings(stories), 150),
    source('lore', 'Objetos, lugares y variantes del álbum', countLore(stories), 40),
    source('forms', 'Transformaciones', stories.reduce((n, e) => n + e.characters.reduce((m, c) => m + (c.transformations?.length || 0), 0), 0), 75),
    source('words', 'Cada 100 palabras escritas', Math.floor(totalWords(writing) / 100), 5),
    source('chapters', 'Capítulos escritos', totalChapters(writing), 60),
    source('world', 'Relaciones y acontecimientos', stories.reduce((n, e) => n + (e.relations?.length || 0) + (e.timeline?.length || 0), 0), 25),
    source('movies', 'Películas vistas (y revistas)', entries.filter(e => e.kind === 'movie').reduce((n, e) => n + viewings(e), 0), 40),
    source('bunker', 'Días de búnker completados', bx.days, 50),
    source('weighins', 'Pesajes', bx.weighins, 30),
    source('training', 'Días de entrenamiento', bx.sessions, 15),
    // Since 17/12/2026 a badge has 20 tiers and the old five sit at the even ones: 200 for unlocking it plus
    // 200 per tier earned gives every old tier exactly its old 400 per tier, and the new ones add on top.
    source('unlocked', 'Insignias desbloqueadas', badgeList.filter(b => b.tier >= 0).length, 200),
    source('badges', 'Niveles de insignia', badgeList.reduce((n, b) => n + (b.tier + 1), 0), 200),
    source('missions', 'Misiones completadas', missionsDone, 300),
  ];
  const xp = sources.reduce((n, s) => n + s.xp, 0);
  const level = levelFor(xp);
  const floor = xpForLevel(level), next = xpForLevel(level + 1);
  return { xp, level, rank: rankFor(level), nextRank: nextRank(level), floor, next, progress: (xp - floor) / (next - floor), sources };
}
export type NexusLevel = ReturnType<typeof nexusLevel>;
