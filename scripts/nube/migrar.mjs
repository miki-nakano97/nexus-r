// Lógica pura de la subida de datos a NEXUS en internet (la usan subir-datos.mjs y tests/cloud.mjs).
// El archivo local es del usuario `local_seedy`; en internet, cada cuenta es `cf_<hash del email>`
// (build/cloud-auth.ts, cloudUserId). Cambia el usuario de cada fila y las claves de R2 que lo llevan
// dentro (`local_seedy/<uuid>` y, en las URL, `local_seedy%2F<uuid>`).
import { createHash } from 'node:crypto';

export const FROM = 'local_seedy';

/** Tablas por usuario y su clave primaria. steam_connections no se sube: va cifrada con la clave de este PC. */
export const TABLES = {
  records: ['user', 'id'],
  anime_library: ['user', 'id'], anime_settings: ['user'], anime_shelves: ['user', 'id'],
  anime_shelf_items: ['user', 'shelf', 'position'], anime_characters: ['user', 'id'], anime_activity: ['user', 'id'],
  anime_migrations: ['user'], anime_series: ['user', 'id'],
  game_activity: ['user', 'id'], steam_achievements: ['user', 'steam_id', 'appid', 'apiname'],
  story_chapters: ['user', 'id'], writing_log: ['user', 'id'],
};

export function cloudUserId(email) {
  return 'cf_' + createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32);
}

export function rewrite(value, from, to) {
  if (typeof value !== 'string') return value;
  return value.split(from + '/').join(to + '/').split(from + '%2F').join(to + '%2F');
}

/** Claves de R2 subidas por el usuario que aparecen en las filas. */
export function keysIn(rows, from = FROM) {
  const keys = new Set();
  const re = new RegExp(from.replace(/[^A-Za-z0-9_]/g, '') + '(?:/|%2F)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'gi');
  for (const row of rows) for (const v of Object.values(row)) if (typeof v === 'string') for (const m of v.matchAll(re)) keys.add(from + '/' + m[1].toLowerCase());
  return [...keys];
}

export const sqlValue = v => v === null || v === undefined ? 'NULL'
  : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : 'NULL')
  : typeof v === 'boolean' ? (v ? '1' : '0')
  : "'" + String(v).replace(/'/g, "''") + "'";

/**
 * INSERT OR REPLACE por fila. D1 limita cada sentencia a 100 KB: los textos largos (capítulos de La
 * Forja de hasta 400 000 caracteres) se insertan vacíos y se completan con UPDATE … || trozo.
 */
export function statements(table, rows, from, to, max = 60_000) {
  const pk = TABLES[table];
  if (!pk) throw new Error('Tabla desconocida: ' + table);
  const out = [];
  for (const raw of rows) {
    const row = {};
    for (const [k, v] of Object.entries(raw)) row[k] = k === 'user' ? to : rewrite(v, from, to);
    const cols = Object.keys(row);
    const long = cols.filter(c => typeof row[c] === 'string' && row[c].length > max);
    const values = cols.map(c => long.includes(c) ? "''" : sqlValue(row[c]));
    out.push(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${values.join(',')});`);
    const where = pk.map(c => `${c}=${sqlValue(row[c])}`).join(' AND ');
    for (const c of long)
      for (let i = 0; i < row[c].length; i += max)
        out.push(`UPDATE ${table} SET ${c}=${c}||${sqlValue(row[c].slice(i, i + max))} WHERE ${where};`);
  }
  return out;
}

/** Junta sentencias en archivos de hasta `size` caracteres. */
export function chunks(lines, size = 4_000_000) {
  const files = [];
  let cur = [], len = 0;
  for (const l of lines) {
    if (len + l.length > size && cur.length) { files.push(cur.join('\n')); cur = []; len = 0; }
    cur.push(l); len += l.length + 1;
  }
  if (cur.length) files.push(cur.join('\n'));
  return files;
}

export function sniff(bytes) {
  const b = Buffer.from(bytes);
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0x89 && b.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return 'application/octet-stream';
}
