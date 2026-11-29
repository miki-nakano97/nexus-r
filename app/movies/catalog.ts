/**
 * Películas reales desde Wikidata (títulos, año, duración, director, reparto y géneros en español)
 * con el póster de la Wikipedia en inglés y la sinopsis de la Wikipedia en español.
 * Aquí solo hay lógica pura: convierte las respuestas de las APIs en datos de NEXUS.
 */

export type CatalogMovie = {
  qid: string; title: string; original: string; year: number | null; minutes: number | null;
  description: string; poster: string; enwiki: string; eswiki: string;
};
export type MovieDetail = CatalogMovie & {
  director: string; genres: string[]; cast: string[]; country: string; synopsis: string; wikipedia: string;
};

/** The Wikidata value shapes NEXUS reads: item ids, times and quantities. */
type WdValue = { id?: string; time?: string; amount?: string; unit?: string };
type Snak = { datavalue?: { value?: WdValue } };
type Claim = { mainsnak: Snak; rank?: string };
export type WdEntity = {
  id: string; missing?: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Claim[]>;
  sitelinks?: Record<string, { title: string }>;
};
export type WdSearch = { search?: { id: string; label?: string; description?: string }[] };
export type WdEntities = { entities?: Record<string, WdEntity> };
export type WikiPages = {
  query?: {
    normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[];
    pages?: Record<string, { title: string; thumbnail?: { source: string } }>;
  };
};

/** Instance-of classes that are films (film, animated, documentary, short, TV film, anime film, feature…). */
export const FILM_CLASSES = new Set(['Q11424', 'Q202866', 'Q93204', 'Q24862', 'Q506240', 'Q229390', 'Q17123180', 'Q20650540', 'Q24869', 'Q1259759', 'Q622548', 'Q645928', 'Q2484376', 'Q18011172', 'Q117467246']);
const FILM_WORDS = /\b(película|film|largometraje|cortometraje|filme)\b/i;
const MINUTE = 'Q7727', SECOND = 'Q11574', HOUR = 'Q25235';

const ids = (e: WdEntity, p: string) => (e.claims?.[p] || []).filter(c => c.rank !== 'deprecated').map(c => c.mainsnak.datavalue?.value?.id).filter((x): x is string => !!x);

export function isFilm(e: WdEntity, description = '') {
  return ids(e, 'P31').some(id => FILM_CLASSES.has(id)) || (FILM_WORDS.test(description) && !!e.claims?.P57);
}

/** Earliest publication year (P577). */
export function yearOf(e: WdEntity) {
  const years = (e.claims?.P577 || []).map(c => String(c.mainsnak.datavalue?.value?.time || '')).map(t => Number(t.slice(1, 5))).filter(y => y >= 1870 && y <= 2100);
  return years.length ? Math.min(...years) : null;
}

/** Duration (P2047) in whole minutes, whatever unit Wikidata uses. */
export function minutesOf(e: WdEntity) {
  for (const c of e.claims?.P2047 || []) {
    const v = c.mainsnak.datavalue?.value;
    const amount = Number(v?.amount);
    if (!(amount > 0)) continue;
    const unit = String(v?.unit || '').split('/').pop();
    const m = unit === SECOND ? amount / 60 : unit === HOUR ? amount * 60 : unit === MINUTE || unit === '1' ? amount : null;
    if (m !== null && m <= 1500) return Math.round(m);
  }
  return null;
}

const label = (e: WdEntity | undefined) => e?.labels?.es?.value || e?.labels?.en?.value || '';

/** "El padrino (película)" -> "El padrino". */
export function cleanWikiTitle(t: string) { return t.replace(/\s*\((película|film|filme|\d{4} film)\)$/i, '').trim(); }

/** Map every requested title to the page that holds its picture (normalization and redirects). */
export function posterMap(pages: WikiPages | null) {
  const q = pages?.query, out = new Map<string, string>();
  if (!q?.pages) return out;
  const byTitle = new Map(Object.values(q.pages).filter(p => p.thumbnail?.source).map(p => [p.title, p.thumbnail!.source]));
  const forward = new Map<string, string>([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to]));
  const resolve = (t: string) => { let cur = t; for (let i = 0; i < 4 && forward.has(cur); i++) cur = forward.get(cur)!; return cur; };
  for (const t of new Set([...byTitle.keys(), ...forward.keys()])) { const src = byTitle.get(resolve(t)); if (src) out.set(t, src); }
  return out;
}

/** Search results: films only, in Wikidata's relevance order. */
export function normalizeSearch(search: WdSearch, entities: WdEntities, pages: WikiPages | null): CatalogMovie[] {
  const posters = posterMap(pages);
  const out: CatalogMovie[] = [];
  for (const s of search.search || []) {
    const e = entities.entities?.[s.id];
    if (!e || e.missing !== undefined || !isFilm(e, s.description || '')) continue;
    const enwiki = e.sitelinks?.enwiki?.title || '', eswiki = e.sitelinks?.eswiki?.title || '';
    out.push({
      qid: e.id,
      title: e.labels?.es?.value || (eswiki ? cleanWikiTitle(eswiki) : '') || s.label || e.labels?.en?.value || e.id,
      original: e.labels?.en?.value || (enwiki ? cleanWikiTitle(enwiki) : ''),
      year: yearOf(e), minutes: minutesOf(e),
      description: s.description || e.descriptions?.es?.value || '',
      poster: (enwiki && posters.get(enwiki)) || '', enwiki, eswiki,
    });
  }
  return out;
}

/** People and genre ids a detail needs labels for (at most 50, the API limit). */
export function detailIds(e: WdEntity) {
  return [...new Set([...ids(e, 'P57').slice(0, 4), ...ids(e, 'P136').slice(0, 6), ...ids(e, 'P161').slice(0, 8), ...ids(e, 'P495').slice(0, 2)])].slice(0, 50);
}

export function normalizeDetail(e: WdEntity, labels: WdEntities, summary: { extract?: string; content_urls?: { desktop?: { page?: string } } } | null, pages: WikiPages | null, searchDescription = ''): MovieDetail {
  const names = (p: string, max: number) => ids(e, p).map(id => label(labels.entities?.[id])).filter(Boolean).slice(0, max);
  const base = normalizeSearch({ search: [{ id: e.id, description: searchDescription || e.descriptions?.es?.value || '' }] }, { entities: { [e.id]: { ...e, claims: { ...e.claims, P31: e.claims?.P31?.length ? e.claims.P31 : [{ mainsnak: { datavalue: { value: { id: 'Q11424' } } } }] } } } }, pages)[0];
  const genres = names('P136', 6).map(g => g.replace(/^cine (de |del )?/i, '').trim()).filter(Boolean);
  return {
    ...base,
    director: names('P57', 4).join(', '),
    genres: [...new Set(genres.map(g => g.charAt(0).toUpperCase() + g.slice(1)))],
    cast: names('P161', 8),
    country: names('P495', 2).join(', '),
    synopsis: (summary?.extract || '').trim(),
    wikipedia: summary?.content_urls?.desktop?.page || '',
  };
}

/** Only HTTPS pictures from Wikimedia are kept as covers. */
export function safePoster(url: string) {
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'upload.wikimedia.org' ? url : ''; } catch { return ''; }
}
