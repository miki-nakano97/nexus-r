import { type ActivityData, type GameEvent, localDay, startOfWeek } from './activity';
import type { Entry } from './model';
import type { Archive } from '../anime/model';
import type { WritingEvent } from './writing';
import { bunkerMission, type BunkerData } from './bunker';
import { info } from './movies';

export type MissionKind = 'hours' | 'days' | 'variety' | 'achievements' | 'backlog' | 'close' | 'perfect' | 'episodes' | 'finish' | 'story' | 'words' | 'bunker' | 'movies';
export type Mission = {
  id: string; kind: MissionKind; world: 'game' | 'anime' | 'story' | 'discipline' | 'movie';
  title: string; detail: string; unit: string; target: number; progress: number; done: boolean; xp: number;
};
export const MISSION_XP = 300;
const DAY = 86400000;

/** FNV-1a: a stable number from the week key, so every week has its own missions. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seeded(seed: number) {
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = <T,>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length) % list.length];

function addDays(d: Date, days: number) { const x = new Date(d); x.setDate(x.getDate() + days); return x; }

type Week = { start: Date; end: Date; key: string };
export function weekOf(now: Date): Week {
  const start = startOfWeek(now);
  return { start, end: addDays(start, 7), key: localDay(start) };
}

type Sources = { games: GameEvent[]; anime: Archive | null; activity: ActivityData | null; entries: Entry[]; writing?: WritingEvent[] };
const NO_WRITING: WritingEvent[] = [];
// Each history list is parsed once: counting two years of weeks would otherwise re-read every date per week.
const parsed = new WeakMap<object, number[]>();
function within<T>(list: T[], at: (x: T) => string, from: Date, to: Date) {
  let times = parsed.get(list);
  if (!times) { times = list.map(x => Date.parse(at(x))); parsed.set(list, times); }
  const a = from.getTime(), b = to.getTime(), t = times;
  return list.filter((_, i) => t[i] >= a && t[i] < b);
}

/** One mission of a week: its target (from the weeks before only, so it never moves) and this week's progress. */
export function missionFor(kind: MissionKind, now: Date, src: Sources): Mission {
  const week = weekOf(now);
  const random = seeded(hash('nexus:' + week.key + ':' + kind));
  const games = src.entries.filter(e => e.kind === 'game');
  const events = within(src.games, e => e.at, week.start, week.end);
  const play = events.filter(e => e.kind === 'playtime');
  const before = within(src.games, e => e.at, addDays(week.start, -28), week.start);
  const animeWeek = within(src.anime?.activity || [], a => a.date, week.start, week.end);
  const animeBefore = within(src.anime?.activity || [], a => a.date, addDays(week.start, -28), week.start);
  const avg = (n: number) => n / 4;
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
  const byId = new Map(games.map(e => [e.id, e]));

  const priorHours = avg(before.filter(e => e.kind === 'playtime').reduce((n, e) => n + e.delta, 0));
  const priorAch = avg(before.filter(e => e.kind === 'achievements').reduce((n, e) => n + e.delta, 0));
  const priorEp = avg(Math.max(0, animeBefore.reduce((n, a) => n + a.delta, 0)));
  const writing = src.writing || NO_WRITING;
  const writeWeek = within(writing, e => e.at, week.start, week.end);
  const priorWords = avg(within(writing, e => e.at, addDays(week.start, -28), week.start).reduce((n, e) => n + Math.max(0, e.delta), 0));

  const make = (): Omit<Mission, 'done'> => {
    const base = { id: week.key + ':' + kind, kind, xp: MISSION_XP };
    switch (kind) {
      case 'hours': {
        const target = priorHours >= 1 ? clamp(priorHours * 1.15, 3, 40) : pick([4, 6, 8], random);
        const progress = play.reduce((n, e) => n + e.delta, 0);
        return { ...base, world: 'game', title: 'Juega ' + target + ' h esta semana', detail: priorHours >= 1 ? 'Un poco más que tu media de ' + Math.round(priorHours) + ' h' : 'Tu primera meta de horas', unit: 'h', target, progress };
      }
      case 'days': {
        const target = pick([3, 4, 5], random);
        return { ...base, world: 'game', title: 'Juega ' + target + ' días distintos', detail: 'Constancia antes que maratón', unit: 'días', target, progress: new Set(play.map(e => localDay(e.at))).size };
      }
      case 'variety': {
        const target = pick([2, 3, 4], random);
        return { ...base, world: 'game', title: 'Juega a ' + target + ' juegos distintos', detail: 'Reparte el amor por tu biblioteca', unit: 'juegos', target, progress: new Set(play.map(e => e.game)).size };
      }
      case 'achievements': {
        const target = priorAch >= 1 ? clamp(priorAch * 1.2, 5, 60) : pick([5, 10, 15], random);
        return { ...base, world: 'game', title: 'Desbloquea ' + target + ' logros', detail: 'Cuentan los logros verificados de Steam', unit: 'logros', target, progress: events.filter(e => e.kind === 'achievements').reduce((n, e) => n + e.delta, 0) };
      }
      case 'backlog': {
        // A game that had less than an hour before this session counts as newly started.
        const fresh = new Set(play.filter(e => e.total - e.delta < 1).map(e => e.game));
        return { ...base, world: 'game', title: 'Estrena un juego del backlog', detail: 'Uno que tuviera menos de 1 h', unit: 'juego', target: 1, progress: fresh.size };
      }
      case 'close': {
        const near = new Set(events.filter(e => {
          const total = byId.get(e.game)?.achievements?.total || 0;
          return e.kind === 'achievements' && total > 0 && e.total / total >= 0.75;
        }).map(e => e.game));
        return { ...base, world: 'game', title: 'Empuja un juego hacia el 100 %', detail: 'Logros nuevos en un juego por encima del 75 %', unit: 'juego', target: 1, progress: near.size };
      }
      case 'perfect':
        return { ...base, world: 'game', title: 'Consigue un 100 %', detail: 'Todos los logros de un juego', unit: 'juego', target: 1, progress: new Set(events.filter(e => e.kind === 'perfect').map(e => e.game)).size };
      case 'episodes': {
        const target = priorEp >= 1 ? clamp(priorEp * 1.2, 3, 40) : pick([3, 6, 9], random);
        return { ...base, world: 'anime', title: 'Ve ' + target + ' episodios de anime', detail: priorEp >= 1 ? 'Tu media: ' + Math.round(priorEp) + ' por semana' : 'Cualquier serie de tu biblioteca', unit: 'episodios', target, progress: Math.max(0, animeWeek.reduce((n, a) => n + a.delta, 0)) };
      }
      case 'finish':
        return { ...base, world: 'anime', title: 'Termina una temporada', detail: 'Márcala como completada', unit: 'temporada', target: 1, progress: new Set(animeWeek.filter(a => a.status === 'Completado').map(a => a.title)).size };
      case 'words': {
        const target = priorWords >= 50 ? Math.max(300, Math.min(5000, Math.round(priorWords * 1.15 / 50) * 50)) : pick([300, 500, 800], random);
        return { ...base, world: 'story', title: 'Escribe ' + target.toLocaleString('es-ES') + ' palabras', detail: priorWords >= 50 ? 'Tu media: ' + Math.round(priorWords).toLocaleString('es-ES') + ' por semana' : 'En el Taller de cualquier historia', unit: 'palabras', target, progress: writeWeek.reduce((n, e) => n + Math.max(0, e.delta), 0) };
      }
      case 'movies':
        // Built by movieMissionCard; never drawn from the weekly pool.
        return { ...base, world: 'movie', title: 'Ve una película', detail: 'Películas', unit: 'películas', target: 1, progress: 0 };
      case 'bunker':
        // Built by bunkerMissionCard with the Bunker Diario data; never drawn from the weekly pool.
        return { ...base, world: 'discipline', title: 'Completa el búnker', detail: 'Bunker Diario', unit: 'días', target: 1, progress: 0 };
      case 'story':
        return { ...base, world: 'story', title: 'Vuelve a una de tus historias', detail: 'Edita la ficha, un personaje o el PDF', unit: 'historia', target: 1, progress: within(src.activity?.stories || [], s => s.updated, week.start, week.end).length };
    }
  };
  const m = make();
  return { ...m, progress: Math.round(m.progress * 10) / 10, done: m.progress >= m.target };
}

/** Three missions per week: one volume goal, one challenge and one from another world. */
export function weeklyMissions(now: Date, src: Sources): Mission[] {
  const random = seeded(hash('nexus:' + weekOf(now).key));
  const hasSteam = src.entries.some(e => e.kind === 'game' && e.platform === 'Steam');
  const library = src.anime?.library || [];
  const hasStories = src.entries.some(e => e.kind === 'story');
  // The pools depend only on what exists, so the choice never changes during the week.
  const volume: MissionKind[] = ['hours', 'days', 'variety'];
  const challenge: MissionKind[] = hasSteam ? ['achievements', 'backlog', 'close', 'perfect'] : ['backlog'];
  // Writing missions join the pool only after a week with words, so the current week never changes.
  const wrote = hasStories && (src.writing || []).some(e => e.delta > 0 && Date.parse(e.at) < weekOf(now).start.getTime());
  const other: MissionKind[] = [...(library.length ? ['episodes', 'finish'] as const : []), ...(hasStories ? ['story'] as const : []), ...(wrote ? ['words'] as const : [])];
  const chosen: MissionKind[] = [pick(volume, random), pick(challenge, random)];
  chosen.push(other.length ? pick(other, random) : pick(volume.filter(k => !chosen.includes(k)), random));
  return chosen.map(kind => missionFor(kind, now, src));
}

/** Missions completed in every week since the archive has history, this week included (at most two years). */
export function missionsCompleted(now: Date, src: Sources) {
  const dates = [...src.games.map(e => e.at), ...(src.anime?.activity || []).map(a => a.date), ...(src.activity?.stories || []).map(s => s.updated), ...(src.writing || []).map(e => e.at)];
  if (!dates.length) return 0;
  const first = new Date(Math.max(Math.min(...dates.map(d => Date.parse(d))), now.getTime() - 104 * 7 * DAY));
  let count = 0;
  for (let week = startOfWeek(first); week.getTime() <= now.getTime(); week = addDays(week, 7))
    count += weeklyMissions(week, src).filter(m => m.done).length;
  return count;
}

/** "Quedan 3 días", "Último día". */
export function timeLeft(now: Date) {
  const days = Math.ceil((weekOf(now).end.getTime() - now.getTime()) / DAY);
  return days <= 1 ? 'Último día' : 'Quedan ' + days + ' días';
}

/** The Disciplina mission (Bunker Diario), shown as a fourth card: it never changes the other three. */
export function bunkerMissionCard(now: Date, d: BunkerData): Mission {
  const m = bunkerMission(now, d);
  return { id: m.id, kind: 'bunker', world: 'discipline', title: 'Completa el búnker ' + m.target + ' días', detail: 'Todas las tareas del día, sin comodín ni código', unit: 'días', target: m.target, progress: m.progress, done: m.done, xp: MISSION_XP };
}

/** Every dated viewing (yyyy-mm-dd) of every film in the archive. */
function viewingDays(entries: Entry[]) { return entries.filter(e => e.kind === 'movie').flatMap(e => info(e).watched); }

/**
 * "Ve N películas esta semana": a separate card, like the bunker one, so the three usual missions and
 * their past XP never change. It only exists in weeks that start after the first dated viewing.
 */
export function movieMissionCard(now: Date, entries: Entry[]): Mission | null {
  const week = weekOf(now), start = localDay(week.start), end = localDay(week.end);
  const days = viewingDays(entries);
  if (!days.some(d => d < start)) return null;
  const target = pick([1, 2, 3], seeded(hash('nexus:' + week.key + ':movies')));
  const progress = days.filter(d => d >= start && d < end).length;
  return { id: week.key + ':movies', kind: 'movies', world: 'movie', title: target === 1 ? 'Ve una película esta semana' : 'Ve ' + target + ' películas esta semana', detail: 'Cuentan también las que vuelves a ver', unit: target === 1 ? 'película' : 'películas', target, progress, done: progress >= target, xp: MISSION_XP };
}

/** Film missions completed since the first viewing (at most two years). */
export function movieMissionsCompleted(now: Date, entries: Entry[]) {
  const days = viewingDays(entries).sort();
  if (!days.length) return 0;
  const first = new Date(Math.max(new Date(days[0] + 'T00:00:00').getTime(), now.getTime() - 104 * 7 * DAY));
  let n = 0;
  for (let week = startOfWeek(first); week.getTime() <= now.getTime(); week = addDays(week, 7)) if (movieMissionCard(week, entries)?.done) n++;
  return n;
}
