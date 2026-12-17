import { isPerfect, type Entry } from './model';
import { type ActivityData, type GameEvent, localDay, startOfWeek } from './activity';
import { groups, type Archive } from '../anime/model';
import { dated, type AchievementLog } from './chronicle';
import { totalWords, type WritingSummary } from './writing';
import { bunkerBadgeValues, type BunkerData } from './bunker';
import { isSeen } from './movies';
import { countBeings } from './album';

/**
 * Twenty tiers per badge (17/12/2026). The original five (Bronce, Plata, Oro, Platino, Leyenda) keep
 * their thresholds at the even positions 0–8, so nothing already earned goes down; Acero, Electro,
 * Paladio and Diamante sit between them and eleven more climb past Leyenda up to NEXUS.
 */
export const tierNames = ['Bronce', 'Acero', 'Plata', 'Electro', 'Oro', 'Paladio', 'Platino', 'Diamante', 'Leyenda', 'Mito', 'Titán', 'Estelar', 'Supernova', 'Quásar', 'Galáctico', 'Cósmico', 'Singularidad', 'Eterno', 'Infinito', 'NEXUS'] as const;
export const TIER_COUNT = tierNames.length;
/** Index of Leyenda, the old top tier. */
export const LEGEND = 8;
/** One line of flavour per tier, shown in the ladder. */
export const tierLore = [
  'El primer paso.', 'Ya no es casualidad.', 'Constancia que brilla.', 'Aleación de plata y oro.', 'De los que se quedan.',
  'Más raro que el oro.', 'Pocos llegan hasta aquí.', 'Presión convertida en brillo.', 'Se cuenta en el archivo.',
  'Ya nadie cree que sea real.', 'Una fuerza de otra era.', 'Brilla con luz propia.', 'Una explosión que se ve de lejos.',
  'Lo más brillante del universo.', 'Mil millones de estrellas.', 'A escala de universo.', 'Aquí las reglas dejan de valer.',
  'No se apaga.', 'Sin final a la vista.', 'El rango que da nombre al archivo.',
] as const;
/** Eras group the tiers; each era adds an ornament to the emblem. */
export const eraNames = ['Metales', 'Cumbre', 'Mitos', 'Estrellas', 'Cosmos', 'Absolutos'] as const;
export const eraStarts = [0, 7, 9, 11, 14, 17] as const;
export function eraOf(tier: number) { return tier < 0 ? -1 : eraStarts.reduce<number>((e, from, i) => tier >= from ? i : e, 0); }
export type BadgeId = 'completist' | 'collector' | 'veteran' | 'marathon' | 'streak' | 'hunter' | 'trajectory' | 'otaku' | 'constellation' | 'creator' | 'metamorphosis' | 'quill' | 'architect' | 'iron' | 'survivor' | 'transformation' | 'cinephile';
export type Badge = {
  id: BadgeId; name: string; world: 'game' | 'anime' | 'story' | 'discipline' | 'movie'; unit: string; one: string; description: string;
  value: number; tiers: number[]; tier: number; tierName: string | null; next: number | null; progress: number;
};

/** Longest run of consecutive local days with playtime in the history (plus any extra active days, e.g. achievement days). */
export function longestStreak(events: GameEvent[], extraDays: string[] = []) {
  const days = [...new Set([...events.filter(e => e.kind === 'playtime').map(e => localDay(e.at)), ...extraDays])].sort();
  let best = 0, run = 0, prev: Date | null = null;
  for (const day of days) {
    const d = new Date(day + 'T00:00:00');
    const consecutive = prev && Math.round((d.getTime() - prev.getTime()) / 86400000) === 1;
    run = consecutive ? run + 1 : 1; best = Math.max(best, run); prev = d;
  }
  return best;
}

/** Most hours recorded in a single Monday-to-Sunday week. */
export function bestWeek(events: GameEvent[]) {
  const weeks = new Map<string, number>();
  for (const e of events) if (e.kind === 'playtime') {
    const key = localDay(startOfWeek(new Date(e.at)));
    weeks.set(key, (weeks.get(key) || 0) + e.delta);
  }
  return Math.max(0, ...weeks.values());
}

function badge(id: BadgeId, name: string, world: Badge['world'], [one, unit]: [string, string], description: string, value: number, tiers: number[]): Badge {
  const tier = tiers.reduce((t, threshold, i) => value >= threshold ? i : t, -1);
  const next = tier + 1 < tiers.length ? tiers[tier + 1] : null;
  const floor = tier >= 0 ? tiers[tier] : 0;
  return {
    id, name, world, unit, one, description, value, tiers, tier,
    tierName: tier >= 0 ? tierNames[tier] : null, next,
    progress: next === null ? 1 : Math.max(0, Math.min(1, (value - floor) / (next - floor))),
  };
}

/** The archive's own achievements, computed from real data only. */
export function badges(entries: Entry[], anime: Archive | null, activity: ActivityData | null, log: AchievementLog | null = null, writing: WritingSummary | null = null, bunker: BunkerData | null = null): Badge[] {
  const games = entries.filter(e => e.kind === 'game');
  const stories = entries.filter(e => e.kind === 'story');
  const events = activity?.games || [];
  const characters = countBeings(stories);
  const forms = stories.reduce((n, e) => n + e.characters.reduce((m, c) => m + (c.transformations?.length || 0), 0), 0);
  const unlocks = log?.unlocks || [];
  const world = stories.reduce((n, e) => n + (e.relations?.length || 0) + (e.timeline?.length || 0), 0);
  const unlockDays = dated(unlocks).map(u => localDay(new Date(u.at)));
  const huntYears = new Set(dated(unlocks).map(u => new Date(u.at).getFullYear())).size;
  const list = [
    badge('completist', 'Completista', 'game', ['juego al 100 %', 'juegos al 100 %'], 'Juegos de Steam con todos sus logros verificados.', games.filter(isPerfect).length, [5, 10, 15, 30, 50, 75, 100, 150, 200, 250, 300, 375, 450, 525, 600, 700, 800, 900, 1000, 1250]),
    badge('collector', 'Coleccionista', 'game', ['juego', 'juegos'], 'Juegos en tu biblioteca.', games.length, [25, 50, 100, 175, 250, 375, 500, 750, 1000, 1250, 1500, 1750, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7500]),
    badge('veteran', 'Veterano', 'game', ['hora', 'horas'], 'Horas de juego en toda tu biblioteca.', Math.floor(games.reduce((n, e) => n + e.hours, 0)), [100, 250, 500, 750, 1000, 1750, 2500, 3500, 5000, 6500, 8000, 10000, 12500, 15000, 17500, 20000, 25000, 30000, 40000, 50000]),
    badge('marathon', 'Maratón', 'game', ['hora en una semana', 'horas en una semana'], 'Tu semana con más horas registradas.', Math.floor(bestWeek(events)), [5, 7, 10, 15, 20, 25, 35, 40, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 135, 150]),
    badge('streak', 'Racha', 'game', ['día seguido', 'días seguidos'], 'Tu mejor racha de días seguidos jugando o consiguiendo logros.', longestStreak(events, unlockDays), [3, 5, 7, 10, 14, 21, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 365, 500, 730, 1000]),
    badge('hunter', 'Cazador de rarezas', 'game', ['logro raro', 'logros raros'], 'Logros que tiene menos del 10 % de los jugadores de Steam.', unlocks.filter(u => u.percent !== null && u.percent < 10).length, [1, 5, 10, 25, 50, 100, 150, 250, 400, 500, 650, 800, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000]),
    badge('trajectory', 'Trayectoria', 'game', ['año cazando', 'años cazando'], 'Años distintos en los que has conseguido logros.', huntYears, [1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 35, 40]),
    badge('otaku', 'Otaku', 'anime', ['episodio', 'episodios'], 'Episodios de anime vistos.', (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0), [50, 100, 200, 350, 500, 750, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000, 8000, 10000, 12500, 15000]),
    badge('constellation', 'Constelación', 'anime', ['serie', 'series'], 'Series distintas en tu biblioteca.', anime ? groups(anime.library).length : 0, [3, 5, 10, 15, 25, 35, 50, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 500, 600, 750]),
    badge('creator', 'Creador', 'story', ['personaje', 'personajes'], 'Personajes de tus historias: principales, aliados, antagonistas, demonios, participantes y criaturas.', characters, [1, 3, 5, 10, 15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 250, 300, 400, 500]),
    badge('metamorphosis', 'Metamorfosis', 'story', ['transformación', 'transformaciones'], 'Formas y transformaciones de tus personajes.', forms, [1, 2, 3, 5, 10, 15, 25, 35, 50, 60, 75, 90, 100, 125, 150, 175, 200, 250, 300, 400]),
    badge('quill', 'Pluma', 'story', ['palabra escrita', 'palabras escritas'], 'Palabras que has escrito en La Forja.', totalWords(writing), [1000, 5000, 10000, 25000, 50000, 75000, 100000, 175000, 250000, 300000, 350000, 400000, 500000, 600000, 750000, 1000000, 1250000, 1500000, 2000000, 2500000]),
    badge('architect', 'Arquitecto de mundos', 'story', ['pieza del mundo', 'piezas del mundo'], 'Relaciones entre personajes y acontecimientos de tus cronologías.', world, [1, 5, 10, 20, 30, 50, 75, 100, 150, 200, 250, 300, 350, 400, 500, 600, 700, 800, 1000, 1250]),
  ];
  // Películas: only once there is a film, so the archive without films keeps its badges.
  const movies = entries.filter(e => e.kind === 'movie');
  if (movies.length)
    list.push(badge('cinephile', 'Cinéfilo', 'movie', ['película vista', 'películas vistas'], 'Películas distintas que has visto.', movies.filter(isSeen).length, [5, 10, 25, 50, 100, 175, 250, 375, 500, 600, 700, 800, 900, 1000, 1200, 1400, 1600, 1800, 2000, 2500]));
  // Disciplina (Bunker Diario): only once the bunker has been seen, so nothing changes without it.
  if (bunker) {
    const v = bunkerBadgeValues(bunker);
    list.push(
      badge('iron', 'Disciplina de hierro', 'discipline', ['día seguido', 'días seguidos'], 'Tu mejor racha de días completando el búnker.', v.iron, [3, 5, 7, 14, 30, 45, 60, 90, 120, 150, 180, 240, 300, 365, 450, 540, 630, 730, 900, 1095]),
      badge('survivor', 'Superviviente', 'discipline', ['día completado', 'días completados'], 'Días en los que cumpliste todas las tareas del búnker.', v.survivor, [7, 14, 30, 60, 100, 175, 250, 365, 500, 600, 730, 900, 1000, 1250, 1500, 1825, 2000, 2500, 3000, 3650]),
      badge('transformation', 'Transformación', 'discipline', ['foto de progreso', 'fotos de progreso'], 'Pesajes con foto de progreso.', v.transformation, [1, 2, 4, 8, 12, 18, 26, 39, 52, 65, 78, 104, 130, 156, 208, 260, 312, 364, 416, 520]),
    );
  }
  return list;
}

/** The unit that goes with a count: "1 día seguido", "3 días seguidos". */
export function badgeUnit(b: Badge, n: number) { return n === 1 ? b.one : b.unit; }

/** The badge closest (relatively) to its next tier, for a motivating line on the home page. */
export function nextBadge(list: Badge[]) {
  return list.filter(b => b.next !== null && b.value > 0).sort((a, b) => b.progress - a.progress || a.name.localeCompare(b.name, 'es'))[0] || null;
}
