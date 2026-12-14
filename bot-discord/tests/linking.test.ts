import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditFor } from '../src/audit/audit-log.ts';
import { LinkingService, STARTER_ICONS } from '../src/domain/players/linking-service.ts';
import { RiotApiError } from '../src/riot/client.ts';
import { fakeRiot, testDb, type FakeRiotAccount } from './helpers.ts';

const MIKI: FakeRiotAccount = { puuid: 'puuid-miki', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', iconId: 5, ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }] };
const OTRO: FakeRiotAccount = { puuid: 'puuid-otro', gameName: 'Otro', tagLine: 'NA1', platform: 'na1', iconId: 0 };

function setup(accounts: FakeRiotAccount[] = [{ ...MIKI }, { ...OTRO }]) {
  const db = testDb();
  const riot = fakeRiot(accounts);
  const time = { now: new Date('2026-12-14T10:00:00Z') };
  const service = new LinkingService({ db, riot: riot.gateway, defaultPlatform: 'euw1', now: () => time.now, random: () => 0 });
  const advance = (minutes: number) => (time.now = new Date(time.now.getTime() + minutes * 60_000));
  const account = (puuid: string) => riot.accounts.find((a) => a.puuid === puuid)!;
  return { db, riot, service, advance, account };
}

const start = (s: LinkingService, discordId = '1', riotId = 'Miki#EUW') => s.startLink({ discordId, displayName: 'Jugador ' + discordId, riotId });

test('vinculación completa: reto, cambio de icono, confirmación y auditoría', async () => {
  const { db, service, account } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  assert.equal(started.challenge.platform, 'euw1', 'la región se detecta sola');
  assert.notEqual(started.challenge.requiredIconId, 5, 'el icono pedido nunca es el que ya lleva');
  assert.ok(STARTER_ICONS.includes(started.challenge.requiredIconId));
  assert.equal(service.getAccount('1'), null, 'empezar no vincula nada');

  account('puuid-miki').iconId = started.challenge.requiredIconId;
  const confirmed = await service.confirmLink('1');
  assert.ok(confirmed.ok);
  assert.equal(confirmed.account.gameName, 'Miki');
  assert.equal(confirmed.account.ranks[0]?.tier, 'GOLD');
  assert.equal(service.getAccount('1')?.puuid, 'puuid-miki');

  const [entry] = auditFor(db, 'riot_account', String(confirmed.account.id));
  assert.equal(entry?.action, 'riot_account.link');
  assert.equal(entry?.actorId, '1');
});

test('sin cambiar el icono no se vincula, y se puede reintentar', async () => {
  const { service, account } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  const wrong = await service.confirmLink('1');
  assert.ok(!wrong.ok && wrong.error === 'icon_mismatch');
  assert.equal(wrong.currentIconId, 5);
  assert.equal(service.getAccount('1'), null);

  account('puuid-miki').iconId = started.challenge.requiredIconId;
  assert.ok((await service.confirmLink('1')).ok);
});

/** Servicio con esperas instantáneas; `onSleep` simula lo que ocurre mientras el bot espera. */
function waitingSetup(onSleep: (count: number, s: ReturnType<typeof setup>) => void = () => {}) {
  const base = setup();
  const slept: number[] = [];
  const service = new LinkingService({
    db: base.db,
    riot: base.riot.gateway,
    defaultPlatform: 'euw1',
    random: () => 0,
    sleep: async (ms) => {
      slept.push(ms);
      onSleep(slept.length, base);
    },
  });
  return { ...base, service, slept };
}

const summonerCalls = (calls: string[]) => calls.filter((c) => c.startsWith('summoner')).length;

test('esperar al icono: vincula en cuanto Riot lo refleja y deja de consultar', async () => {
  let required = -1;
  const s = waitingSetup((count, base) => {
    if (count === 2) base.account('puuid-miki').iconId = required;
  });
  const started = await start(s.service);
  assert.ok(started.ok);
  required = started.challenge.requiredIconId;
  const before = summonerCalls(s.riot.calls);

  const waitingFor: string[] = [];
  const result = await s.service.confirmLinkWaiting('1', (challenge) => void waitingFor.push(challenge.gameName));
  assert.ok(result.ok);
  assert.deepEqual(s.slept, [3_000, 5_000]);
  assert.equal(summonerCalls(s.riot.calls) - before, 3, 'una consulta inicial y una tras cada espera');
  assert.deepEqual(waitingFor, ['Miki'], 'avisa una sola vez de que está esperando');
});

test('esperar al icono: si nunca cambia, se rinde a los 90 s con 10 consultas y el reto sigue vivo', async () => {
  const s = waitingSetup();
  assert.ok((await start(s.service)).ok);
  const before = summonerCalls(s.riot.calls);
  const result = await s.service.confirmLinkWaiting('1');
  assert.ok(!result.ok && result.error === 'icon_mismatch');
  assert.equal(s.slept.reduce((a, b) => a + b, 0), 90_000);
  assert.equal(summonerCalls(s.riot.calls) - before, 10);
  assert.equal(s.service.getAccount('1'), null);
  const again = await s.service.confirmLink('1');
  assert.ok(!again.ok && again.error === 'icon_mismatch', 'puede volver a intentarlo');
});

test('esperar al icono: una sola comprobación por jugador a la vez', async () => {
  let second: Awaited<ReturnType<LinkingService['confirmLinkWaiting']>> | null = null;
  let pending: Promise<void> | null = null;
  const s = waitingSetup((count) => {
    if (count === 1) pending = s.service.confirmLinkWaiting('1').then((r) => void (second = r));
  });
  assert.ok((await start(s.service)).ok);
  await s.service.confirmLinkWaiting('1');
  await pending;
  assert.deepEqual(second, { ok: false, error: 'already_checking' });
  // Al terminar, se puede volver a comprobar.
  const later = await s.service.confirmLinkWaiting('1', undefined, []);
  assert.ok(!later.ok && later.error === 'icon_mismatch');
});

test('esperar al icono: cancelar o un fallo de Riot a mitad corta la espera', async () => {
  const cancelled = waitingSetup((count, base) => {
    if (count === 1) new LinkingService({ db: base.db, riot: base.riot.gateway, defaultPlatform: 'euw1' }).cancelLink('1');
  });
  assert.ok((await start(cancelled.service)).ok);
  const a = await cancelled.service.confirmLinkWaiting('1');
  assert.ok(!a.ok && a.error === 'no_challenge');
  assert.deepEqual(cancelled.slept, [3_000]);

  const failing = waitingSetup((count, base) => {
    if (count === 2) base.riot.state.failWith = new RiotApiError('unauthorized', 'clave caducada', 403);
  });
  assert.ok((await start(failing.service)).ok);
  const b = await failing.service.confirmLinkWaiting('1');
  assert.ok(!b.ok && b.error === 'riot_error' && b.kind === 'unauthorized');
  assert.deepEqual(failing.slept, [3_000, 5_000]);
});

test('Riot ID mal escrito o inexistente', async () => {
  const { service, riot } = setup();
  const bad = await start(service, '1', 'sin almohadilla');
  assert.ok(!bad.ok && bad.error === 'invalid_riot_id');
  assert.equal(riot.calls.length, 0, 'no se gasta una petición en un Riot ID imposible');
  const missing = await start(service, '1', 'Nadie#XXX');
  assert.ok(!missing.ok && missing.error === 'riot_id_not_found');
});

test('el reto caduca a los 10 minutos', async () => {
  const { service, advance, account } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  advance(11);
  const late = await service.confirmLink('1');
  assert.ok(!late.ok && late.error === 'expired');
  const again = await service.confirmLink('1');
  assert.ok(!again.ok && again.error === 'no_challenge');
});

test('confirmar sin haber empezado', async () => {
  const { service } = setup();
  const result = await service.confirmLink('1');
  assert.ok(!result.ok && result.error === 'no_challenge');
});

test('un usuario ya vinculado no puede vincular otra cuenta sin desvincular', async () => {
  const { service, account } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  await service.confirmLink('1');
  const second = await start(service, '1', 'Otro#NA1');
  assert.ok(!second.ok && second.error === 'already_linked');
  assert.equal(second.account.gameName, 'Miki');
});

test('una cuenta de Riot ya vinculada no la puede reclamar otro usuario', async () => {
  const { service, account } = setup();
  const started = await start(service, '1');
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  await service.confirmLink('1');
  const thief = await start(service, '2');
  assert.ok(!thief.ok && thief.error === 'account_taken');
});

test('dos usuarios con reto sobre la misma cuenta: solo el primero la consigue', async () => {
  const { service, account, db } = setup();
  const a = await start(service, '1');
  const b = await start(service, '2');
  assert.ok(a.ok && b.ok);
  assert.equal(a.challenge.requiredIconId, b.challenge.requiredIconId);
  account('puuid-miki').iconId = a.challenge.requiredIconId;

  const results = await Promise.all([service.confirmLink('1'), service.confirmLink('2')]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const loser = results.find((r) => !r.ok);
  assert.ok(loser && !loser.ok && loser.error === 'account_taken');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM riot_accounts').get()!.n, 1);
});

test('pulsar «confirmar» dos veces a la vez no duplica el vínculo ni la auditoría', async () => {
  const { service, account, db } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;

  const results = await Promise.all([service.confirmLink('1'), service.confirmLink('1'), service.confirmLink('1')]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  for (const r of results) if (!r.ok) assert.equal(r.error, 'already_linked');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM riot_accounts').get()!.n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'riot_account.link'").get()!.n, 1);
});

test('desvincular conserva el historial y permite volver a vincular', async () => {
  const { service, account, db } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  const linked = await service.confirmLink('1');
  assert.ok(linked.ok);

  const unlinked = service.unlink('1');
  assert.ok(unlinked.ok);
  assert.equal(service.getAccount('1'), null);
  assert.deepEqual(service.unlink('1'), { ok: false, error: 'not_linked' });
  assert.deepEqual(auditFor(db, 'riot_account', String(linked.account.id)).map((e) => e.action), ['riot_account.link', 'riot_account.unlink']);

  // Otro usuario puede vincular ahora esa cuenta.
  const other = await start(service, '2');
  assert.ok(other.ok);
  account('puuid-miki').iconId = other.challenge.requiredIconId;
  assert.ok((await service.confirmLink('2')).ok);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM riot_accounts').get()!.n, 2);
});

test('cuenta sin LoL en la región indicada', async () => {
  const { service } = setup();
  const result = await service.startLink({ discordId: '1', displayName: 'J', riotId: 'Miki#EUW', platform: 'na1' });
  assert.ok(!result.ok && result.error === 'no_lol_account');
  assert.equal(result.platform, 'na1');
});

test('si Riot no sabe la región, se usa la predeterminada', async () => {
  const { service } = setup([{ ...MIKI, platform: null }]);
  const result = await start(service);
  // La cuenta falsa no tiene invocador en ninguna plataforma: lo importante es que se probó euw1.
  assert.ok(!result.ok && result.error === 'no_lol_account');
  assert.equal(result.platform, 'euw1');
});

test('los fallos de Riot se devuelven como resultado, no como excepción', async () => {
  const { service, riot } = setup();
  riot.state.failWith = new RiotApiError('unauthorized', 'clave caducada', 403);
  const result = await start(service);
  assert.ok(!result.ok && result.error === 'riot_error');
  assert.equal(result.kind, 'unauthorized');
  assert.equal(service.getAccount('1'), null);
});

test('si falla solo el rango, la vinculación sigue adelante sin él', async () => {
  const { service, riot, account } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  riot.state.failRanks = true;
  const confirmed = await service.confirmLink('1');
  assert.ok(confirmed.ok);
  assert.deepEqual(confirmed.account.ranks, []);
});

test('sin clave de Riot, vincular avisa de que está desactivado', async () => {
  const service = new LinkingService({ db: testDb(), riot: null, defaultPlatform: 'euw1' });
  assert.equal(service.enabled, false);
  const result = await start(service);
  assert.ok(!result.ok && result.error === 'riot_disabled');
});

test('el rango se refresca solo cuando tiene más de 30 minutos', async () => {
  const { service, riot, account, advance } = setup();
  const started = await start(service);
  assert.ok(started.ok);
  account('puuid-miki').iconId = started.challenge.requiredIconId;
  await service.confirmLink('1');

  const before = riot.calls.filter((c) => c.startsWith('ranks')).length;
  await service.getAccountWithFreshRanks('1');
  assert.equal(riot.calls.filter((c) => c.startsWith('ranks')).length, before, 'reciente: no se vuelve a pedir');

  advance(31);
  account('puuid-miki').ranks = [{ queue: 'RANKED_SOLO_5x5', tier: 'PLATINUM', division: 'IV', lp: 0, wins: 20, losses: 12 }];
  const fresh = await service.getAccountWithFreshRanks('1');
  assert.equal(fresh?.ranks[0]?.tier, 'PLATINUM');
  assert.equal(service.getAccount('1')?.ranks[0]?.tier, 'PLATINUM', 'queda guardado');

  advance(31);
  riot.state.failWith = new RiotApiError('unavailable', 'caído', 503);
  assert.equal((await service.getAccountWithFreshRanks('1'))?.ranks[0]?.tier, 'PLATINUM', 'con Riot caído se usa el guardado');
});
