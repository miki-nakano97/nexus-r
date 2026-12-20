import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { chapterStatuses, countWords, saveSchema, SESSION_MINUTES, MAX_BODY, type ChapterMeta, type Chapter, type WritingEvent } from '../../lib/writing';

/**
 * La Forja: chapters written inside NEXUS-R (tables story_chapters and writing_log, migration 0005).
 *  GET ?story=ID          the story's chapters in order (no bodies)   · &full=1 with bodies
 *  GET ?id=ID             one chapter with its body
 *  GET ?view=summary      per-story totals and the writing history (last 400 days)
 *  GET ?view=export       everything, for the full backup in "Tus datos"
 *  POST {action:'create', story, title?, body?, status?} (with body: an import, never a writing session)
 *       {action:'save', id, revision, title, body, status}
 *       {action:'move', id, by:-1|1} · {action:'delete', id}
 * A save with a stale revision is a 409 that carries the stored chapter, so the writer can choose.
 */
const headers = { 'Cache-Control': 'no-store' };
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const meta = 'id,story,position,title,words,status,created,updated,revision';
// With `body` it is an import (a manuscript written elsewhere): the text is stored as is and is NOT a writing session,
// so it never inflates today's words, the streak or the missions.
const createSchema = z.object({
  action: z.literal('create'), story: id, title: z.string().trim().max(160).optional(),
  body: z.string().max(MAX_BODY, 'El capítulo supera los 400 000 caracteres. Divídelo en dos.').optional(),
  status: z.enum(chapterStatuses).optional(),
});
const moveSchema = z.object({ action: z.literal('move'), id: z.string().uuid(), by: z.union([z.literal(-1), z.literal(1)]) });
const deleteSchema = z.object({ action: z.literal('delete'), id: z.string().uuid() });
type LogRow = { id: string; story: string; chapter: string; story_title: string; title: string; started: string; at: string; delta: number; total: number };
const event = (r: LogRow): WritingEvent => ({ id: r.id, story: r.story, chapter: r.chapter, storyTitle: r.story_title, title: r.title, started: r.started, at: r.at, delta: r.delta, total: r.total });

async function storyTitle(user: string, story: string) {
  const rows = await env.DB!.prepare("SELECT json_extract(data,'$.title') AS title FROM records WHERE user=? AND id=? AND kind='story'").bind(user, story).all<{ title: string }>();
  if (!rows.results[0]) throw new HttpError(404, 'No se encuentra la historia.');
  return rows.results[0].title;
}
async function chapter(user: string, chapterId: string) {
  const rows = await env.DB!.prepare('SELECT ' + meta + ',body FROM story_chapters WHERE user=? AND id=?').bind(user, chapterId).all<Chapter>();
  if (!rows.results[0]) throw new HttpError(404, 'No se encuentra el capítulo.');
  return rows.results[0];
}

export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const params = new URL(req.url).searchParams;
    const view = params.get('view');
    if (view === 'summary' || view === 'export') {
      let rows: (ChapterMeta & { body?: string })[], log: LogRow[];
      try {
        rows = (await env.DB!.prepare('SELECT ' + meta + (view === 'export' ? ',body' : '') + ' FROM story_chapters WHERE user=? ORDER BY story,position').bind(user).all<ChapterMeta & { body?: string }>()).results;
        const since = view === 'export' ? '1970-01-01T00:00:00.000Z' : new Date(Date.now() - 400 * 86400000).toISOString();
        log = (await env.DB!.prepare('SELECT * FROM writing_log WHERE user=? AND at>=? ORDER BY at DESC LIMIT ?').bind(user, since, view === 'export' ? 100000 : 5000).all<LogRow>()).results;
      } catch (error) {
        if (/no such table/i.test(String(error))) return Response.json(view === 'export' ? { chapters: [], log: [] } : { stories: {}, log: [] }, { headers });
        throw error;
      }
      if (view === 'export') return Response.json({ chapters: rows, log: log.map(event) }, { headers });
      const stories: Record<string, { chapters: number; words: number; updated: string | null; last: { id: string; title: string } | null }> = {};
      for (const r of rows) {
        const s = stories[r.story] ||= { chapters: 0, words: 0, updated: null, last: null };
        s.chapters++; s.words += r.words;
        if (!s.updated || r.updated > s.updated) { s.updated = r.updated; s.last = { id: r.id, title: r.title }; }
      }
      return Response.json({ stories, log: log.map(event) }, { headers });
    }
    const chapterId = params.get('id');
    if (chapterId) {
      if (!z.string().uuid().safeParse(chapterId).success) throw new HttpError(400, 'Capítulo no válido.');
      return Response.json({ chapter: await chapter(user, chapterId) }, { headers });
    }
    const story = id.safeParse(params.get('story'));
    if (!story.success) throw new HttpError(400, 'Falta la historia.');
    const full = params.get('full') === '1';
    const rows = await env.DB!.prepare('SELECT ' + meta + (full ? ',body' : '') + ' FROM story_chapters WHERE user=? AND story=? ORDER BY position,created').bind(user, story.data).all<Chapter>();
    return Response.json({ chapters: rows.results }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const raw = await readJson(req, MAX_BODY * 4 + 4096) as { action?: unknown };
    const now = new Date().toISOString();

    if (raw?.action === 'create') {
      const input = createSchema.safeParse(raw);
      if (!input.success) throw new HttpError(400, input.error.issues[0]?.path[0] === 'body' ? input.error.issues[0].message : 'Datos del capítulo no válidos.');
      await storyTitle(user, input.data.story);
      const stats = await env.DB!.prepare('SELECT COUNT(*) AS n,MAX(position) AS last FROM story_chapters WHERE user=? AND story=?').bind(user, input.data.story).all<{ n: number; last: number | null }>();
      const { n, last } = stats.results[0];
      if (n >= 500) throw new HttpError(409, 'Una historia admite hasta 500 capítulos.');
      const body = input.data.body ?? '';
      const created: Chapter = { id: crypto.randomUUID(), story: input.data.story, position: (last ?? 0) + 1, title: input.data.title || 'Capítulo ' + (n + 1), body, words: countWords(body), status: input.data.status ?? 'Borrador', created: now, updated: now, revision: 1 };
      await env.DB!.prepare('INSERT INTO story_chapters (user,id,story,position,title,body,words,status,created,updated,revision) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .bind(user, created.id, created.story, created.position, created.title, body, created.words, created.status, now, now, 1).run();
      // The list in the Taller does not need the text back.
      return Response.json({ chapter: { ...created, body: undefined } }, { headers });
    }

    if (raw?.action === 'save') {
      const input = saveSchema.safeParse(raw);
      if (!input.success) throw new HttpError(400, input.error.issues[0].message);
      const { revision, title, body, status } = input.data;
      const old = await chapter(user, input.data.id);
      if (old.revision !== revision) return Response.json({ error: 'Este capítulo ha cambiado en otra pestaña o ventana.', chapter: old }, { status: 409, headers });
      const words = countWords(body);
      // Compare-and-swap on the revision: a concurrent save loses cleanly instead of overwriting.
      const saved = await env.DB!.prepare('UPDATE story_chapters SET title=?,body=?,words=?,status=?,updated=?,revision=revision+1 WHERE user=? AND id=? AND revision=? RETURNING ' + meta)
        .bind(title, body, words, status, now, user, old.id, revision).all<ChapterMeta>();
      if (!saved.results[0]) return Response.json({ error: 'Este capítulo ha cambiado en otra pestaña o ventana.', chapter: await chapter(user, old.id) }, { status: 409, headers });
      const delta = words - old.words;
      let session: WritingEvent | null = null;
      if (delta !== 0) {
        const story = await storyTitle(user, old.story).catch(() => 'Historia');
        const since = new Date(Date.now() - SESSION_MINUTES * 60000).toISOString();
        const open = await env.DB!.prepare('SELECT * FROM writing_log WHERE user=? AND chapter=? AND at>=? ORDER BY at DESC LIMIT 1').bind(user, old.id, since).all<LogRow>();
        if (open.results[0]) {
          const r = open.results[0];
          await env.DB!.prepare('UPDATE writing_log SET delta=delta+?,total=?,at=?,title=?,story_title=? WHERE user=? AND id=?').bind(delta, words, now, title, story, user, r.id).run();
          session = event({ ...r, delta: r.delta + delta, total: words, at: now, title, story_title: story });
        } else {
          const row: LogRow = { id: crypto.randomUUID(), story: old.story, chapter: old.id, story_title: story, title, started: now, at: now, delta, total: words };
          await env.DB!.prepare('INSERT INTO writing_log (user,id,story,chapter,story_title,title,started,at,delta,total) VALUES (?,?,?,?,?,?,?,?,?,?)')
            .bind(user, row.id, row.story, row.chapter, row.story_title, row.title, now, now, delta, words).run();
          session = event(row);
        }
      }
      return Response.json({ chapter: saved.results[0], session }, { headers });
    }

    if (raw?.action === 'move') {
      const input = moveSchema.safeParse(raw);
      if (!input.success) throw new HttpError(400, 'Movimiento no válido.');
      const current = await chapter(user, input.data.id);
      const list = (await env.DB!.prepare('SELECT id,position FROM story_chapters WHERE user=? AND story=? ORDER BY position,created').bind(user, current.story).all<{ id: string; position: number }>()).results;
      const i = list.findIndex(c => c.id === current.id), j = i + input.data.by;
      if (j < 0 || j >= list.length) return Response.json({ moved: false }, { headers });
      // Renumber the whole story so equal or fractional positions never get stuck.
      const order = list.map(c => c.id);
      [order[i], order[j]] = [order[j], order[i]];
      await env.DB!.batch(order.map((chapterId, k) => env.DB!.prepare('UPDATE story_chapters SET position=? WHERE user=? AND id=?').bind(k + 1, user, chapterId)));
      return Response.json({ moved: true, order }, { headers });
    }

    if (raw?.action === 'delete') {
      const input = deleteSchema.safeParse(raw);
      if (!input.success) throw new HttpError(400, 'Capítulo no válido.');
      await chapter(user, input.data.id);
      await env.DB!.prepare('DELETE FROM story_chapters WHERE user=? AND id=?').bind(user, input.data.id).run();
      return Response.json({ deleted: true }, { headers });
    }
    throw new HttpError(400, 'Acción no válida.');
  } catch (error) { return failure(error); }
}
