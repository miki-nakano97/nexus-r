import { z } from 'zod';
import { localDay, startOfWeek } from './activity';

/**
 * Bunker Diario (el programa de hábitos de Windows) expone sus datos en una API local de solo
 * lectura (BUNKER_URL, solo loopback). Desde el 30/11/2026 NEXUS la lee a través de su propio
 * servidor (BUNKER_PROXY, build/mobile-access.ts), para que también llegue al móvil emparejado.
 * No hay tablas ni rutas nuevas, y si el búnker no responde se usa la última copia de localStorage.
 */
export const BUNKER_URL = 'http://127.0.0.1:47913';
export const BUNKER_PROXY = '/__nexus/bunker';
export const BUNKER_CACHE = 'nexus-bunker';

const serie = z.array(z.tuple([z.string(), z.number()]));
const code = z.enum(['C', 'W', 'S', 'F']);
export const bunkerSchema = z.object({
  app: z.literal('BunkerDiario'),
  version: z.string(),
  generado: z.string(),
  saludo: z.string().nullable().optional(),
  hoy: z.object({
    fecha: z.string(), activo: z.boolean(),
    estado: z.enum(['pendiente', 'completado', 'comodin', 'saltado', 'fallado', 'libre']),
    hora: z.string(), hechas: z.number(), total: z.number(),
    tareas: z.array(z.object({ nombre: z.string(), tipo: z.string(), hecha: z.boolean() })),
  }),
  racha: z.number(), mejorRacha: z.number(), inicio: z.string(),
  dias: z.record(z.string(), code),
  comodines: z.object({ porSemana: z.number(), restantes: z.number() }),
  ejercicios: z.array(z.object({ nombre: z.string(), unidad: z.string(), enRutina: z.boolean(), serie })),
  peso: z.array(z.object({ fecha: z.string(), kg: z.number(), foto: z.string().nullable() })),
  medidas: z.array(z.object({ nombre: z.string(), serie })),
  frase: z.object({ texto: z.string(), autor: z.string() }),
});
export type BunkerData = z.infer<typeof bunkerSchema>;
export type DayCode = z.infer<typeof code>;

export function parseBunker(raw: unknown): BunkerData | null {
  const r = bunkerSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** Foto de progreso: del búnker de este PC (proxy) o, en NEXUS en internet, de la copia que envió. */
export const photoUrl = (name: string, cloud = false) => cloud ? '/api/bunker?foto=' + encodeURIComponent(name) : BUNKER_PROXY + '/v1/foto/' + encodeURIComponent(name);

const DAY = 86400000;
const fromDay = (s: string) => new Date(s + 'T00:00:00');
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Totals by day code. */
export function dayCounts(d: BunkerData) {
  const c = { C: 0, W: 0, S: 0, F: 0 };
  for (const v of Object.values(d.dias)) c[v]++;
  return c;
}

/** Days completed inside [from, to). */
function completedBetween(d: BunkerData, from: Date, to: Date) {
  let n = 0;
  for (const [day, v] of Object.entries(d.dias)) {
    if (v !== 'C') continue;
    const t = fromDay(day).getTime();
    if (t >= from.getTime() && t < to.getTime()) n++;
  }
  return n;
}

/** XP sources added to the NEXUS level. */
export function bunkerXp(d: BunkerData | null) {
  if (!d) return { days: 0, weighins: 0, sessions: 0 };
  return {
    days: dayCounts(d).C,
    weighins: d.peso.length,
    // A day with any exercise logged counts once, whatever the number of exercises.
    sessions: new Set(d.ejercicios.flatMap(e => e.serie.map(([day]) => day))).size,
  };
}

/** Disciplina badges: they only exist once Bunker Diario has spoken to NEXUS. */
export function bunkerBadgeValues(d: BunkerData) {
  return {
    iron: d.mejorRacha,
    survivor: dayCounts(d).C,
    transformation: d.peso.filter(p => p.foto).length,
  };
}

// Same deterministic pick as the weekly missions: the target never changes during the week.
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export type BunkerMission = { id: string; key: string; target: number; progress: number; done: boolean };

/** "Completa el búnker N días": the fourth mission of the week, apart from the other three. */
export function bunkerMission(now: Date, d: BunkerData): BunkerMission {
  const start = startOfWeek(now), key = localDay(start);
  const target = [4, 5, 6][hash('nexus:bunker:' + key) % 3];
  const progress = completedBetween(d, start, addDays(start, 7));
  return { id: key + ':bunker', key, target, progress, done: progress >= target };
}

/** Bunker missions completed since the first day in its history (at most two years). */
export function bunkerMissionsCompleted(now: Date, d: BunkerData | null) {
  if (!d) return 0;
  const days = Object.keys(d.dias).sort();
  if (!days.length) return 0;
  const first = new Date(Math.max(fromDay(days[0]).getTime(), now.getTime() - 104 * 7 * DAY));
  let n = 0;
  for (let week = startOfWeek(first); week.getTime() <= now.getTime(); week = addDays(week, 7))
    if (bunkerMission(week, d).done) n++;
  return n;
}

export type HeatCell = { day: string; code: DayCode | null; future: boolean };

/** The last `weeks` weeks, Monday first, as columns of seven days. */
export function heatmap(d: BunkerData, now: Date, weeks = 26): HeatCell[][] {
  const start = addDays(startOfWeek(now), -7 * (weeks - 1));
  const today = localDay(now);
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, i) => {
    const day = localDay(addDays(start, w * 7 + i));
    return { day, code: d.dias[day] ?? null, future: day > today };
  }));
}

/** Change between the first and last value of a series (null with fewer than two points). */
export function change(points: [string, number][]) {
  return points.length < 2 ? null : Math.round((points[points.length - 1][1] - points[0][1]) * 100) / 100;
}

/** Days ago for a yyyy-mm-dd string: "hoy", "ayer", "hace 5 días". */
export function daysAgo(day: string, now: Date) {
  const n = Math.round((fromDay(localDay(now)).getTime() - fromDay(day).getTime()) / DAY);
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días';
}

export const stateLabel: Record<BunkerData['hoy']['estado'], string> = {
  pendiente: 'Pendiente', completado: 'Completado', comodin: 'Comodín', saltado: 'Saltado', fallado: 'Fallado', libre: 'Día libre',
};

/** The cached copy, if any, so the level does not drop while Bunker Diario is closed. */
export function readCache(storage: Pick<Storage, 'getItem'> | null): BunkerData | null {
  try { const raw = storage?.getItem(BUNKER_CACHE); return raw ? parseBunker(JSON.parse(raw)) : null; } catch { return null; }
}
