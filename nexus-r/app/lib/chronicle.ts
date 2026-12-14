import { isPerfect, type Entry } from './model';
import { localDay } from './activity';

/** One unlocked Steam achievement from the log. `at` is a timestamp in ms, or null when Steam gave no date. */
export type Unlock = { appid: number; game: string | null; at: number | null; percent: number | null; name: string; icon: string };
export type AchievementLog = { steamId: string | null; unlocks: Unlock[] };
export const emptyLog: AchievementLog = { steamId: null, unlocks: [] };

/** Reads the compact /api/achievements payload defensively: malformed rows are skipped, never thrown. */
export function parseLog(raw: unknown): AchievementLog {
  const data = raw && typeof raw === 'object' ? raw as { steamId?: unknown; games?: unknown; unlocks?: unknown } : {};
  const games = data.games && typeof data.games === 'object' ? data.games as Record<string, unknown> : {};
  const unlocks: Unlock[] = [];
  if (Array.isArray(data.unlocks)) for (const row of data.unlocks) {
    if (!Array.isArray(row) || !Number.isInteger(row[0]) || typeof row[3] !== 'string') continue;
    const appid = row[0] as number, t = Number(row[1]), p = row[2];
    const game = games[String(appid)];
    unlocks.push({ appid, game: typeof game === 'string' ? game : null, at: Number.isFinite(t) && t > 0 ? t * 1000 : null, percent: typeof p === 'number' && p >= 0 && p <= 100 ? p : null, name: row[3], icon: typeof row[4] === 'string' ? row[4] : '' });
  }
  return { steamId: typeof data.steamId === 'string' ? data.steamId : null, unlocks };
}

/** The log keeps only the file name for icons on Steam's standard CDN path. */
export function iconUrl(appid: number, icon: string) {
  if (!icon) return '';
  if (/^https:\/\//.test(icon)) return icon;
  return /^[A-Za-z0-9._-]+$/.test(icon) ? 'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/' + appid + '/' + icon : '';
}

export const dated = (unlocks: Unlock[]) => unlocks.filter((u): u is Unlock & { at: number } => u.at !== null);

// Rarity: share of all Steam players who have the achievement.
export const rarityTiers = [
  { id: 'common', name: 'Común', min: 50, label: '50 % o más' },
  { id: 'uncommon', name: 'Poco común', min: 20, label: '20–50 %' },
  { id: 'rare', name: 'Raro', min: 5, label: '5–20 %' },
  { id: 'epic', name: 'Épico', min: 1, label: '1–5 %' },
  { id: 'legendary', name: 'Legendario', min: 0, label: 'menos del 1 %' },
] as const;
export type RarityTier = typeof rarityTiers[number];
export function rarityTier(percent: number | null): RarityTier | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  return rarityTiers.find(t => percent >= t.min) || rarityTiers[rarityTiers.length - 1];
}
export function rarityBreakdown(unlocks: Unlock[]) {
  const counts = rarityTiers.map(t => ({ ...t, count: 0 }));
  let unknown = 0;
  for (const u of unlocks) { const t = rarityTier(u.percent); if (!t) unknown++; else counts.find(c => c.id === t.id)!.count++; }
  return { tiers: counts, unknown, known: unlocks.length - unknown };
}
export const formatPercent = (p: number) => (p < 0.1 ? '<0,1' : p.toLocaleString('es-ES', { maximumFractionDigits: p < 10 ? 1 : 0 })) + ' %';
export function rarest(unlocks: Unlock[], n = 12) {
  return unlocks.filter(u => u.percent !== null).sort((a, b) => a.percent! - b.percent! || (a.at ?? 0) - (b.at ?? 0)).slice(0, n);
}

/** Unlocks per local day, with the games of that day. */
export function dayCounts(unlocks: Unlock[]) {
  const days = new Map<string, { count: number; games: Map<string, number> }>();
  for (const u of dated(unlocks)) {
    const key = localDay(new Date(u.at));
    const day = days.get(key) || { count: 0, games: new Map() };
    day.count++; const g = u.game || 'steam-' + u.appid; day.games.set(g, (day.games.get(g) || 0) + 1);
    days.set(key, day);
  }
  return days;
}

/** Longest run of consecutive local days (YYYY-MM-DD strings, any order, duplicates allowed). */
export function longestRun(days: Iterable<string>) {
  const sorted = [...new Set(days)].sort();
  let best = { length: 0, start: '', end: '' }, run = 0, start = '', prev = 0;
  for (const day of sorted) {
    const t = new Date(day + 'T12:00:00').getTime();
    if (run && Math.round((t - prev) / 86400000) === 1) run++; else { run = 1; start = day; }
    if (run > best.length) best = { length: run, start, end: day };
    prev = t;
  }
  return best;
}

export function chronicleYears(unlocks: Unlock[]) {
  return [...new Set(dated(unlocks).map(u => new Date(u.at).getFullYear()))].sort((a, b) => b - a);
}

/** Achievements per year, from the first year with data to `until`, gaps included. */
export function yearlyCounts(unlocks: Unlock[], until = new Date().getFullYear()) {
  const counts = new Map<number, number>();
  for (const u of dated(unlocks)) { const y = new Date(u.at).getFullYear(); counts.set(y, (counts.get(y) || 0) + 1); }
  if (!counts.size) return [];
  const first = Math.min(...counts.keys()), last = Math.max(until, ...counts.keys());
  return Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, count: counts.get(first + i) || 0 }));
}

export type HeatCell = { day: string; count: number; level: 0 | 1 | 2 | 3 | 4; inYear: boolean; future: boolean };
const monthShort = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/**
 * A GitHub-style year grid: one column per Monday-to-Sunday week, rows Monday→Sunday.
 * Levels 1–4 follow the square root of each day against the year's best day, so one huge day does not flatten the rest.
 */
export function heatmap(year: number, days: Map<string, { count: number }>, now = new Date()) {
  const jan1 = new Date(year, 0, 1), dec31 = new Date(year, 11, 31);
  const start = new Date(jan1); start.setDate(start.getDate() - ((jan1.getDay() + 6) % 7));
  const max = Math.max(0, ...[...days].filter(([d]) => d.startsWith(year + '-')).map(([, v]) => v.count));
  const today = localDay(now);
  const weeks: HeatCell[][] = [];
  const months: { label: string; week: number }[] = [];
  for (const d = new Date(start); d <= dec31 || (d.getDay() + 6) % 7 !== 0; d.setDate(d.getDate() + 1)) {
    const weekday = (d.getDay() + 6) % 7;
    if (weekday === 0) weeks.push([]);
    const day = localDay(d), count = days.get(day)?.count || 0, inYear = d.getFullYear() === year;
    const level = (!count ? 0 : Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count / max) * 4)))) as HeatCell['level'];
    weeks[weeks.length - 1].push({ day, count: inYear ? count : 0, level: inYear ? level : 0, inYear, future: day > today });
    if (inYear && d.getDate() === 1) months.push({ label: monthShort[d.getMonth()], week: weeks.length - 1 });
  }
  return { weeks, months, max };
}

/** One year in numbers. */
export function yearSummary(year: number, unlocks: Unlock[]) {
  const inYear = dated(unlocks).filter(u => new Date(u.at).getFullYear() === year);
  const days = dayCounts(inYear);
  let best: { day: string; count: number; game: string | null } | null = null;
  for (const [day, v] of days) if (!best || v.count > best.count) best = { day, count: v.count, game: [...v.games].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null };
  const months = Array.from({ length: 12 }, () => 0);
  for (const u of inYear) months[new Date(u.at).getMonth()]++;
  return { year, total: inYear.length, activeDays: days.size, best, streak: longestRun(days.keys()), months, games: new Set(inYear.map(u => u.appid)).size };
}

/** When you hunt: unlocks per local hour (0–23) and per weekday (Monday first). */
export function rhythm(unlocks: Unlock[]) {
  const hours = Array.from({ length: 24 }, () => 0), weekdays = Array.from({ length: 7 }, () => 0);
  for (const u of dated(unlocks)) { const d = new Date(u.at); hours[d.getHours()]++; weekdays[(d.getDay() + 6) % 7]++; }
  const total = hours.reduce((a, b) => a + b, 0);
  const peak = total ? hours.indexOf(Math.max(...hours)) : -1;
  const night = hours.slice(0, 6).reduce((a, b) => a + b, 0) + hours[22] + hours[23];
  const profile = !total ? null
    : night / total >= 0.3 ? { id: 'owl', name: 'Búho nocturno', line: 'Tus mejores logros llegan cuando el resto duerme.' }
    : peak < 12 ? { id: 'lark', name: 'Madrugador', line: 'Cazas por la mañana, con la cabeza fresca.' }
    : peak < 18 ? { id: 'afternoon', name: 'Cazador de sobremesa', line: 'La tarde es tu terreno de caza.' }
    : { id: 'evening', name: 'Cazador del ocaso', line: 'Cuando cae la tarde, empieza la cacería.' };
  return { hours, weekdays, peak, total, profile };
}

export type PerfectRun = { entry: Entry; n: number; completed: number; started: number; days: number; count: number; milestone: boolean };
const milestones = new Set([1, 10, 25, 50, 75, 100, 150, 200, 300, 500]);
/** Every 100 % game, in the order you finished it: the date of its last achievement. */
export function perfectTimeline(entries: Entry[], unlocks: Unlock[]) {
  const byApp = new Map<number, number[]>();
  for (const u of dated(unlocks)) { const list = byApp.get(u.appid) || []; list.push(u.at); byApp.set(u.appid, list); }
  const perfect = entries.filter(e => isPerfect(e) && e.appid);
  const runs = perfect.flatMap(entry => {
    const times = byApp.get(entry.appid!);
    if (!times?.length) return [];
    const completed = Math.max(...times), started = Math.min(...times);
    return [{ entry, completed, started, days: (completed - started) / 86400000, count: entry.achievements!.total }];
  }).sort((a, b) => a.completed - b.completed || a.entry.title.localeCompare(b.entry.title, 'es'))
    .map((r, i): PerfectRun => ({ ...r, n: i + 1, milestone: milestones.has(i + 1) }));
  return { runs, undated: perfect.length - runs.length };
}

/** "Tal día como hoy": achievements unlocked on this calendar day in earlier years, rarest first. */
export function onThisDay(unlocks: Unlock[], now = new Date()) {
  const m = now.getMonth(), d = now.getDate(), y = now.getFullYear();
  const years = new Map<number, Unlock[]>();
  for (const u of dated(unlocks)) {
    const t = new Date(u.at);
    if (t.getMonth() !== m || t.getDate() !== d || t.getFullYear() >= y) continue;
    const list = years.get(t.getFullYear()) || []; list.push(u); years.set(t.getFullYear(), list);
  }
  return [...years].sort((a, b) => b[0] - a[0]).map(([year, items]) => ({
    year, ago: y - year,
    items: items.sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101) || a.at! - b.at!),
  }));
}

/** Personal records across the whole log. */
export function chronicleRecords(unlocks: Unlock[], runs: PerfectRun[]) {
  const all = dated(unlocks);
  const days = dayCounts(all);
  let bestDay: { day: string; count: number; game: string | null } | null = null;
  for (const [day, v] of days) if (!bestDay || v.count > bestDay.count) bestDay = { day, count: v.count, game: [...v.games].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null };
  const first = all.reduce<Unlock | null>((m, u) => !m || u.at < m.at! ? u : m, null);
  const latest = all.reduce<Unlock | null>((m, u) => !m || u.at > m.at! ? u : m, null);
  const serious = runs.filter(r => r.count >= 10);
  const fastest = serious.reduce<PerfectRun | null>((m, r) => !m || r.days < m.days ? r : m, null);
  const longest = runs.reduce<PerfectRun | null>((m, r) => !m || r.days > m.days ? r : m, null);
  const rare = rarest(unlocks, 1)[0] || null;
  return { first, latest, bestDay, streak: longestRun(days.keys()), activeDays: days.size, fastest, longest, rarest: rare, years: new Set(all.map(u => new Date(u.at).getFullYear())).size };
}

/** Cumulative unlocks of one game over time: the path to 100 %. */
export function routeTo(times: number[]) {
  return [...times].sort((a, b) => a - b).map((at, i) => ({ at, count: i + 1 }));
}

export const longDate = (t: number | string) => new Date(typeof t === 'string' ? t + 'T12:00:00' : t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (t: number | string) => new Date(typeof t === 'string' ? t + 'T12:00:00' : t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
export function spanLabel(days: number) {
  if (days < 1) return 'en un solo día';
  const d = Math.round(days);
  if (d < 60) return 'en ' + d + (d === 1 ? ' día' : ' días');
  const months = Math.round(days / 30.44);
  if (months < 24) return 'en ' + months + ' meses';
  return 'en ' + (Math.round(days / 365.25 * 10) / 10).toLocaleString('es-ES') + ' años';
}
export const yearsAgo = (n: number) => n === 1 ? 'Hace 1 año' : 'Hace ' + n + ' años';
