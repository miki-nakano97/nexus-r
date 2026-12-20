/** Client-safe helpers for the gaming history (rows of the game_activity table). */
export type GameEvent = {
  id: string; game: string; title: string; kind: 'playtime' | 'achievements' | 'perfect';
  at: string; since: string | null; delta: number; total: number; source: 'steam' | 'manual';
};
export type StoryEdit = { id: string; title: string; updated: string };
export type ActivityData = { games: GameEvent[]; stories: StoryEdit[] };

const DAY = 86400000;

/** Local calendar day, YYYY-MM-DD. */
export function localDay(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** Monday 00:00 (local time) of the week that contains `d`. */
export function startOfWeek(d: Date) {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

export type RecentGame = { game: string; title: string; hours: number; last: string };

export function playtimeSummary(events: GameEvent[], now = new Date()) {
  const play = events.filter(e => e.kind === 'playtime');
  const within = (days: number) => play.filter(e => now.getTime() - Date.parse(e.at) < days * DAY);
  const hours = (list: GameEvent[]) => list.reduce((n, e) => n + e.delta, 0);
  const week = within(7), month = within(30);

  const recentMap = new Map<string, RecentGame>();
  for (const e of within(14)) {
    const r = recentMap.get(e.game);
    if (r) { r.hours += e.delta; if (e.at > r.last) { r.last = e.at; r.title = e.title; } }
    else recentMap.set(e.game, { game: e.game, title: e.title, hours: e.delta, last: e.at });
  }
  const recent = [...recentMap.values()].sort((a, b) => b.last.localeCompare(a.last) || a.title.localeCompare(b.title, 'es'));

  // Twelve weeks, oldest first, ending with the current week.
  const current = startOfWeek(now);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(current); start.setDate(start.getDate() - (11 - i) * 7);
    const end = new Date(start); end.setDate(end.getDate() + 7);
    return { start: localDay(start), hours: hours(play.filter(e => { const t = Date.parse(e.at); return t >= start.getTime() && t < end.getTime(); })) };
  });

  // Consecutive days with playtime, counting back from today (or yesterday if today has none yet).
  const days = new Set(play.map(e => localDay(e.at)));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(localDay(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }

  const achievements = events.filter(e => e.kind !== 'playtime' && now.getTime() - Date.parse(e.at) < 30 * DAY)
    .sort((a, b) => b.at.localeCompare(a.at));
  const first = events.reduce<string | null>((min, e) => !min || e.at < min ? e.at : min, null);

  return {
    weekHours: hours(week), weekGames: new Set(week.map(e => e.game)).size, monthHours: hours(month),
    streak, recent, weeks, achievements,
    newAchievements: achievements.filter(e => e.kind === 'achievements').reduce((n, e) => n + e.delta, 0),
    first,
  };
}

export function gameHistory(events: GameEvent[], game: string, limit = 12) {
  return events.filter(e => e.game === game).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** "1 logro", "88 logros". */
export function achievementCount(n: number) { return n.toLocaleString('es-ES') + (n === 1 ? ' logro' : ' logros'); }

export function describeEvent(e: GameEvent) {
  if (e.kind === 'perfect') return '100 % conseguido · ' + achievementCount(e.delta);
  if (e.kind === 'achievements') return '+' + achievementCount(e.delta) + ' · ' + e.total + ' en total';
  return '+' + formatDuration(e.delta) + (e.source === 'manual' ? ' (registro manual)' : '');
}

/** 1.5 -> "1 h 30 min"; 0.25 -> "15 min". */
export function formatDuration(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return minutes + ' min';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h.toLocaleString('es-ES') + ' h' + (m ? ' ' + m + ' min' : '');
}

/** "hoy", "ayer", "hace 3 días" or a date. */
export function relativeDay(iso: string, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const d = new Date(iso), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((today - day) / DAY);
  if (diff <= 0) return 'hoy';
  if (diff === 1) return 'ayer';
  if (diff < 7) return 'hace ' + diff + ' días';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** One row per game and local day. A perfect event marks a milestone, not extra unlocks. */
export function achievementDays(events: GameEvent[]) {
  const rows = new Map<string, { event: GameEvent; gained: number; perfect: boolean }>();
  for (const event of events) {
    if (event.kind === 'playtime') continue;
    const key = localDay(event.at) + '/' + event.game;
    const row = rows.get(key) ?? { event, gained: 0, perfect: false };
    if (event.at > row.event.at) row.event = event;
    if (event.kind === 'perfect') row.perfect = true;
    else row.gained += event.delta;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.event.at.localeCompare(a.event.at));
}
