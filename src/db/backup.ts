// Copias de seguridad de la base de datos.
//
// Cada copia es un archivo SQLite completo hecho con `VACUUM INTO`: sirve con el bot en marcha
// e incluye lo que todavía esté en el WAL. Se escribe con otro nombre, se comprueba y solo
// entonces se renombra, así que un fallo nunca deja una copia a medias con nombre de buena.
// Restaurar es parar el bot y poner la copia en el lugar de `bot.sqlite` (ver docs/DESPLIEGUE.md).

import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from './database.ts';

const NAME = /^copia-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.sqlite$/;
const two = (n: number) => String(n).padStart(2, '0');

/** Nombre con la fecha en UTC: ordenar por nombre es ordenar por fecha. */
export const backupName = (at: Date) =>
  `copia-${at.getUTCFullYear()}${two(at.getUTCMonth() + 1)}${two(at.getUTCDate())}-${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}.sqlite`;

export type Backup = { file: string; path: string; at: Date };

/** Copias que hay en la carpeta, de la más antigua a la más reciente. Ignora cualquier otro archivo. */
export function listBackups(dir: string): Backup[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .flatMap((file) => {
      const m = NAME.exec(file);
      return m ? [{ file, path: join(dir, file), at: new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]))) }] : [];
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

/** Hace una copia y devuelve su ruta. Lanza si la copia no pasa la comprobación de integridad. */
export function createBackup(db: Db, dir: string, now: Date = new Date()): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, backupName(now));
  if (existsSync(path)) return path; // dos copias en el mismo segundo: vale la que ya está
  const partial = `${path}.parcial`;
  rmSync(partial, { force: true });
  try {
    db.prepare('VACUUM INTO ?').run(partial);
    const copy = new DatabaseSync(partial, { readOnly: true });
    try {
      const check = copy.prepare('PRAGMA quick_check').get();
      if (!check || Object.values(check)[0] !== 'ok') throw new Error('la copia no pasa la comprobación de integridad');
    } finally {
      copy.close();
    }
    renameSync(partial, path);
    return path;
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

/** Conserva las `keep` copias más recientes y borra el resto. Solo toca archivos con nombre de copia. */
export function pruneBackups(dir: string, keep: number): string[] {
  const all = listBackups(dir);
  const old = all.slice(0, Math.max(0, all.length - Math.max(1, keep)));
  for (const backup of old) rmSync(backup.path, { force: true });
  return old.map((b) => b.file);
}

/** Hace una copia si la última tiene más de `maxAgeHours`. Devuelve su ruta, o null si no tocaba. */
export function backupIfStale(db: Db, dir: string, options: { maxAgeHours: number; keep: number; now?: Date }): string | null {
  const now = options.now ?? new Date();
  const last = listBackups(dir).at(-1);
  if (last && now.getTime() - last.at.getTime() < options.maxAgeHours * 3_600_000) return null;
  const path = createBackup(db, dir, now);
  pruneBackups(dir, options.keep);
  return path;
}
