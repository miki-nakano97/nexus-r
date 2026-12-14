import { HttpError } from '../lib/server';
import { normalizeSearch, normalizeDetail, detailIds, safePoster, posterMap, type WdSearch, type WdEntities, type WdEntity, type WikiPages, type CatalogMovie, type MovieDetail } from './catalog';

/*
 * Wikimedia limita las consultas anónimas por IP, así que el catálogo va despacio y con caché:
 * una consulta cada 1,1 s como mucho (la espera nunca pasa de 5 s), respeta Retry-After y
 * guarda las respuestas ya resueltas (nunca promesas pendientes entre peticiones del Worker).
 */
const HEADERS = { 'User-Agent': 'NEXUS-R/1.0 (portfolio personal, uso local)', Accept: 'application/json' };
const cache = new Map<string, { expires: number; value: unknown }>();
let nextAllowed = 0;
// What a search already brought (the film itself and its poster), so adding it needs only two more requests.
const seenEntities = new Map<string, { expires: number; value: WdEntity }>();
const seenPosters = new Map<string, string>();

async function wiki<T>(url: string, ttl = 6 * 3600_000, optional = false): Promise<T | null> {
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.value as T;
  const now = Date.now(), slot = Math.max(now, nextAllowed);
  if (slot - now > 5000) throw new HttpError(429, 'El catálogo de películas necesita una pausa. Espera unos segundos y vuelve a intentarlo.');
  nextAllowed = slot + 1100;
  if (slot > now) {
    await new Promise(resolve => setTimeout(resolve, slot - now));
    const ready = cache.get(url);
    if (ready && ready.expires > Date.now()) return ready.value as T;
  }
  let r: Response;
  try { r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) }); }
  catch { if (optional) return null; throw new HttpError(503, 'Wikidata no responde. Tus películas guardadas siguen disponibles.'); }
  if (r.status === 429) {
    nextAllowed = Date.now() + Math.min(120, Math.max(5, Number(r.headers.get('Retry-After')) || 30)) * 1000;
    if (optional) return null;
    throw new HttpError(429, 'Wikidata ha limitado las consultas. Vuelve a intentarlo en un momento.');
  }
  if (!r.ok) { if (optional) return null; throw new HttpError(503, 'No se pudo consultar el catálogo de películas.'); }
  const value = await r.json() as T;
  if (cache.size >= 150) cache.delete(cache.keys().next().value!);
  cache.set(url, { value, expires: Date.now() + ttl });
  return value;
}

const wd = (p: Record<string, string>) => 'https://www.wikidata.org/w/api.php?' + new URLSearchParams({ format: 'json', ...p });
const pagesUrl = (titles: string[], size: number) => 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
  format: 'json', action: 'query', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: String(size), pilicense: 'any', redirects: '1', titles: titles.join('|'),
});

function clean<T extends CatalogMovie>(m: T): T { return { ...m, poster: safePoster(m.poster) }; }

export async function searchMovies(q: string): Promise<CatalogMovie[]> {
  const query = q.trim().slice(0, 120);
  if (query.length < 2) return [];
  const search = await wiki<WdSearch>(wd({ action: 'wbsearchentities', search: query, language: 'es', uselang: 'es', type: 'item', limit: '15' }));
  const ids = (search?.search || []).map(s => s.id).filter(id => /^Q\d+$/.test(id));
  if (!ids.length) return [];
  const entities = await wiki<WdEntities>(wd({ action: 'wbgetentities', ids: ids.join('|'), props: 'claims|labels|sitelinks|descriptions', languages: 'es|en', sitefilter: 'enwiki|eswiki' }), 24 * 3600_000);
  const films = normalizeSearch(search!, entities || {}, null);
  const titles = films.map(f => f.enwiki).filter(Boolean).slice(0, 20);
  // Posters are a bonus: a failure or a pause leaves the results without pictures.
  const pages = titles.length ? await wiki<WikiPages>(pagesUrl(titles, 342), 24 * 3600_000, true) : null;
  for (const [title, src] of posterMap(pages)) { if (seenPosters.size >= 400) seenPosters.delete(seenPosters.keys().next().value!); seenPosters.set(title, src); }
  for (const f of films) { const e = entities?.entities?.[f.qid]; if (e) { if (seenEntities.size >= 200) seenEntities.delete(seenEntities.keys().next().value!); seenEntities.set(f.qid, { value: e, expires: Date.now() + 24 * 3600_000 }); } }
  return normalizeSearch(search!, entities || {}, pages).map(clean);
}

export async function movieDetail(qid: string): Promise<MovieDetail> {
  if (!/^Q\d{1,12}$/.test(qid)) throw new HttpError(400, 'Identificador de película no válido.');
  const seen = seenEntities.get(qid);
  const e = seen && seen.expires > Date.now() ? seen.value
    : (await wiki<WdEntities>(wd({ action: 'wbgetentities', ids: qid, props: 'claims|labels|sitelinks|descriptions', languages: 'es|en', sitefilter: 'enwiki|eswiki' }), 24 * 3600_000))?.entities?.[qid];
  if (!e || e.missing !== undefined) throw new HttpError(404, 'No se encontró esa película en Wikidata.');
  const need = detailIds(e);
  // Director, cast and genres are the point of the card: without them, ask to retry instead of saving half a film.
  const labels = need.length ? await wiki<WdEntities>(wd({ action: 'wbgetentities', ids: need.join('|'), props: 'labels', languages: 'es|en' }), 7 * 24 * 3600_000) : null;
  const es = e.sitelinks?.eswiki?.title, en = e.sitelinks?.enwiki?.title;
  const summaryUrl = (host: string, title: string) => 'https://' + host + '/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_'));
  type Summary = { extract?: string; content_urls?: { desktop?: { page?: string } } };
  const summary = (es ? await wiki<Summary>(summaryUrl('es.wikipedia.org', es), 7 * 24 * 3600_000, true) : null)
    || (en ? await wiki<Summary>(summaryUrl('en.wikipedia.org', en), 7 * 24 * 3600_000, true) : null);
  const known = en ? seenPosters.get(en) : undefined;
  const pages: WikiPages | null = known ? { query: { pages: { k: { title: en!, thumbnail: { source: known } } } } }
    : en ? await wiki<WikiPages>(pagesUrl([en], 342), 7 * 24 * 3600_000, true) : null;
  return clean(normalizeDetail(e, labels || {}, summary, pages));
}
