import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { authorize, failure, HttpError, readJson } from '../../../lib/server';
import { ownKey, referencedKeys, userPrefix } from '../../../lib/references';

// Uploads younger than this may belong to a form that is still being filled in.
const GRACE_MS = 24 * 60 * 60 * 1000;

async function listOwn(user: string) {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET!.list({ prefix: userPrefix(user), cursor });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && objects.length < 20000);
  return objects;
}

/** Uploaded files that no record or anime entry points to any more. Nothing is deleted here. */
export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const [objects, used] = await Promise.all([listOwn(user), referencedKeys(user)]);
    const unused = objects.filter(o => !used.has(o.key));
    const old = unused.filter(o => Date.now() - o.uploaded.getTime() >= GRACE_MS).sort((a, b) => b.size - a.size);
    // Listings may omit metadata; the type tells the page whether to show a thumbnail.
    const types = await Promise.all(old.map(async o => o.httpMetadata?.contentType || (await env.BUCKET!.head(o.key))?.httpMetadata?.contentType || ''));
    return Response.json({
      orphans: old.map((o, i) => ({ key: o.key, url: '/api/files?key=' + encodeURIComponent(o.key), size: o.size, uploaded: o.uploaded.toISOString(), type: types[i] })),
      recent: unused.length - old.length,
      inUse: objects.length - unused.length,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

const cleanup = z.object({ keys: z.array(z.string().min(1).max(500)).min(1).max(500) });

/** Deletes the given files only if they are still unused, owned and past the grace period. */
export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const parsed = cleanup.safeParse(await readJson(req, 200_000));
    if (!parsed.success) throw new HttpError(400, 'Selecciona los archivos que quieres eliminar.');
    const used = await referencedKeys(user);
    let deleted = 0, kept = 0;
    for (const raw of new Set(parsed.data.keys)) {
      const key = ownKey(user, raw);
      const object = await env.BUCKET!.head(key);
      if (!object || used.has(key) || Date.now() - object.uploaded.getTime() < GRACE_MS) { kept++; continue; }
      await env.BUCKET!.delete(key);
      deleted++;
    }
    return Response.json({ deleted, kept }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
