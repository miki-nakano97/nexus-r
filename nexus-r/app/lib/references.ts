import { env } from 'cloudflare:workers';
import { localFileKey } from './model';
import { HttpError } from './server';

const ANIME_TABLES = ['anime_library', 'anime_series', 'anime_settings', 'anime_characters', 'anime_shelf_items'];

/**
 * Every uploaded file a user's data still points to: any string in records (covers, PDFs,
 * characters, transformations…) and in the anime tables. Walking every value errs on the side
 * of keeping files.
 */
export async function referencedKeys(user: string) {
  const keys = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string') { const key = localFileKey(value); if (key) keys.add(key); }
    else if (value && typeof value === 'object') Object.values(value).forEach(add);
  };
  const rows = await env.DB!.prepare('SELECT data FROM records WHERE user=?').bind(user).all<{ data: string }>();
  for (const row of rows.results) add(JSON.parse(row.data));
  const tables = await env.DB!.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN (${ANIME_TABLES.map(() => '?').join(',')})`)
    .bind(...ANIME_TABLES).all<{ name: string }>();
  for (const { name } of tables.results) {
    if (!ANIME_TABLES.includes(name)) continue;
    const columns = name === 'anime_library' ? 'media,personal' : 'data';
    const refs = await env.DB!.prepare(`SELECT ${columns} FROM ${name} WHERE user=?`).bind(user).all<Record<string, string>>();
    for (const row of refs.results) for (const raw of Object.values(row)) add(JSON.parse(raw));
  }
  return keys;
}

export const userPrefix = (user: string) => encodeURIComponent(user) + '/';

export function ownKey(user: string, key: string) {
  if (!key.startsWith(userPrefix(user)) || key.includes('..')) throw new HttpError(404, 'Archivo no disponible.');
  return key;
}
