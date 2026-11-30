import type { ActivityData } from './activity';
import { formatDuration, localDay } from './activity';
import type { Entry } from './model';
import type { Archive } from '../anime/model';
import type { WritingEvent } from './writing';
import { info, isSeen, runtime } from './movies';

export type World = 'game' | 'anime' | 'story' | 'movie';
export type Target = { kind: World; id: string };
export type FeedItem = { key: string; world: World; at: string; title: string; detail: string; target: Target | null };

/**
 * One feed across the three worlds. Syncs every 15 minutes would flood it, so playtime and
 * achievements are merged per game and day, and episodes per anime and day.
 */
export function buildFeed(activity: ActivityData | null, anime: Archive | null, limit = 12, writing: WritingEvent[] = [], entries: Entry[] = []): FeedItem[] {
  const items: FeedItem[] = [];
  const merged = new Map<string, { at: string; title: string; game: string; hours: number; achievements: number; perfect: boolean }>();
  for (const e of activity?.games || []) {
    const key = e.game + '|' + localDay(e.at);
    const m = merged.get(key) || { at: e.at, title: e.title, game: e.game, hours: 0, achievements: 0, perfect: false };
    if (e.at > m.at) { m.at = e.at; m.title = e.title; }
    if (e.kind === 'playtime') m.hours += e.delta;
    else if (e.kind === 'achievements') m.achievements += e.delta;
    else m.perfect = true;
    merged.set(key, m);
  }
  for (const [key, m] of merged) {
    const parts = [m.hours > 0 ? 'Jugado ' + formatDuration(m.hours) : '', m.achievements ? '+' + m.achievements + (m.achievements === 1 ? ' logro' : ' logros') : '', m.perfect ? '100 % conseguido' : ''].filter(Boolean);
    items.push({ key: 'g:' + key, world: 'game', at: m.at, title: m.title, detail: parts.join(' · '), target: { kind: 'game', id: m.game } });
  }

  const idByTitle = new Map((anime?.library || []).map(x => [x.media.title, x.media.id]));
  const shows = new Map<string, { at: string; title: string; episodes: number; status: string }>();
  for (const a of anime?.activity || []) {
    const key = a.title + '|' + localDay(a.date);
    const s = shows.get(key) || { at: a.date, title: a.title, episodes: 0, status: a.status };
    if (a.date >= s.at) { s.at = a.date; s.status = a.status; }
    s.episodes += a.delta;
    shows.set(key, s);
  }
  for (const [key, s] of shows) {
    const detail = s.episodes > 0 ? '+' + s.episodes + (s.episodes === 1 ? ' episodio' : ' episodios') + ' · ' + s.status : s.episodes < 0 ? 'Progreso corregido · ' + s.status : 'Estado: ' + s.status;
    const id = idByTitle.get(s.title);
    items.push({ key: 'a:' + key, world: 'anime', at: s.at, title: s.title, detail, target: id ? { kind: 'anime', id } : null });
  }

  // La Forja: words written per chapter and day.
  const sessions = new Map<string, { at: string; story: string; storyTitle: string; title: string; words: number }>();
  for (const w of writing) {
    const key = w.chapter + '|' + localDay(w.at);
    const s = sessions.get(key) || { at: w.at, story: w.story, storyTitle: w.storyTitle, title: w.title, words: 0 };
    if (w.at >= s.at) { s.at = w.at; s.title = w.title; s.storyTitle = w.storyTitle; }
    s.words += w.delta; sessions.set(key, s);
  }
  for (const [key, s] of sessions) items.push({ key: 'w:' + key, world: 'story', at: s.at, title: s.storyTitle, detail: (s.words > 0 ? 'Escritas ' + s.words.toLocaleString('es-ES') + (s.words === 1 ? ' palabra' : ' palabras') : 'Revisión') + ' · «' + s.title + '»', target: { kind: 'story', id: s.story } });

  // Películas: one item per viewing (the date has no time, so it sits at midday).
  for (const e of entries) {
    if (e.kind !== 'movie') continue;
    const dates = [...info(e).watched].sort();
    dates.forEach((day, i) => {
      const [y, m, d] = day.split('-').map(Number);
      const parts = [i ? 'Vuelta a ver (' + (i + 1) + '.ª vez)' : 'Vista', e.rating > 0 ? e.rating.toLocaleString('es-ES') + ' / 10' : '', runtime(info(e).minutes)].filter(Boolean);
      items.push({ key: 'm:' + e.id + ':' + i, world: 'movie', at: new Date(y, m - 1, d, 12).toISOString(), title: e.title, detail: parts.join(' · '), target: { kind: 'movie', id: e.id } });
    });
  }

  for (const story of activity?.stories || [])
    items.push({ key: 's:' + story.id, world: 'story', at: story.updated, title: story.title, detail: 'Historia actualizada', target: { kind: 'story', id: story.id } });

  return items.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key)).slice(0, limit);
}

export type SearchHit = { key: string; world: World; title: string; subtitle: string; target: Target };

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');

/** Search games, anime (one hit per series), films, and stories with their characters. Prefix matches first. */
export function searchAll(query: string, entries: Entry[], anime: Archive | null, perWorld = 5): SearchHit[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const score = (...texts: string[]) => {
    let best = -1;
    for (const t of texts) { const f = fold(t || ''); if (f.startsWith(q)) best = Math.max(best, 2); else if (f.includes(q)) best = Math.max(best, 1); }
    return best;
  };
  const top = (hits: (SearchHit & { score: number })[]) => hits.filter(h => h.score >= 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'es')).slice(0, perWorld).map(({ score: _score, ...h }) => h);

  const games = top(entries.filter(e => e.kind === 'game').map(e => ({ key: 'g:' + e.id, world: 'game' as const, title: e.title, subtitle: e.platform + (e.hours > 0 ? ' · ' + formatDuration(e.hours) : ''), target: { kind: 'game' as const, id: e.id }, score: score(e.title) })));

  const series = new Map<string, { title: string; firstId: string; texts: string[]; count: number }>();
  for (const x of anime?.library || []) {
    const key = x.personal.seriesId || (x.personal.group ? 'group:' + fold(x.personal.group) : x.media.id);
    const name = anime?.series?.find(s => s.id === x.personal.seriesId)?.title || x.personal.group || x.media.title;
    const s = series.get(key) || { title: name, firstId: x.media.id, texts: [name], count: 0 };
    s.texts.push(x.media.title, x.media.original, x.media.english, ...x.personal.tags);
    s.count++;
    series.set(key, s);
  }
  const animeHits = top([...series.entries()].map(([key, s]) => ({ key: 'a:' + key, world: 'anime' as const, title: s.title, subtitle: s.count > 1 ? s.count + ' temporadas y obras' : 'Anime', target: { kind: 'anime' as const, id: s.firstId }, score: score(...s.texts) })));

  const storyHits: (SearchHit & { score: number })[] = [];
  for (const e of entries.filter(e => e.kind === 'story')) {
    storyHits.push({ key: 's:' + e.id, world: 'story', title: e.title, subtitle: e.genre || 'Historia original', target: { kind: 'story', id: e.id }, score: score(e.title, e.genre) });
    e.characters.forEach((c, i) => storyHits.push({ key: 's:' + e.id + ':' + i, world: 'story', title: c.name, subtitle: (c.role === 'antagonist' ? 'Antagonista' : 'Personaje') + ' en ' + e.title, target: { kind: 'story', id: e.id }, score: score(c.name, ...(c.transformations || []).map(t => t.name)) }));
  }
  const movieHits = top(entries.filter(e => e.kind === 'movie').map(e => {
    const m = info(e);
    return { key: 'm:' + e.id, world: 'movie' as const, title: e.title, subtitle: [m.year, m.director, isSeen(e) ? (e.rating > 0 ? e.rating.toLocaleString('es-ES') + ' / 10' : 'Vista') : 'Por ver'].filter(Boolean).join(' · '),
      target: { kind: 'movie' as const, id: e.id }, score: score(e.title, m.original, m.director, ...m.cast) };
  }));
  return [...games, ...animeHits, ...movieHits, ...top(storyHits)];
}
