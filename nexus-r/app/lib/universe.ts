import { isPerfect, type Entry } from './model';
import type { Target, World } from './feed';
import { groups, type Archive } from '../anime/model';
import { formatDuration } from './activity';
import { info, isSeen, viewings, runtime } from './movies';
import { beingsOf } from './album';

/** Categorical hues, validated together on the NEXUS dark surface (lightness band, CVD and contrast). */
// Películas (#8a4ff7) was validated with the other three: ΔE 9.7 against anime under deuteranopia, inside the lightness band.
export const worldColors: Record<World, string> = { game: '#ff304a', anime: '#3399e8', story: '#c4861e', movie: '#8a4ff7' };
export const worldNames: Record<World, string> = { game: 'Gaming', anime: 'Anime', story: 'Historias', movie: 'Películas' };

/** Arms in a fixed order. Films get their own arm only when there are films, so a galaxy without them keeps every star where it was. */
export function galaxyWorlds(stars: Pick<Star, 'world'>[]): World[] {
  return stars.some(s => s.world === 'movie') ? ['game', 'anime', 'story', 'movie'] : ['game', 'anime', 'story'];
}
/** Where an arm starts: its turn of the disc. */
export const armAngle = (arm: number, arms: number) => arm * (2 * Math.PI / arms);

export type Star = {
  id: string; target: Target; world: World; title: string; detail: string;
  /** Position in galaxy units: the disc has radius 1. */
  x: number; y: number;
  /** Radius in CSS pixels at zoom 1. */
  r: number; weight: number; perfect: boolean; twinkle: number;
};

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

type Seed = Omit<Star, 'x' | 'y' | 'twinkle'>;

/**
 * Everything in the archive as a spiral galaxy: one arm per world, the heaviest items (most hours,
 * most episodes, most characters) closest to the core. Positions are stable for the same data.
 */
export function galaxy(entries: Entry[], anime: Archive | null): Star[] {
  const seeds: Record<World, Seed[]> = { game: [], anime: [], story: [], movie: [] };
  for (const e of entries) {
    if (e.kind === 'game') {
      const a = e.achievements;
      const ach = e.platform === 'Steam' && a?.state === 'verified' && a.total ? ' · ' + a.unlocked + ' / ' + a.total + ' logros' : '';
      seeds.game.push({ id: e.id, target: { kind: 'game', id: e.id }, world: 'game', title: e.title,
        detail: (e.hours > 0 ? formatDuration(e.hours) + ' jugadas' : 'Sin estrenar') + ach,
        r: 1.3 + 3.2 * Math.sqrt(Math.min(e.hours, 600) / 600), weight: e.hours, perfect: isPerfect(e) });
    } else if (e.kind === 'movie') {
      const m = info(e), seen = isSeen(e);
      seeds.movie.push({ id: e.id, target: { kind: 'movie', id: e.id }, world: 'movie', title: e.title,
        detail: [m.year, runtime(m.minutes), seen ? (e.rating > 0 ? e.rating.toLocaleString('es-ES') + ' / 10' : 'Vista') : 'Por ver'].filter(Boolean).join(' · '),
        r: seen ? 2 + 1.4 * Math.min(4, viewings(e)) * 0.5 + e.rating * 0.15 : 1.4, weight: viewings(e) * 10 + e.rating, perfect: m.favorite });
    } else if (e.kind === 'story') {
      const cast = beingsOf(e).length;
      seeds.story.push({ id: e.id, target: { kind: 'story', id: e.id }, world: 'story', title: e.title,
        detail: (e.genre || 'Historia original') + ' · ' + (cast === 1 ? '1 personaje' : cast + ' personajes'),
        r: 3 + Math.min(3, cast * 0.4), weight: 1 + cast, perfect: false });
    }
  }
  for (const group of anime ? groups(anime.library) : []) {
    const first = group[0];
    const watched = group.reduce((n, x) => n + x.personal.watched, 0);
    const seasons = group.length === 1 ? '1 temporada' : group.length + ' temporadas';
    seeds.anime.push({ id: 'anime-' + first.media.id, target: { kind: 'anime', id: first.media.id }, world: 'anime',
      title: first.personal.group || first.media.title, detail: seasons + ' · ' + watched + ' episodios vistos',
      r: 2 + 3.4 * Math.sqrt(Math.min(watched, 300) / 300), weight: watched,
      perfect: group.every(x => x.personal.status === 'Completado') });
  }
  const stars: Star[] = [];
  const arms = seeds.movie.length ? ['game', 'anime', 'story', 'movie'] as World[] : ['game', 'anime', 'story'] as World[];
  arms.forEach((world, arm) => {
    const list = seeds[world].sort((a, b) => b.weight - a.weight || a.title.localeCompare(b.title, 'es'));
    list.forEach((s, i) => {
      const t = (i + 0.5) / list.length;
      const h1 = hash(s.id), h2 = hash(s.id + '#'), h3 = hash('*' + s.id);
      const radius = 0.1 + 0.86 * Math.sqrt(t) + (h1 - 0.5) * 0.07;
      const angle = armAngle(arm, arms.length) + t * 3.4 + (h2 - 0.5) * (0.5 - 0.25 * t);
      stars.push({ ...s, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, twinkle: h3 * Math.PI * 2 });
    });
  });
  return stars;
}

/** The disc is seen at an angle: its depth axis is squashed to this fraction. */
export const TILT = 0.62;
export type Camera = { w: number; h: number; x: number; y: number; scale: number; angle: number };

/** Galaxy units to CSS pixels on screen, after the slow rotation, the zoom and the pan. */
export function project(cam: Camera, gx: number, gy: number) {
  const c = Math.cos(cam.angle), s = Math.sin(cam.angle);
  const unit = Math.min(cam.w, cam.h) * 0.46 * cam.scale;
  return { x: cam.w / 2 + cam.x + (gx * c - gy * s) * unit, y: cam.h / 2 + cam.y + (gx * s + gy * c) * unit * TILT };
}
/** On-screen radius of a star: zooming in makes stars bigger, but slower than the map. */
export function screenRadius(star: Star, scale: number) { return star.r * Math.max(0.8, Math.min(3, Math.sqrt(scale))); }

/** The star under a screen point (CSS pixels), measured on screen so the tilt and zoom are respected. */
export function pickStar(cam: Camera, stars: Star[], px: number, py: number) {
  let best: Star | null = null, bestD = Infinity;
  for (const s of stars) {
    const p = project(cam, s.x, s.y);
    const d = Math.hypot(p.x - px, p.y - py), reach = Math.max(9, screenRadius(s, cam.scale) + 6);
    if (d <= reach && d < bestD) { best = s; bestD = d; }
  }
  return best;
}

/** Zoom by `factor` keeping the point under the cursor fixed. */
export function zoomAt(cam: Camera, factor: number, px: number, py: number, min = 0.6, max = 9) {
  const scale = Math.max(min, Math.min(max, cam.scale * factor)), k = scale / cam.scale;
  return { x: px - cam.w / 2 - (px - cam.w / 2 - cam.x) * k, y: py - cam.h / 2 - (py - cam.h / 2 - cam.y) * k, scale };
}

/** Faint background dust, stable between renders. */
export function dust(count = 700) {
  return Array.from({ length: count }, (_, i) => {
    const a = hash('dust' + i) * Math.PI * 2, d = Math.sqrt(hash('d' + i)) * 1.5;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, alpha: 0.08 + hash('a' + i) * 0.25, size: 0.4 + hash('s' + i) * 0.9 };
  });
}
