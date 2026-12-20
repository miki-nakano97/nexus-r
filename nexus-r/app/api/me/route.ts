import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { missingTable, profileFor, profileSchema } from '../../lib/cloud';

/** Tu cuenta: email, nombre y PSN. `cloud` dice si es NEXUS en internet (cuentas por persona). */
async function stored(user: string) {
  try {
    const row = await env.DB!.prepare('SELECT data FROM profiles WHERE user=?').bind(user).first<{ data: string }>();
    return row ? JSON.parse(row.data) : null;
  } catch (e) { if (missingTable(e)) return null; throw e; }
}

export async function GET(req: Request) {
  try {
    const user = await authorize(req);
    const email = (await getChatGPTUser())?.email || '';
    return Response.json({ email, cloud: env.NEXUS_AUTH === 'access', ...profileFor(user, email, await stored(user)) },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  try {
    const user = await authorize(req);
    const parsed = profileSchema.safeParse(await readJson(req, 2000));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || 'Revisa tu nombre y tu usuario de PSN.');
    try {
      await env.DB!.prepare("INSERT INTO profiles(user,data,updated) VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET data=json_patch(profiles.data,excluded.data), updated=excluded.updated")
        .bind(user, JSON.stringify(parsed.data), new Date().toISOString()).run();
    } catch (e) { if (missingTable(e)) throw new HttpError(503, 'Reinicia NEXUS para preparar los perfiles.'); throw e; }
    const email = (await getChatGPTUser())?.email || '';
    return Response.json({ email, cloud: env.NEXUS_AUTH === 'access', ...profileFor(user, email, parsed.data) });
  } catch (error) { return failure(error); }
}
