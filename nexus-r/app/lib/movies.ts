import type { Entry } from './model';
import type { MovieDetail } from '../movies/catalog';

export type Movie = Entry & { kind: 'movie' };
export type MovieInfo = NonNullable<Entry['movie']>;
export const movieFilters = ['Todas', 'Vistas', 'Por ver', 'Favoritas'] as const;
export type MovieFilter = typeof movieFilters[number];
export const movieSorts = { recent: 'Vistas hace poco', added: 'Añadidas hace poco', title: 'Título', year: 'Año', rating: 'Tu nota' } as const;
export type MovieSort = keyof typeof movieSorts;

const EMPTY: MovieInfo = { original: '', year: null, minutes: null, director: '', cast: [], country: '', watched: [], favorite: false, notes: '' };
export const info = (e: Entry): MovieInfo => ({ ...EMPTY, ...(e.movie || {}) });
export const isMovie = (e: Entry): e is Movie => e.kind === 'movie';
export const isSeen = (e: Entry) => e.status === 'Completado' || info(e).watched.length > 0;
/** Every viewing counts; a film marked as seen without dates counts once. */
export const viewings = (e: Entry) => isSeen(e) ? Math.max(1, info(e).watched.length) : 0;
export const lastWatched = (e: Entry) => [...info(e).watched].sort().at(-1) || '';

export function today(now = new Date()) {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

export function movieStats(movies: Entry[]) {
  const seen = movies.filter(isSeen);
  const rated = seen.filter(e => e.rating > 0);
  const minutes = seen.reduce((n, e) => n + (info(e).minutes || 0) * viewings(e), 0);
  return {
    total: movies.length, seen: seen.length, pending: movies.length - seen.length,
    viewings: movies.reduce((n, e) => n + viewings(e), 0),
    hours: Math.round(minutes / 6) / 10,
    average: rated.length ? Math.round(rated.reduce((n, e) => n + e.rating, 0) / rated.length * 10) / 10 : null,
    favorites: movies.filter(e => info(e).favorite).length,
  };
}

export function filterMovies(movies: Entry[], filter: MovieFilter, query: string) {
  const q = query.trim().toLocaleLowerCase('es');
  return movies.filter(e => (filter === 'Todas' || (filter === 'Vistas' ? isSeen(e) : filter === 'Por ver' ? !isSeen(e) : info(e).favorite))
    && (!q || [e.title, info(e).original, info(e).director, e.genre, ...info(e).cast].some(t => t.toLocaleLowerCase('es').includes(q))));
}

export function sortMovies(movies: Entry[], sort: MovieSort, order: string[] = []) {
  const pos = new Map(order.map((id, i) => [id, i]));
  const byTitle = (a: Entry, b: Entry) => a.title.localeCompare(b.title, 'es');
  const list = [...movies];
  switch (sort) {
    case 'title': return list.sort(byTitle);
    case 'year': return list.sort((a, b) => (info(b).year || 0) - (info(a).year || 0) || byTitle(a, b));
    case 'rating': return list.sort((a, b) => b.rating - a.rating || byTitle(a, b));
    case 'added': return list.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    default: return list.sort((a, b) => lastWatched(b).localeCompare(lastWatched(a)) || (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
  }
}

/** A new film card from the catalog: seen today, or on the watchlist. */
export function movieFromCatalog(d: MovieDetail, seen: boolean, now = new Date()): Movie {
  return {
    id: 'movie-' + d.qid + '-' + Math.random().toString(36).slice(2, 8),
    kind: 'movie', title: d.title.slice(0, 160), synopsis: d.synopsis.slice(0, 12000), cover: d.poster,
    status: seen ? 'Completado' : 'Pendiente', platform: '', hours: 0, rating: 0,
    genre: d.genres.slice(0, 3).join(', ').slice(0, 100), seasons: [], characters: [], pdf: '',
    movie: { ...EMPTY, qid: d.qid, original: d.original.slice(0, 200), year: d.year, minutes: d.minutes, director: d.director.slice(0, 300),
      cast: d.cast.slice(0, 12).map(c => c.slice(0, 120)), country: d.country.slice(0, 120), watched: seen ? [today(now)] : [] },
  };
}

/** A blank card for a film that is not in the catalog. */
export function blankMovie(): Movie {
  return { id: 'movie-' + Math.random().toString(36).slice(2, 12), kind: 'movie', title: '', synopsis: '', cover: '', status: 'Completado', platform: '', hours: 0, rating: 0, genre: '', seasons: [], characters: [], pdf: '', movie: { ...EMPTY, watched: [today()] } };
}

/** Is this Wikidata film already in the archive? */
export const inArchive = (movies: Entry[], qid: string) => movies.find(e => info(e).qid === qid) || null;

export function runtime(minutes: number | null) {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
}
