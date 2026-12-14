import { authorize, failure } from '../../../lib/server';
import { lolCatalog } from '../../../lol/provider';

/** GET: campeones, objetos, runas y hechizos del parche actual (en español). `?fresh=1` lo rehace. */
export async function GET(req: Request) {
  try {
    await authorize(req);
    const catalog = await lolCatalog(new URL(req.url).searchParams.get('fresh') === '1');
    return Response.json(catalog, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) { return failure(e); }
}
