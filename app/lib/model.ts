import { z } from 'zod';

export function localFileKey(value: string): string | null {
  if (!value.startsWith('/api/files?')) return null;
  try {
    const url = new URL(value, 'https://nexus.invalid');
    if (url.pathname !== '/api/files' || url.hash || [...url.searchParams.keys()].length !== 1)
      return null;
    return url.searchParams.get('key') || null;
  } catch { return null; }
}

export function validImage(value: string) {
  if (!value) return true;
  if (localFileKey(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

const image = z.string().max(2000).refine(validImage, 'Usa una imagen subida o una URL HTTPS válida.');
const status = z.enum(['Pendiente', 'En curso', 'Completado']);
// La Forja: stable ids let relations and timeline events point at characters.
const characterId = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, 'Identificador de personaje no válido.');
export const entrySchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/, 'Identificador de ficha no válido.'),
  kind: z.enum(['game', 'anime', 'story', 'movie']),
  title: z.string().trim().min(1, 'Escribe un título.').max(160, 'El título admite hasta 160 caracteres.'),
  synopsis: z.string().max(12000).default(''),
  cover: image.default(''),
  status: status.default('Pendiente'),
  platform: z.enum(['Steam', 'PlayStation', '']).default(''),
  hours: z.number().finite().min(0).max(1e7).default(0),
  rating: z.number().finite().min(0).max(10).default(0),
  genre: z.string().trim().max(100).default(''),
  seasons: z.array(z.object({
    name: z.string().trim().min(1, 'Escribe el nombre de la temporada.').max(100),
    watched: z.number().int().min(0).max(10000),
    total: z.number().int().min(1).max(10000),
    status,
  }).refine(s => s.watched <= s.total, 'Los episodios vistos no pueden superar el total.')).max(100).default([]),
  characters: z.array(z.object({
    id: characterId.optional(),
    // Sección del álbum; sin role es un personaje principal (ver app/lib/album.ts).
    role: z.enum(['character', 'ally', 'antagonist', 'demon', 'tournament', 'variant', 'creature', 'object', 'place']).optional(),
    name: z.string().trim().min(1, 'Escribe el nombre del personaje.').max(100),
    description: z.string().max(3000),
    image,
    transformations: z.array(z.object({
      name: z.string().trim().min(1, 'Escribe el nombre de la transformación.').max(100),
      description: z.string().max(3000).default(''),
      image: image.default(''),
      abilities: z.string().max(3000).default(''),
      trigger: z.string().max(1500).default(''),
    })).max(30).optional(),
  })).max(300, 'El álbum de una historia admite hasta 300 fichas.').default([]),
  pdf: z.string().max(2000).refine(s => !s || !!localFileKey(s), 'Selecciona un PDF subido.').default(''),
  relations: z.array(z.object({
    a: characterId, b: characterId,
    kind: z.enum(['aliado', 'mentor', 'enemigo', 'rival', 'familia', 'amor']),
    note: z.string().trim().max(300, 'La nota de una relación admite hasta 300 caracteres.').default(''),
  })).max(300).optional(),
  timeline: z.array(z.object({
    id: characterId,
    when: z.string().trim().max(60, 'La fecha de un acontecimiento admite hasta 60 caracteres.').default(''),
    title: z.string().trim().min(1, 'Escribe el título del acontecimiento.').max(120, 'El título de un acontecimiento admite hasta 120 caracteres.'),
    text: z.string().max(2000).default(''),
    characters: z.array(characterId).max(30).default([]),
  })).max(200).optional(),
  // Momentos: vídeos de escenas de la historia, cada uno en su capítulo de La Forja (ver app/lib/moments.ts).
  moments: z.array(z.object({
    id: characterId,
    title: z.string().trim().min(1, 'Escribe el título del momento.').max(120, 'El título de un momento admite hasta 120 caracteres.'),
    video: z.string().max(2000).refine(s => !!localFileKey(s), 'Sube el vídeo del momento.'),
    poster: image.default(''),
    chapter: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/, 'Capítulo no válido.').optional(),
    text: z.string().max(2000, 'La descripción de un momento admite hasta 2000 caracteres.').default(''),
    characters: z.array(characterId).max(30).default([]),
    // La forma con la que sale cada personaje (el nombre de su transformación).
    forms: z.record(characterId, z.string().trim().max(100)).optional(),
    // Versión libre: el vídeo se inspira en la escena, pero en la historia no ocurre así.
    free: z.boolean().default(false),
    // No canon: una escena de otra historia del mismo universo. No ocurre en esta, así que no tiene capítulo.
    noncanon: z.boolean().optional(),
    // Quién sale sin ficha en el álbum (personajes de otras historias del universo), por su nombre.
    guests: z.array(z.string().trim().min(1).max(60, 'El nombre de un personaje admite hasta 60 caracteres.')).max(12, 'Un momento admite hasta 12 nombres de otros personajes.').optional(),
    seconds: z.number().finite().min(0).max(86400).optional(),
  })).max(200, 'Una historia admite hasta 200 momentos.').optional(),
  // Películas: datos del catálogo (Wikidata) y tu historial de visionados.
  movie: z.object({
    qid: z.string().regex(/^Q\d{1,12}$/, 'Identificador de Wikidata no válido.').optional(),
    original: z.string().trim().max(200).default(''),
    year: z.number().int().min(1870).max(2100).nullable().default(null),
    minutes: z.number().int().min(0).max(1500).nullable().default(null),
    director: z.string().trim().max(300).default(''),
    cast: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
    country: z.string().trim().max(120).default(''),
    watched: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de visionado no válida.')).max(300).default([]),
    favorite: z.boolean().default(false),
    notes: z.string().max(6000).default(''),
  }).optional(),
  appid: z.number().int().positive().optional(),
  achievements: z.object({
    steamId: z.string(), state: z.enum(['verified','unavailable']),
    unlocked: z.number().int().nonnegative(), total: z.number().int().nonnegative(),
    reason: z.string().max(160).optional(), source: z.enum(['stats','store','community']).optional(),
    checkedAt: z.string(), nextCheckAt: z.string(), hours: z.number(),
    // detail: version of the per-achievement log saved in steam_achievements; rarityAt: last global-rarity read.
    detail: z.number().int().optional(), rarityAt: z.string().optional(),
  }).nullable().optional(),
}).superRefine((entry, ctx) => {
  if (entry.kind === 'game' && !entry.platform)
    ctx.addIssue({ code: 'custom', path: ['platform'], message: 'Selecciona Steam o PlayStation.' });
});
export type Entry = z.infer<typeof entrySchema>;
export function isPerfect(entry: Entry) {
  const a=entry.achievements;
  return entry.kind==='game' && entry.platform==='Steam' && a?.state==='verified' && a.total>0 && a.unlocked===a.total;
}
export function effectiveStatus(entry: Entry) {return isPerfect(entry)?'Completado':entry.status;}
export function achievementLabel(entry: Entry) {
  const a=entry.achievements;
  if(!a)return 'Logros pendientes de sincronizar';
  if(a.state!=='verified')return (a.reason||'Logros no disponibles')+' · se reintentará';
  if(!a.total)return a.source==='store'?'Sin logros anunciados en Steam':'Sin logros · no cuenta como 100 %';
  return a.unlocked+' / '+a.total+' logros · '+Math.floor(a.unlocked/a.total*100)+' %';
}

