import { isPerfect, type Entry } from './model';
import type { ActivityData } from './activity';
import { groups, type Archive, type LibraryItem } from '../anime/model';
import { info, isSeen, lastWatched, viewings } from './movies';
import { countBeings } from './album';

const DAY = 86400000;

/** What the home page shows under "Ahora mismo": the latest game, anime and story, with honest fallbacks. */
export function spotlight(entries: Entry[], activity: ActivityData | null, anime: Archive | null, now = new Date()) {
  const byId = new Map(entries.map(e => [e.id, e]));
  const events = activity?.games || [];

  // Game: the last one played (history), otherwise the most played one. One sync records every game
  // played since the previous one at the same instant; among those, the longest session wins.
  const lastPlay = events.filter(e => e.kind === 'playtime' && byId.has(e.game)).sort((a, b) => b.at.localeCompare(a.at) || b.delta - a.delta)[0];
  const games = entries.filter(e => e.kind === 'game');
  const gameEntry = lastPlay ? byId.get(lastPlay.game)! : [...games].sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title, 'es'))[0];
  const game = gameEntry ? {
    entry: gameEntry,
    lastPlayed: lastPlay?.at ?? null,
    weekHours: events.filter(e => e.kind === 'playtime' && e.game === gameEntry.id && now.getTime() - Date.parse(e.at) < 7 * DAY).reduce((n, e) => n + e.delta, 0),
  } : null;

  // Anime: what is being watched, otherwise the most recent one (finish date or last update).
  const items = anime?.library || [];
  const isWatching = (x: LibraryItem) => x.personal.status === 'Viendo' || x.personal.status === 'Reviendo';
  const recency = (x: LibraryItem) => x.personal.finished && x.personal.finished > x.updated.slice(0, 10) ? x.personal.finished : x.updated;
  const watching = items.filter(isWatching).sort((a, b) => b.updated.localeCompare(a.updated))[0];
  const latest = watching || [...items].sort((a, b) => recency(b).localeCompare(recency(a)) || a.media.title.localeCompare(b.media.title, 'es'))[0];
  const series = latest ? anime?.series?.find(s => s.id === latest.personal.seriesId) : undefined;
  const animeCard = latest ? {
    item: latest, watching: !!watching,
    title: series?.title || latest.personal.group || latest.media.title,
    season: series && series.title !== latest.media.title ? latest.media.title : '',
    poster: series?.poster || latest.media.poster,
  } : null;

  // Story: the last one edited.
  const stories = entries.filter(e => e.kind === 'story');
  const editedId = activity?.stories?.[0]?.id;
  const storyEntry = (editedId && stories.find(s => s.id === editedId)) || stories[0];
  const story = storyEntry ? { entry: storyEntry, updated: activity?.stories?.find(s => s.id === storyEntry.id)?.updated ?? null } : null;

  // Film: the last one seen (latest viewing date), otherwise the newest one on the watchlist.
  const films = entries.filter(e => e.kind === 'movie');
  const seenFilms = films.filter(isSeen).sort((a, b) => lastWatched(b).localeCompare(lastWatched(a)));
  const filmEntry = seenFilms[0] || films[0];
  const movie = filmEntry ? { entry: filmEntry, seen: isSeen(filmEntry), last: lastWatched(filmEntry) || null, times: viewings(filmEntry), year: info(filmEntry).year, director: info(filmEntry).director } : null;

  return { game, anime: animeCard, story, movie };
}

/** Every Steam game at 100 %, most played first. */
export function perfectShelf(entries: Entry[]) {
  return entries.filter(isPerfect).sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title, 'es'));
}

/** Lifetime numbers for the home page. */
export function pulse(entries: Entry[], anime: Archive | null) {
  const games = entries.filter(e => e.kind === 'game');
  const stories = entries.filter(e => e.kind === 'story');
  return {
    hours: games.reduce((n, e) => n + e.hours, 0),
    games: games.length,
    perfect: games.filter(isPerfect).length,
    episodes: (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0),
    series: anime ? groups(anime.library).length : 0,
    characters: countBeings(stories),
    movies: entries.filter(e => e.kind === 'movie' && isSeen(e)).length,
    hasMovies: entries.some(e => e.kind === 'movie'),
  };
}

/** Achievement progress of a Steam game, or null when it is not verified or has none. */
export function achievementProgress(e: Entry) {
  const a = e.achievements;
  if (e.platform !== 'Steam' || a?.state !== 'verified' || !a.total) return null;
  return { unlocked: a.unlocked, total: a.total, percent: Math.floor(a.unlocked / a.total * 100) };
}
