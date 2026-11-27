import { z } from 'zod';
import { localDay, startOfWeek } from './activity';

/** La Forja: chapters written inside NEXUS-R. Pure helpers shared by the server, the Taller and the main page. */
export const chapterStatuses = ['Borrador', 'En revisión', 'Terminado'] as const;
export type ChapterStatus = typeof chapterStatuses[number];
export const MAX_BODY = 400000;
export const SESSION_MINUTES = 30;
export const DEFAULT_GOAL = 500;

export type ChapterMeta = { id: string; story: string; position: number; title: string; words: number; status: ChapterStatus; created: string; updated: string; revision: number };
export type Chapter = ChapterMeta & { body: string };
/** One writing session: net words added to a chapter within 30 minutes of saves. */
export type WritingEvent = { id: string; story: string; chapter: string; storyTitle: string; title: string; started: string; at: string; delta: number; total: number };
export type StoryWriting = { chapters: number; words: number; updated: string | null; last: { id: string; title: string } | null };
export type WritingSummary = { stories: Record<string, StoryWriting>; log: WritingEvent[] };
export const emptyWriting: WritingSummary = { stories: {}, log: [] };

export const saveSchema = z.object({
  action: z.literal('save'), id: z.string().uuid(), revision: z.number().int().positive(),
  title: z.string().trim().min(1, 'Escribe el título del capítulo.').max(160, 'El título admite hasta 160 caracteres.'),
  body: z.string().max(MAX_BODY, 'El capítulo supera los 400 000 caracteres. Divídelo en dos.'),
  status: z.enum(chapterStatuses),
});

/** Words as a writer counts them: letters or digits, with inner apostrophes and hyphens ("l'amour", "medio-elfo"). */
export function countWords(text: string) {
  return (text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length;
}
export const readingMinutes = (words: number) => words ? Math.max(1, Math.round(words / 230)) : 0;
export const formatWords = (n: number) => n.toLocaleString('es-ES') + (n === 1 ? ' palabra' : ' palabras');

// A small, safe Markdown: "# " headings, "> " quotes, a line with *** or --- is a scene break, **bold** and *italic*.
export type Inline = { t: 'text' | 'b' | 'i'; v: string };
export type Block = { type: 'h1' | 'h2' | 'p' | 'quote' | 'break'; text: string };
export function blocks(body: string): Block[] {
  const out: Block[] = [];
  for (const para of body.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = para.split('\n');
    let buffer: string[] = [], quoting = false;
    const flush = () => { if (buffer.length) { const text = buffer.join('\n').trim(); if (text) out.push({ type: 'p', text }); buffer = []; } };
    for (const raw of lines) {
      const line = raw.trimEnd();
      const q = line.match(/^>\s?(.*)$/);
      if (!q) quoting = false;
      if (/^\s*(\*\s*){3,}$|^\s*(-\s*){3,}$/.test(line)) { flush(); out.push({ type: 'break', text: '' }); continue; }
      const h = line.match(/^(#{1,2})\s+(.+)$/);
      if (h) { flush(); out.push({ type: h[1].length === 1 ? 'h1' : 'h2', text: h[2].trim() }); continue; }
      if (q) { flush(); const last = out.at(-1); if (quoting && last?.type === 'quote') last.text += '\n' + q[1]; else out.push({ type: 'quote', text: q[1] }); quoting = true; continue; }
      buffer.push(line);
    }
    flush();
  }
  return out;
}
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) });
    out.push(m[1] !== undefined ? { t: 'b', v: m[1] } : { t: 'i', v: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) });
  return out;
}

/** The whole manuscript as Markdown, chapters in order. */
export function manuscript(story: { title: string; genre?: string; synopsis?: string }, chapters: Pick<Chapter, 'title' | 'body' | 'position'>[]) {
  const parts = ['# ' + story.title, ...(story.genre ? ['*' + story.genre + '*'] : []), ...(story.synopsis ? [story.synopsis.trim()] : [])];
  for (const c of [...chapters].sort((a, b) => a.position - b.position)) parts.push('## ' + c.title, c.body.trim());
  return parts.join('\n\n') + '\n';
}
export const fileName = (title: string) => (title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'historia').slice(0, 60);

/** Words written per local day (only sessions that added words count towards goals and streaks). */
export function writingDays(log: WritingEvent[]) {
  const days = new Map<string, number>();
  for (const e of log) if (e.delta > 0) { const d = localDay(e.at); days.set(d, (days.get(d) || 0) + e.delta); }
  return days;
}
/** Today, this week, the streak (counting back from today, or from yesterday if today is still blank), best day, totals. */
export function writingStats(log: WritingEvent[], now = new Date()) {
  const days = writingDays(log);
  const today = localDay(now);
  const week = startOfWeek(now).getTime();
  const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
  let streak = 0;
  const cursor = new Date(now);
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
  while (days.has(localDay(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
  let best: { day: string; words: number } | null = null;
  for (const [day, words] of days) if (!best || words > best.words) best = { day, words };
  return {
    today: days.get(today) || 0,
    week: log.filter(e => e.delta > 0 && Date.parse(e.at) >= week).reduce((n, e) => n + e.delta, 0),
    streak, best, activeDays: days.size,
    written: [...days.values()].reduce((a, b) => a + b, 0),
    yesterday: days.get(localDay(yesterday)) || 0,
  };
}
/** Words per day for the last `n` days (oldest first), for a small chart. */
export function lastDays(log: WritingEvent[], n = 30, now = new Date()) {
  const days = writingDays(log);
  return Array.from({ length: n }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - (n - 1 - i)); const day = localDay(d); return { day, words: days.get(day) || 0 }; });
}
export const totalWords = (s: WritingSummary | null) => Object.values(s?.stories || {}).reduce((n, x) => n + x.words, 0);
export const totalChapters = (s: WritingSummary | null) => Object.values(s?.stories || {}).reduce((n, x) => n + x.chapters, 0);
