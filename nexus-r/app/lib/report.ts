import { type ActivityData, localDay } from './activity';
import { isPerfect, type Entry } from './model';
import { groups, type Archive } from '../anime/model';
import { dated, perfectTimeline, type AchievementLog } from './chronicle';
import type { WritingEvent } from './writing';
import { info, isSeen } from './movies';
import { countBeings } from './album';

export const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Years that have anything recorded, newest first; always includes the current year. */
export function reportYears(activity: ActivityData | null, anime: Archive | null, now = new Date(), log: AchievementLog | null = null, entries: Entry[] = []) {
  const years = new Set<number>([now.getFullYear()]);
  for (const e of activity?.games || []) years.add(new Date(e.at).getFullYear());
  for (const s of activity?.stories || []) years.add(new Date(s.updated).getFullYear());
  for (const a of anime?.activity || []) years.add(new Date(a.date).getFullYear());
  for (const x of anime?.library || []) if (x.personal.finished) years.add(Number(x.personal.finished.slice(0, 4)));
  for (const u of log ? dated(log.unlocks) : []) years.add(new Date(u.at).getFullYear());
  for (const e of entries) if (e.kind === 'movie') for (const d of info(e).watched) years.add(Number(d.slice(0, 4)));
  return [...years].sort((a, b) => b - a);
}

export function yearReport(year: number, entries: Entry[], activity: ActivityData | null, anime: Archive | null, log: AchievementLog | null = null, writing: WritingEvent[] = []) {
  const wroteYear = writing.filter(w => w.delta > 0 && new Date(w.at).getFullYear() === year);
  // The achievement log has the real date of every unlock, years before the activity history existed.
  const logged = log ? dated(log.unlocks) : [];
  const loggedYear = logged.filter(u => new Date(u.at).getFullYear() === year);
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
  for (const u of loggedYear) activeDays[new Date(u.at).getMonth()].add(localDay(new Date(u.at)));
  for (const w of wroteYear) activeDays[new Date(w.at).getMonth()].add(localDay(w.at));
  for (const a of animeEvents) activeDays[new Date(a.date).getMonth()].add(localDay(a.date));
  const storiesEdited = (activity?.stories || []).filter(s => inYear(s.updated));
  for (const s of storiesEdited) activeDays[new Date(s.updated).getMonth()].add(localDay(s.updated));
  // Películas: every dated viewing in the year (rewatches count as viewings, the film once).
  const films = entries.filter(e => e.kind === 'movie');
  const views = films.flatMap(e => info(e).watched.filter(d => d.startsWith(String(year))).map(day => ({ e, day })));
  for (const v of views) activeDays[Number(v.day.slice(5, 7)) - 1].add(v.day);
  const filmsYear = [...new Map(views.map(v => [v.e.id, v.e])).values()];
  const filmMonths = Array(12).fill(0) as number[];
  for (const v of views) filmMonths[Number(v.day.slice(5, 7)) - 1]++;
  const filmGenres = new Map<string, number>();
  for (const e of filmsYear) for (const g of e.genre.split(',').map(x => x.trim()).filter(Boolean)) filmGenres.set(g, (filmGenres.get(g) || 0) + 1);
  const daysPerMonth = activeDays.map(d => d.size);
  const busiest = Math.max(...daysPerMonth) > 0 ? daysPerMonth.indexOf(Math.max(...daysPerMonth)) : -1;

  const stories = entries.filter(e => e.kind === 'story');
  const firstLogged = logged.reduce<number | null>((m, u) => m === null || u.at < m ? u.at : m, null);
  const firstGame = (activity?.games || []).reduce<string | null>((m, e) => !m || e.at < m ? e.at : m, null);
  const firstAnime = (anime?.activity || []).reduce<string | null>((m, a) => !m || a.date < m ? a.date : m, null);
  const allGames = entries.filter(e => e.kind === 'game');

  return {
    year,
    gaming: {
      hours: play.reduce((n, e) => n + e.delta, 0),
      games: perGame.size,
      top: [...perGame.values()].sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title, 'es')).slice(0, 5),
      achievements: logged.length ? loggedYear.length : games.filter(e => e.kind === 'achievements').reduce((n, e) => n + e.delta, 0),
      perfect: logged.length
        ? perfectTimeline(entries, log!.unlocks).runs.filter(r => new Date(r.completed).getFullYear() === year)
          .map(r => ({ id: 'log-' + r.entry.id, game: r.entry.id, title: r.entry.title, kind: 'perfect' as const, at: new Date(r.completed).toISOString(), since: null, delta: r.count, total: r.count, source: 'steam' as const }))
        : games.filter(e => e.kind === 'perfect').sort((a, b) => a.at.localeCompare(b.at)),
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
      words: wroteYear.reduce((n, w) => n + w.delta, 0),
      writingDays: new Set(wroteYear.map(w => localDay(w.at))).size,
      characters: countBeings(stories),
      transformations: stories.reduce((n, e) => n + e.characters.reduce((m, c) => m + (c.transformations?.length || 0), 0), 0),
    },
    movies: {
      films: filmsYear.length,
      viewings: views.length,
      hours: Math.round(views.reduce((n, v) => n + (info(v.e).minutes || 0), 0) / 6) / 10,
      topRated: filmsYear.filter(e => e.rating > 0).sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title, 'es')).slice(0, 5),
      genres: [...filmGenres.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, 5),
      months: filmMonths,
    },
    daysPerMonth, busiest,
    totals: {
      games: allGames.length,
      hours: allGames.reduce((n, e) => n + e.hours, 0),
      perfect: allGames.filter(isPerfect).length,
      anime: anime ? groups(anime.library).length : 0,
      episodes: (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0),
      stories: stories.length,
      movies: films.filter(isSeen).length,
      watchlist: films.filter(e => !isSeen(e)).length,
    },
    since: { gaming: firstGame, anime: firstAnime, achievements: firstLogged !== null ? new Date(firstLogged).toISOString() : null },
  };
}
export type YearReport = ReturnType<typeof yearReport>;
