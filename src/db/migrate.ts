// Migraciones: archivos `migrations/NNNN_nombre.sql`, aplicados en orden y una sola vez.
// Cada una va en su transacción. Se guarda su huella: si alguien edita una migración ya
// aplicada, el bot se niega a arrancar en lugar de trabajar con un esquema desconocido.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './database.ts';

export const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'migrations');

const FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export type Migration = { version: number; name: string; sql: string; checksum: string };

export class MigrationError extends Error {
  override readonly name = 'MigrationError';
}

/** La huella ignora los finales de línea, para que git en Windows no la cambie. */
const checksumOf = (sql: string) => createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');

export function readMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
  const list: Migration[] = [];
  for (const file of readdirSync(dir).sort()) {
    const match = FILE.exec(file);
    if (!match) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    list.push({ version: Number(match[1]), name: match[2]!, sql, checksum: checksumOf(sql) });
  }
  list.forEach((m, i) => {
    if (m.version !== i + 1) throw new MigrationError(`Las migraciones deben ser consecutivas: falta la ${String(i + 1).padStart(4, '0')}.`);
  });
  return list;
}

/** Cuántas migraciones ya tiene aplicadas la base de datos y cuáles le faltan. Solo mira: no cambia nada. */
export function migrationStatus(db: Db, migrations: Migration[] = readMigrations()): { applied: number; pending: string[] } {
  const table = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
  const done = new Set(table ? db.prepare('SELECT version FROM schema_migrations').all().map((row) => Number(row.version)) : []);
  return { applied: done.size, pending: migrations.filter((m) => !done.has(m.version)).map((m) => `${String(m.version).padStart(4, '0')}_${m.name}`) };
}

export function migrate(db: Db, migrations: Migration[] = readMigrations()): { applied: string[] } {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL
  ) STRICT`);

  const done = new Map<number, { name: string; checksum: string }>();
  for (const row of db.prepare('SELECT version, name, checksum FROM schema_migrations').all()) {
    done.set(Number(row.version), { name: String(row.name), checksum: String(row.checksum) });
  }

  const newest = migrations.at(-1)?.version ?? 0;
  for (const version of done.keys()) {
    if (version > newest) throw new MigrationError(`La base de datos tiene la migración ${version}, que este código no conoce. ¿Es una versión antigua del bot?`);
  }

  const applied: string[] = [];
  for (const m of migrations) {
    const previous = done.get(m.version);
    if (previous) {
      if (previous.checksum !== m.checksum) throw new MigrationError(`La migración ${m.version} (${m.name}) ha cambiado después de aplicarse. Las migraciones son inmutables: crea una nueva.`);
      continue;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)').run(m.version, m.name, m.checksum, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw new MigrationError(`La migración ${m.version} (${m.name}) ha fallado y no se ha aplicado: ${error instanceof Error ? error.message : String(error)}`);
    }
    applied.push(`${String(m.version).padStart(4, '0')}_${m.name}`);
  }
  return { applied };
}
