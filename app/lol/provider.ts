import { env } from 'cloudflare:workers';
import { HttpError } from '../lib/server';
import { buildCatalog, CATALOG_FORMAT, type Catalog, type Sources } from './catalog';

/*
 * Catálogo de League of Legends. Data Dragon publica un juego de datos por parche, así que:
 * - la versión se consulta como mucho cada 6 h;
 * - el catálogo ya armado se guarda en R2 (`lol/v2/<versión>.json`, y `lol/v2/latest.json` como
 *   último bueno) y en memoria, siempre como valor resuelto (nunca una promesa compartida);
 * - Meraki es opcional: si no responde, las posiciones se estiman por la clase.
 * Sin red, se sirve el último catálogo guardado.
 */
const DD = 'https://ddragon.leagueoflegends.com';
const MERAKI = 'https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US';
const HEADERS = { 'User-Agent': 'NEXUS-R/1.0 (uso personal)', Accept: 'application/json' };
const PREFIX = 'lol/v' + CATALOG_FORMAT + '/';
let memory: { catalog: Catalog; checked: number } | null = null;

async function json<T>(url: string, optional = false): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json() as T;
  } catch {
    if (optional) return null;
    throw new HttpError(503, 'No se pudo leer el catálogo de League of Legends. Revisa la conexión y vuelve a intentarlo.');
  }
}

async function fromR2(key: string): Promise<Catalog | null> {
  try { const o = await env.BUCKET?.get(key); return o ? JSON.parse(await o.text()) as Catalog : null; } catch { return null; }
}
async function toR2(catalog: Catalog) {
  const body = JSON.stringify(catalog), meta = { httpMetadata: { contentType: 'application/json' } };
  try { await env.BUCKET?.put(PREFIX + catalog.version + '.json', body, meta); await env.BUCKET?.put(PREFIX + 'latest.json', body, meta); } catch { /* solo es caché */ }
}

export async function lolCatalog(force = false): Promise<Catalog> {
  const now = Date.now();
  if (!force && memory && now - memory.checked < 6 * 3600_000) return memory.catalog;
  const versions = await json<string[]>(DD + '/api/versions.json', true);
  const version = versions?.[0];
  if (!version) {
    const stored = memory?.catalog || await fromR2(PREFIX + 'latest.json');
    const last = stored?.format === CATALOG_FORMAT ? stored : null;
    if (last) { memory = { catalog: last, checked: now - 5 * 3600_000 }; return last; } // reintenta en una hora
    throw new HttpError(503, 'No se pudo leer el catálogo de League of Legends. Revisa la conexión y vuelve a intentarlo.');
  }
  if (!force && memory?.catalog.version === version) { memory = { catalog: memory.catalog, checked: now }; return memory.catalog; }
  const saved = force ? null : await fromR2(PREFIX + version + '.json');
  if (saved && saved.meraki && saved.format === CATALOG_FORMAT) { memory = { catalog: saved, checked: now }; return saved; }
  const base = `${DD}/cdn/${version}/data/es_ES`;
  const [champions, items, trees, spells, mChamps, mItems] = await Promise.all([
    json<{ data: Sources['champions'] }>(base + '/champion.json'),
    json<{ data: Sources['items'] }>(base + '/item.json'),
    json<Sources['trees']>(base + '/runesReforged.json'),
    json<{ data: Sources['spells'] }>(base + '/summoner.json'),
    json<NonNullable<NonNullable<Sources['meraki']>['champions']>>(MERAKI + '/champions.json', true),
    json<NonNullable<NonNullable<Sources['meraki']>['items']>>(MERAKI + '/items.json', true),
  ]);
  const catalog = buildCatalog({ version, champions: champions!.data, items: items!.data, trees: trees!, spells: spells!.data, meraki: { champions: mChamps, items: mItems } });
  await toR2(catalog);
  memory = { catalog, checked: now };
  return catalog;
}
