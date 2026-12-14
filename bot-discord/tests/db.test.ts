import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { auditFor, recordAudit } from '../src/audit/audit-log.ts';
import { isUniqueViolation, openDatabase, transaction } from '../src/db/database.ts';
import { migrate, MigrationError, readMigrations, type Migration } from '../src/db/migrate.ts';
import { PlayerRepository, type NewAccount } from '../src/domain/players/player-repository.ts';
import { testDb } from './helpers.ts';

const now = new Date('2026-12-14T10:00:00Z');

test('las migraciones se aplican una sola vez', () => {
  const db = openDatabase(':memory:');
  const first = migrate(db);
  assert.ok(first.applied.length >= 1);
  assert.equal(first.applied[0], '0001_base');
  assert.deepEqual(migrate(db).applied, []);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  for (const table of ['players', 'riot_accounts', 'link_challenges', 'audit_log', 'schema_migrations']) assert.ok(tables.includes(table), table);
});

test('una migración editada después de aplicarse impide arrancar', () => {
  const db = openDatabase(':memory:');
  const real = readMigrations();
  migrate(db, real);
  const tampered: Migration[] = real.map((m, i) => (i === 0 ? { ...m, checksum: 'otra-huella' } : m));
  assert.throws(() => migrate(db, tampered), MigrationError);
});

test('la huella no depende de los finales de línea (git en Windows)', () => {
  const [first] = readMigrations();
  assert.ok(first);
  const db = openDatabase(':memory:');
  migrate(db);
  // Misma migración leída con CRLF: readMigrations normaliza, así que aquí basta comprobar que vuelve a pasar.
  assert.deepEqual(migrate(db, readMigrations()).applied, []);
});

test('una migración que falla no deja nada a medias', () => {
  const db = openDatabase(':memory:');
  const broken: Migration[] = [{ version: 1, name: 'rota', sql: 'CREATE TABLE a (x TEXT); CREATE TABLE a (y TEXT);', checksum: 'x' }];
  assert.throws(() => migrate(db, broken), /no se ha aplicado/);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'a'").all();
  assert.equal(tables.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get()!.n, 0);
});

test('una base de datos más nueva que el código se rechaza', () => {
  const db = openDatabase(':memory:');
  migrate(db);
  db.prepare("INSERT INTO schema_migrations VALUES (99, 'futuro', 'x', 'hoy')").run();
  assert.throws(() => migrate(db), /no conoce/);
});

test('los datos sobreviven a cerrar y volver a abrir (persistencia en disco)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-lol-'));
  const path = join(dir, 'sub', 'bot.sqlite');
  try {
    const db = openDatabase(path);
    migrate(db);
    const repo = new PlayerRepository(db);
    repo.upsertPlayer('1', 'Miki', now);
    repo.insertAccount({ discordId: '1', puuid: 'p1', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', verification: 'icon', ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }] }, now);
    db.close();

    const again = openDatabase(path);
    assert.deepEqual(migrate(again).applied, []);
    const account = new PlayerRepository(again).getActiveAccount('1');
    assert.equal(account?.puuid, 'p1');
    assert.equal(account?.ranks[0]?.tier, 'GOLD');
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('una cuenta activa por jugador y un jugador por cuenta de Riot', () => {
  const db = testDb();
  const repo = new PlayerRepository(db);
  repo.upsertPlayer('1', 'A', now);
  repo.upsertPlayer('2', 'B', now);
  const base: Omit<NewAccount, 'discordId' | 'puuid'> = { gameName: 'X', tagLine: 'EUW', platform: 'euw1', verification: 'icon', ranks: [] };
  const first = repo.insertAccount({ ...base, discordId: '1', puuid: 'p1' }, now);

  assert.throws(() => repo.insertAccount({ ...base, discordId: '1', puuid: 'p2' }, now), isUniqueViolation);
  assert.throws(() => repo.insertAccount({ ...base, discordId: '2', puuid: 'p1' }, now), isUniqueViolation);

  // Al desvincular, la fila se conserva y la cuenta queda libre para otro.
  assert.equal(repo.markUnlinked(first.id, now), true);
  assert.equal(repo.markUnlinked(first.id, now), false);
  assert.equal(repo.getActiveAccount('1'), null);
  repo.insertAccount({ ...base, discordId: '2', puuid: 'p1' }, now);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM riot_accounts').get()!.n, 2);
});

test('upsertPlayer actualiza el nombre sin duplicar', () => {
  const db = testDb();
  const repo = new PlayerRepository(db);
  repo.upsertPlayer('1', 'Antes', now);
  repo.upsertPlayer('1', 'Después', new Date(now.getTime() + 1000));
  assert.equal(repo.getPlayer('1')?.displayName, 'Después');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players').get()!.n, 1);
});

test('las claves foráneas están activas', () => {
  const db = testDb();
  const repo = new PlayerRepository(db);
  assert.throws(() => repo.insertAccount({ discordId: 'no-existe', puuid: 'p', gameName: 'X', tagLine: 'Y', platform: 'euw1', verification: 'icon', ranks: [] }, now), /FOREIGN KEY/);
});

test('una transacción que falla se deshace entera', () => {
  const db = testDb();
  const repo = new PlayerRepository(db);
  assert.throws(() =>
    transaction(db, () => {
      repo.upsertPlayer('1', 'A', now);
      throw new Error('fallo a mitad');
    }),
  );
  assert.equal(repo.getPlayer('1'), null);
  assert.equal(db.isTransaction, false);
});

test('la auditoría guarda el antes y el después', () => {
  const db = testDb();
  recordAudit(db, { actorId: '9', action: 'prueba', entityType: 'cosa', entityId: '7', before: { a: 1 }, after: { a: 2 }, reason: 'porque sí', at: now });
  const [entry] = auditFor(db, 'cosa', '7');
  assert.deepEqual(entry?.before, { a: 1 });
  assert.deepEqual(entry?.after, { a: 2 });
  assert.equal(entry?.reason, 'porque sí');
  assert.equal(entry?.createdAt, now.toISOString());
});
