import { type ActivityData, localDay } from './activity';
import { isPerfect, type Entry } from './model';
import { groups, type Archive } from '../anime/model';

export const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Years that have anything recorded, newest first; always includes the current year. */
export function reportYears(activity: ActivityData | null, anime: Archive | null, now = new Date()) {
  const years = new Set<number>([now.getFullYear()]);
  for (const e of activity?.games || []) years.add(new Date(e.at).getFullYear());
  for (const s of activity?.stories || []) years.add(new Date(s.updated).getFullYear());
  for (const a of anime?.activity || []) years.add(new Date(a.date).getFullYear());
  for (const x of anime?.library || []) if (x.personal.finished) years.add(Number(x.personal.finished.slice(0, 4)));
  return [...years].sort((a, b) => b - a);
}

export function yearReport(year: number, entries: Entry[], activity: ActivityData | null, anime: Archive | null) {
  const inYear = (iso: string) => new Date(iso).getFullYear() === year;
  const games = (activity?.games || []).filter(e => inYear(e.at));
  const play = games.filter(e => e.kind === 'playtime');
  const perGame = new Map<string, { game: string; title: string; hours: number }>();
  for (const e of play) {
    const g = perGame.get(e.game) || { game: e.game, title: e.title, hours: 0 };
    g.hours += e.delta; g.title = e.title; perGame.set(e.game, g);
  }
  const gamingMonths = Array(12).fill(0) as number[];
  for (const e of play) gamingMonths[new Date(e.at).getMonth()] += e.delta;

  // Anime: completions dated in the year (finish date, or a "Completado" event when there is no date).
  const animeEvents = (anime?.activity || []).filter(a => inYear(a.date));
  const completedByEvent = new Set(animeEvents.filter(a => a.status === 'Completado').map(a => a.title));
  const completed = (anime?.library || []).filter(x => x.personal.status === 'Completado' &&
    (x.personal.finished ? x.personal.finished.startsWith(String(year)) : completedByEvent.has(x.media.title)));
  // Net change: lowering a counter (a correction) takes episodes back. The activity log is a record of edits,
  // not a ledger (some counter changes leave no event), so the year is also capped at what is watched today.
  const watchedNow = (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0);
  const episodes = Math.min(watchedNow, Math.max(0, animeEvents.reduce((n, a) => n + a.delta, 0)));
  const genres = new Map<string, number>();
  for (const x of completed) for (const g of x.media.genres) genres.set(g, (genres.get(g) || 0) + 1);
  const animeMonths = Array(12).fill(0) as number[];
  for (const a of animeEvents) animeMonths[new Date(a.date).getMonth()] += a.delta;
  for (let m = 0; m < 12; m++) animeMonths[m] = Math.max(0, animeMonths[m]);

  // The busiest month counts distinct active days across the three worlds (one unit for all).
  const activeDays = Array.from({ length: 12 }, () => new Set<string>());
  for (const e of games) activeDays[new Date(e.at).getMonth()].add(localDay(e.at));
  for (const a of animeEvents) activeDays[new Date(a.date).getMonth()].add(localDay(a.date));
  const storiesEdited = (activity?.stories || []).filter(s => inYear(s.updated));
  for (const s of storiesEdited) activeDays[new Date(s.updated).getMonth()].add(localDay(s.updated));
  const daysPerMonth = activeDays.map(d => d.size);
  const busiest = Math.max(...daysPerMonth) > 0 ? daysPerMonth.indexOf(Math.max(...daysPerMonth)) : -1;

  const stories = entries.filter(e => e.kind === 'story');
  const firstGame = (activity?.games || []).reduce<string | null>((m, e) => !m || e.at < m ? e.at : m, null);
  const firstAnime = (anime?.activity || []).reduce<string | null>((m, a) => !m || a.date < m ? a.date : m, null);
  const allGames = entries.filter(e => e.kind === 'game');

  return {
    year,
    gaming: {
      hours: play.reduce((n, e) => n + e.delta, 0),
      games: perGame.size,
      top: [...perGame.values()].sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title, 'es')).slice(0, 5),
      achievements: games.filter(e => e.kind === 'achievements').reduce((n, e) => n + e.delta, 0),
      perfect: games.filter(e => e.kind === 'perfect').sort((a, b) => a.at.localeCompare(b.at)),
      months: gamingMonths,
    },
    anime: {
      episodes,
      completed: completed.length,
      topRated: completed.filter(x => x.personal.rating !== null).sort((a, b) => (b.personal.rating ?? 0) - (a.personal.rating ?? 0) || a.media.title.localeCompare(b.media.title, 'es')).slice(0, 5),
      genres: [...genres.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, 5),
      months: animeMonths,
    },
    stories: {
      edited: storiesEdited.length,
      characters: stories.reduce((n, e) => n + e.characters.length, 0),
      transformations: stories.reduce((n, e) => n + e.characters.reduce((m, c) => m + (c.transformations?.length || 0), 0), 0),
    },
    daysPerMonth, busiest,
    totals: {
      games: allGames.length,
      hours: allGames.reduce((n, e) => n + e.hours, 0),
      perfect: allGames.filter(isPerfect).length,
      anime: anime ? groups(anime.library).length : 0,
      episodes: (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0),
      stories: stories.length,
    },
    since: { gaming: firstGame, anime: firstAnime },
  };
}
export type YearReport = ReturnType<typeof yearReport>;
