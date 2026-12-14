import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { authProvider, DELETE_PHRASE, isCloud, missingTable, photoKey, profileFor, profileSchema, USER_TABLES } from '../../lib/cloud';
import { userPrefix } from '../../lib/references';

/**
 * Tu cuenta: email, nombre y PSN. `cloud` dice si es NEXUS en internet (cuentas por persona),
 * `provider` con qué se entra (google o access) y `owner` si es la cuenta original del sitio.
 */
async function stored(user: string) {
  try {
    const row = await env.DB!.prepare('SELECT data FROM profiles WHERE user=?').bind(user).first<{ data: string }>();
    return row ? JSON.parse(row.data) : null;
  } catch (e) { if (missingTable(e)) return null; throw e; }
}
const isOwner = (user: string) => !!env.NEXUS_OWNER && env.NEXUS_OWNER === user;

async function account(user: string, saved: unknown) {
  const who = await getChatGPTUser();
  return {
    email: who?.email || '', cloud: isCloud(env.NEXUS_AUTH), provider: authProvider(env.NEXUS_AUTH), owner: isOwner(user),
    ...profileFor(user, who?.email || '', saved, who?.fullName ?? null),
  };
}

export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    return Response.json(await account(user, await stored(user)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const parsed = profileSchema.safeParse(await readJson(req, 2000));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || 'Revisa tu nombre y tu usuario de PSN.');
    try {
      await env.DB!.prepare('INSERT INTO profiles(user,data,updated) VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET data=excluded.data, updated=excluded.updated')
        .bind(user, JSON.stringify(parsed.data), new Date().toISOString()).run();
    } catch (e) { if (missingTable(e)) throw new HttpError(503, 'Reinicia NEXUS para preparar los perfiles.'); throw e; }
    return Response.json(await account(user, parsed.data));
  } catch (error) { return failure(error); }
}

/** Borra los archivos de un prefijo de R2. Devuelve false si quedan más (se sigue en otra petición). */
async function emptyPrefix(prefix: string, pages = 6) {
  for (let i = 0; i < pages; i++) {
    const page = await env.BUCKET!.list({ prefix, limit: 500 });
    if (page.objects.length) await env.BUCKET!.delete(page.objects.map(o => o.key));
    if (!page.truncated) return true;
  }
  return false;
}

/**
 * Borrar la cuenta entera: todas sus filas y todos sus archivos. Solo en NEXUS en internet: en un PC
 * el archivo es el del propio PC y se cuida con las copias de seguridad, no se borra desde la web.
 * La cuenta original no se puede borrar así. Hay que escribir la frase exacta.
 * Responde `{done:false}` si quedan archivos por borrar: la pantalla repite hasta `{done:true}`.
 */
export async function DELETE(req: Request) {
  try {
    const user = await authorize(req);
    if (!isCloud(env.NEXUS_AUTH)) throw new HttpError(409, 'En este PC tu archivo no se borra desde la web.');
    if (isOwner(user)) throw new HttpError(409, 'La cuenta original no se puede borrar desde la web.');
    const body = await readJson(req, 500) as { confirm?: unknown };
    if (body?.confirm !== DELETE_PHRASE) throw new HttpError(400, 'Escribe «' + DELETE_PHRASE + '» para confirmar.');
    // Primero los archivos: si algo falla a medias, la cuenta sigue existiendo y se puede repetir.
    const files = await emptyPrefix(userPrefix(user));
    const photos = files && await emptyPrefix(photoKey(user, ''));
    if (!files || !photos) return Response.json({ done: false }, { headers: { 'Cache-Control': 'no-store' } });
    for (const table of USER_TABLES) {
      try { await env.DB!.prepare('DELETE FROM ' + table + ' WHERE user=?').bind(user).run(); }
      catch (e) { if (!missingTable(e)) throw e; }
    }
    return Response.json({ done: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
