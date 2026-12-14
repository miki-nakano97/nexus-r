// Copias de seguridad: con archivos reales en una carpeta temporal.

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { buildApp } from '../src/app.ts';
import { ConfigError, loadConfig } from '../src/config/env.ts';
import { backupIfStale, backupName, createBackup, listBackups, pruneBackups } from '../src/db/backup.ts';
import { openDatabase } from '../src/db/database.ts';
import { migrate, migrationStatus, readMigrations } from '../src/db/migrate.ts';
import { createLogger } from '../src/logger.ts';

const open: { close(): void }[] = [];
/** Apunta una base de datos para cerrarla al acabar la prueba, antes de borrar su carpeta. */
const track = <T extends { close(): void }>(db: T): T => (open.push(db), db);

/** Carpeta temporal. Al acabar la prueba se cierran las bases de datos apuntadas y se borra (Windows no deja borrar un archivo abierto). */
function tempDir(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'bot-lol-'));
  t.after(() => {
    for (const db of open.splice(0)) {
      try {
        db.close();
      } catch {
        // ya estaba cerrada
      }
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return dir;
}

const at = (iso: string) => new Date(iso);
const count = (path: string, table: string) => {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
  } finally {
    db.close();
  }
};

test('la copia es una base de datos completa, con lo último escrito aunque siga en el WAL', (t) => {
  const dir = tempDir(t);
  const db = track(openDatabase(join(dir, 'bot.sqlite')));
  migrate(db);
  db.prepare("INSERT INTO players (discord_id, display_name, created_at, updated_at) VALUES ('1', 'Miki', 'x', 'x')").run();

  const copy = createBackup(db, join(dir, 'copias'), at('2026-12-14T10:00:00Z'));
  assert.equal(copy, join(dir, 'copias', 'copia-20261214-100000.sqlite'));
  assert.equal(count(copy, 'players'), 1);
  assert.equal(count(copy, 'schema_migrations'), readMigrations().length);
  assert.deepEqual(readdirSync(join(dir, 'copias')), ['copia-20261214-100000.sqlite'], 'sin restos a medias');

  // Lo que se escribe después no cambia la copia ya hecha.
  db.prepare("INSERT INTO players (discord_id, display_name, created_at, updated_at) VALUES ('2', 'Otro', 'x', 'x')").run();
  assert.equal(count(copy, 'players'), 1);
  assert.equal(createBackup(db, join(dir, 'copias'), at('2026-12-14T10:00:00Z')), copy, 'dos copias en el mismo segundo: vale la primera');
  assert.equal(count(copy, 'players'), 1);
});

test('si la copia falla no queda ningún archivo a medias', (t) => {
  const dir = tempDir(t);
  const db = openDatabase(join(dir, 'bot.sqlite'));
  migrate(db);
  db.close();
  assert.throws(() => createBackup(db, join(dir, 'copias'), at('2026-12-14T10:00:00Z')));
  assert.deepEqual(readdirSync(join(dir, 'copias')), []);
});

test('se conservan las últimas copias y no se toca ningún otro archivo', (t) => {
  const dir = tempDir(t);
  for (let day = 1; day <= 6; day++) writeFileSync(join(dir, backupName(at(`2026-12-0${day}T08:00:00Z`))), 'x');
  writeFileSync(join(dir, 'bot.sqlite'), 'no es una copia');
  writeFileSync(join(dir, 'copia-mia.sqlite'), 'tampoco');

  assert.equal(listBackups(dir).length, 6);
  assert.equal(listBackups(dir).at(-1)!.at.toISOString(), '2026-12-06T08:00:00.000Z');
  assert.deepEqual(pruneBackups(dir, 4), ['copia-20261201-080000.sqlite', 'copia-20261202-080000.sqlite']);
  assert.deepEqual(readdirSync(dir).sort(), ['bot.sqlite', 'copia-20261203-080000.sqlite', 'copia-20261204-080000.sqlite', 'copia-20261205-080000.sqlite', 'copia-20261206-080000.sqlite', 'copia-mia.sqlite']);
  assert.equal(pruneBackups(dir, 0).length, 3, 'nunca se queda sin ninguna');
  assert.deepEqual(listBackups(join(dir, 'no-existe')), []);
});

test('copia diaria: solo cuando la última ya es vieja', (t) => {
  const dir = tempDir(t);
  const db = track(openDatabase(join(dir, 'bot.sqlite')));
  migrate(db);
  const copies = join(dir, 'copias');
  const options = { maxAgeHours: 24, keep: 2 };

  assert.ok(backupIfStale(db, copies, { ...options, now: at('2026-12-14T10:00:00Z') }), 'la primera vez siempre');
  assert.equal(backupIfStale(db, copies, { ...options, now: at('2026-12-14T22:00:00Z') }), null, 'a las 12 horas todavía no');
  assert.ok(backupIfStale(db, copies, { ...options, now: at('2026-12-15T10:00:00Z') }));
  assert.ok(backupIfStale(db, copies, { ...options, now: at('2026-12-16T10:00:01Z') }));
  assert.deepEqual(listBackups(copies).map((b) => b.file), ['copia-20261215-100000.sqlite', 'copia-20261216-100001.sqlite'], 'se quedan las 2 últimas');
});

test('al arrancar con migraciones pendientes se copia antes la base de datos; una nueva no se copia', (t) => {
  const dir = tempDir(t);
  const path = join(dir, 'bot.sqlite');
  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678', DATABASE_PATH: path });
  const lines: string[] = [];
  const logger = createLogger('info', (line) => lines.push(line));

  // Base de datos de una versión anterior del bot: solo las dos primeras migraciones.
  const old = openDatabase(path);
  migrate(old, readMigrations().slice(0, 2));
  old.prepare("INSERT INTO players (discord_id, display_name, created_at, updated_at) VALUES ('1', 'Miki', 'x', 'x')").run();
  assert.deepEqual(migrationStatus(old), { applied: 2, pending: readMigrations().slice(2).map((m) => `${String(m.version).padStart(4, '0')}_${m.name}`) });
  old.close();

  const app = buildApp(config, logger, { riot: null });
  track(app.db);
  assert.equal(app.backupDir, join(dir, 'copias'), 'por defecto, junto a la base de datos');
  assert.equal(app.migrationsApplied[0], '0003_results');
  const [copy] = listBackups(app.backupDir!);
  assert.ok(copy, 'hay una copia');
  assert.equal(count(copy.path, 'schema_migrations'), 2, 'la copia es de antes de migrar');
  assert.equal(count(copy.path, 'players'), 1);
  assert.equal(count(path, 'schema_migrations'), readMigrations().length);
  assert.ok(lines.some((line) => line.includes('Copia de seguridad antes de migrar')));
  assert.deepEqual(migrationStatus(app.db).pending, []);

  // Segundo arranque: nada pendiente, ninguna copia más.
  app.db.close();
  const again = buildApp(config, logger, { riot: null });
  track(again.db);
  assert.deepEqual(again.migrationsApplied, []);
  assert.equal(listBackups(again.backupDir!).length, 1);
  again.db.close();

  // Instalación nueva: no hay nada que copiar.
  const fresh = join(dir, 'nueva', 'bot.sqlite');
  const first = buildApp(loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678', DATABASE_PATH: fresh, BACKUP_DIR: join(dir, 'otra-carpeta') }), logger, { riot: null });
  track(first.db);
  assert.equal(first.backupDir, join(dir, 'otra-carpeta'));
  assert.equal(existsSync(join(dir, 'otra-carpeta')), false);
  first.db.close();
});

test('configuración de las copias', () => {
  const base = { DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678' };
  assert.deepEqual(loadConfig(base).backup, { dir: null, keep: 14 });
  assert.deepEqual(loadConfig({ ...base, BACKUP_DIR: 'D:/copias', BACKUP_KEEP: '30' }).backup, { dir: 'D:/copias', keep: 30 });
  assert.throws(() => loadConfig({ ...base, BACKUP_KEEP: '0' }), ConfigError);
  assert.throws(() => loadConfig({ ...base, BACKUP_KEEP: 'muchas' }), /BACKUP_KEEP/);
});
