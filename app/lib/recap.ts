import { rarest, type AchievementLog } from './chronicle';
import { totalWords, totalChapters, type WritingSummary } from './writing';
import { isPerfect, type Entry } from './model';
import type { ActivityData } from './activity';
import type { Archive } from '../anime/model';
import { groups } from '../anime/model';
import { countBeings } from './album';
import { yearReport } from './report';
import type { Badge } from './badges';
import type { NexusLevel } from './level';
import { isSeen, viewings, info } from './movies';

export type ArchetypeId = 'hunter' | 'devoted' | 'collector' | 'otaku' | 'creator' | 'explorer';
export const archetypes: Record<ArchetypeId, { name: string; line: string }> = {
  hunter: { name: 'Cazador de platinos', line: 'No juegas para terminar: juegas para completarlo todo.' },
  devoted: { name: 'El devoto', line: 'Pocos mundos, cientos de horas en cada uno.' },
  collector: { name: 'Coleccionista de mundos', line: 'Tu biblioteca es más grande que cualquier calendario.' },
  otaku: { name: 'Alma otaku', line: 'Cada temporada nueva es una cita que no te pierdes.' },
  creator: { name: 'Arquitecto de historias', line: 'Juegas, ves… y luego construyes tus propios universos.' },
  explorer: { name: 'Explorador total', line: 'Un poco de todo y siempre con ganas de más.' },
};

/** The strongest trait of the archive, each score normalised to roughly 0–1. */
export function archetype(entries: Entry[], anime: Archive | null): ArchetypeId {
  const games = entries.filter(e => e.kind === 'game');
  const steam = games.filter(e => e.platform === 'Steam' && e.achievements?.state === 'verified' && e.achievements.total > 0);
  const played = games.filter(e => e.hours >= 1);
  const hours = games.reduce((n, e) => n + e.hours, 0);
  const episodes = (anime?.library || []).reduce((n, x) => n + x.personal.watched, 0);
  const characters = countBeings(entries.filter(e => e.kind === 'story'));
  const scores: Record<ArchetypeId, number> = {
    hunter: steam.length >= 5 ? games.filter(isPerfect).length / steam.length * 2.2 : 0,
    devoted: played.length ? Math.min(1.2, hours / played.length / 60) : 0,
    collector: games.length >= 40 ? Math.min(1.2, (games.length - played.length) / games.length * 1.6) : 0,
    otaku: Math.min(1.3, episodes / Math.max(1, episodes * 0.4 + hours * 2.5) * 1.4),
    creator: Math.min(1.3, characters / 12),
    explorer: 0.35,
  };
  return (Object.keys(scores) as ArchetypeId[]).reduce((best, id) => scores[id] > scores[best] ? id : best, 'explorer');
}

export function recapData(year: number, entries: Entry[], anime: Archive | null, activity: ActivityData | null, badgeList: Badge[], level: NexusLevel, log: AchievementLog | null = null, writing: WritingSummary | null = null) {
  const report = yearReport(year, entries, activity, anime, log, writing?.log || []);
  const unlocks = log?.unlocks || [];
  const ofYear = rarest(unlocks.filter(u => u.at !== null && new Date(u.at).getFullYear() === year), 1)[0];
  const rareOne = ofYear || rarest(unlocks, 1)[0] || null;
  const games = entries.filter(e => e.kind === 'game');
  const top = [...games].sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title, 'es')).slice(0, 5);
  const unlocked = games.reduce((n, e) => n + (e.platform === 'Steam' && e.achievements?.state === 'verified' ? e.achievements.unlocked : 0), 0);
  const series = anime ? groups(anime.library) : [];
  const ranked = series.map(g => ({
    title: g[0].personal.group || g[0].media.title, poster: g[0].media.poster,
    watched: g.reduce((n, x) => n + x.personal.watched, 0),
    rating: Math.max(-1, ...g.map(x => x.personal.rating ?? -1)),
  })).sort((a, b) => b.rating - a.rating || b.watched - a.watched || a.title.localeCompare(b.title, 'es'));
  const stories = entries.filter(e => e.kind === 'story');
  const earned = badgeList.filter(b => b.tier >= 0);
  const best = [...earned].sort((a, b) => b.tier - a.tier || b.progress - a.progress)[0] || null;
  const id = archetype(entries, anime);
  // Películas: lifetime numbers, this year's from the report, and the best-rated film.
  const films = entries.filter(e => e.kind === 'movie');
  const seenFilms = films.filter(isSeen);
  const bestFilm = [...seenFilms].sort((a, b) => b.rating - a.rating || viewings(b) - viewings(a) || a.title.localeCompare(b.title, 'es'))[0] || null;
  return {
    year,
    hours: report.totals.hours, hoursYear: report.gaming.hours,
    games: games.length, played: games.filter(e => e.hours > 0).length,
    top: top.map(e => ({ id: e.id, title: e.title, hours: e.hours, appid: e.platform === 'Steam' ? e.appid : undefined, cover: e.cover, perfect: isPerfect(e) })),
    perfect: report.totals.perfect, perfectYear: report.gaming.perfect.length,
    achievements: unlocked, achievementsYear: report.gaming.achievements,
    episodes: report.totals.episodes, animeHours: Math.round(report.totals.episodes * 24 / 60),
    series: series.length, favourite: ranked[0] || null,
    stories: stories.length, characters: report.stories.characters, forms: report.stories.transformations,
    words: totalWords(writing), wordsYear: report.stories.words, chapters: totalChapters(writing),
    movies: {
      seen: seenFilms.length, viewings: seenFilms.reduce((n, e) => n + viewings(e), 0),
      hours: Math.round(seenFilms.reduce((n, e) => n + (info(e).minutes || 0) * viewings(e), 0) / 6) / 10,
      year: report.movies.films, yearViewings: report.movies.viewings,
      best: bestFilm ? { title: bestFilm.title, poster: bestFilm.cover, rating: bestFilm.rating, times: viewings(bestFilm) } : null,
    },
    badges: { earned: earned.length, total: badgeList.length, best },
    level: { level: level.level, rank: level.rank, xp: level.xp },
    archetype: { id, ...archetypes[id] },
    rare: rareOne && rareOne.percent !== null ? { name: rareOne.name, percent: rareOne.percent, appid: rareOne.appid, icon: rareOne.icon, game: entries.find(e => e.id === rareOne.game)?.title || 'Steam', ofYear: !!ofYear } : null,
  };
}
export type RecapData = ReturnType<typeof recapData>;
