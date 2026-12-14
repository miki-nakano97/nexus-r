// Fase 5: estabilidad. Uso desordenado y simultáneo, volumen, reinicios y fallos externos.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildApp, riotFailureLogger } from '../src/app.ts';
import { loadConfig } from '../src/config/env.ts';
import type { Db } from '../src/db/database.ts';
import { acquireInstanceLock } from '../src/db/instance-lock.ts';
import { handleInteraction } from '../src/discord/router.ts';
import { LIST_LIMIT, matchListView } from '../src/discord/views/match-views.ts';
import { MatchService } from '../src/domain/matches/match-service.ts';
import { ResultService } from '../src/domain/matches/result-service.ts';
import { StatsService } from '../src/domain/stats/stats-service.ts';
import { createLogger, silentLogger } from '../src/logger.ts';
import { RiotApiError, RiotClient } from '../src/riot/client.ts';
import { DataDragon } from '../src/riot/ddragon.ts';
import { fake, partida, playing, press, run, seeded, setup, type FakeOptions } from './discord-helpers.ts';
import { fakeClock, testDb } from './helpers.ts';

type MatchRow = { id: number; guild_id: string; number: number; status: string; format_size: number; team_size: number; winner: string | null; finished_at: string | null };

/**
 * Lo que tiene que ser verdad pase lo que pase. Se comprueba mirando la base de datos
 * directamente, sin fiarse de los servicios que se están probando.
 */
function checkInvariants(db: Db, stats: StatsService): void {
  const matches = db.prepare('SELECT id, guild_id, number, status, format_size, team_size, winner, finished_at FROM matches ORDER BY id').all() as unknown as MatchRow[];
  const preStart = new Map<string, number>();
  const expectedWins = new Map<string, number>();

  for (const m of matches) {
    const tag = `partida ${m.id} (${m.status})`;
    const players = db.prepare('SELECT discord_id, team, slot FROM match_participants WHERE match_id = ?').all(m.id) as unknown as { discord_id: string; team: string | null; slot: number | null }[];
    const side = (team: string) => players.filter((p) => p.team === team);
    const pending = Number(db.prepare("SELECT COUNT(*) AS n FROM result_proposals WHERE match_id = ? AND status = 'pending'").get(m.id)!.n);

    assert.equal(new Set(players.map((p) => p.discord_id)).size, players.length, `${tag}: un jugador apuntado dos veces`);
    assert.ok(players.length <= m.format_size * 2, `${tag}: más jugadores que plazas`);
    assert.equal(pending, m.status === 'awaiting_result' ? 1 : 0, `${tag}: propuestas pendientes`);

    if (m.status === 'open') assert.equal(m.team_size, m.format_size, `${tag}: abierta con el formato cambiado`);
    if (m.status === 'open' || m.status === 'closed') assert.ok(players.every((p) => p.team === null && p.slot === null), `${tag}: equipos antes de sortear`);
    if (m.status === 'closed') assert.equal(players.length, m.team_size * 2, `${tag}: cerrada sin estar completa`);
    if (['teams', 'in_progress', 'awaiting_result', 'finished'].includes(m.status)) {
      assert.equal(players.length, m.team_size * 2, `${tag}: jugadores`);
      for (const team of ['blue', 'red']) {
        assert.equal(side(team).length, m.team_size, `${tag}: tamaño del equipo ${team}`);
        assert.deepEqual(side(team).map((p) => p.slot).sort(), Array.from({ length: m.team_size }, (_, i) => i + 1), `${tag}: puestos del equipo ${team}`);
      }
    }
    if (m.status === 'finished') {
      assert.ok(m.winner === 'blue' || m.winner === 'red', `${tag}: terminada sin ganador`);
      assert.ok(m.finished_at, `${tag}: terminada sin fecha`);
      for (const p of players) expectedWins.set(`${m.guild_id}:${p.discord_id}`, (expectedWins.get(`${m.guild_id}:${p.discord_id}`) ?? 0) + (p.team === m.winner ? 1 : 0));
    } else if (m.status !== 'cancelled') {
      assert.equal(m.winner, null, `${tag}: ganador antes de terminar`);
    }
    if (['open', 'closed', 'teams'].includes(m.status)) {
      for (const p of players) {
        const key = `${m.guild_id}:${p.discord_id}`;
        assert.equal(preStart.has(key), false, `jugador ${p.discord_id} en dos partidas sin empezar (${preStart.get(key)} y ${m.id})`);
        preStart.set(key, m.id);
      }
    }
  }

  for (const guild of new Set(matches.map((m) => m.guild_id))) {
    const own = matches.filter((m) => m.guild_id === guild);
    assert.deepEqual(own.map((m) => m.number), own.map((_, i) => i + 1), `numeración del servidor ${guild}`);

    // Las estadísticas tienen que coincidir con lo que se cuenta a mano desde las tablas.
    const finished = own.filter((m) => m.status === 'finished');
    const seats = finished.reduce((sum, m) => sum + m.team_size, 0);
    const rows: { discordId: string; wins: number; losses: number; played: number }[] = [];
    for (let page = 1; ; page++) {
      const current = stats.ranking(guild, 'wins', page);
      rows.push(...current.entries);
      if (page >= current.pages) break;
    }
    assert.equal(rows.reduce((sum, r) => sum + r.wins, 0), seats, `victorias del servidor ${guild}`);
    assert.equal(rows.reduce((sum, r) => sum + r.losses, 0), seats, `derrotas del servidor ${guild}`);
    for (const row of rows) assert.equal(row.wins, expectedWins.get(`${guild}:${row.discordId}`), `victorias de ${row.discordId}`);
    assert.equal(stats.history(guild).total, finished.length, `historial del servidor ${guild}`);
  }
}

const USERS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const ADMINS = new Set(['1']);
const BUTTONS = ['apuntarse', 'apuntarse', 'apuntarse', 'apuntarse', 'salir', 'cerrar', 'cerrar-ok', 'cerrar-ok', 'reabrir', 'sortear', 'sortear', 'empezar', 'empezar', 'cancelar', 'cancelar-ok', 'gana:blue', 'gana:red', 'gana:blue', 'confirmar', 'confirmar', 'confirmar', 'rechazar', 'nada'];

/**
 * Doce usuarios pulsando al azar, varios a la vez: botones de partidas vivas, terminadas y
 * canceladas, comandos, y un administrador corrigiendo y anulando. Tras cada tanda se
 * comprueban todas las invariantes.
 */
async function randomWalk(seed: number, rounds: number) {
  const app = setup();
  const rng = seeded(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
  const as = (userId: string): FakeOptions => ({ userId, admin: ADMINS.has(userId) });
  const titles = new Map<string, number>();
  let interactions = 0;

  const act = async (): Promise<void> => {
    // Todas las tiradas se hacen antes del primer `await`: la secuencia es la misma en cada ejecución.
    const all = app.db.prepare('SELECT id, number, status, created_by FROM matches').all().map((r) => ({ id: Number(r.id), number: Number(r.number), status: String(r.status), creator: String(r.created_by) }));
    const live = all.filter((m) => m.status !== 'finished' && m.status !== 'cancelled');
    const roll = rng();
    const sent: ReturnType<typeof fake>['sent'][] = [];

    if (!all.length || (roll < 0.05 && live.length < 5)) {
      sent.push((await partida(app, 'crear', { formato: pick([1, 1, 2, 2, 3]) }, as(pick(USERS)))).sent);
    } else if (roll < 0.1) {
      sent.push((await partida(app, pick(['apuntarse', 'abandonar', 'lista', 'ver']), rng() < 0.5 ? { numero: pick(all).number } : {}, as(pick(USERS)))).sent);
    } else if (roll < 0.14) {
      sent.push((await run(app, 'command', pick(['ranking', 'historial', 'perfil', 'ayuda']), {}, as(pick(USERS)))).sent);
    } else if (roll < 0.17) {
      const sub = pick(['resultado', 'resultado', 'anular', 'registro']);
      const ask = await run(app, 'command', 'admin', { _sub: sub, numero: pick(all).number, ganador: pick(['blue', 'red']), motivo: 'prueba de carga' }, as('1'));
      sent.push(ask.sent);
      const button = ask.last().buttons[rng() < 0.8 ? 0 : 1];
      if (button) sent.push((await run(app, 'button', button, {}, as('1'))).sent);
    } else {
      const match = pick(rng() < 0.75 && live.length ? live : all);
      // Un tercio de los clics es puro caos (cualquier botón, cualquiera). El resto es lo que haría
      // alguien con sentido en ese momento, para que las partidas avancen hasta terminar.
      let button = pick(BUTTONS);
      let who = rng() < 0.4 ? match.creator : pick(USERS);
      if (rng() >= 0.33) {
        const members = app.db.prepare('SELECT discord_id FROM match_participants WHERE match_id = ?').all(match.id).map((r) => String(r.discord_id));
        const member = members.length ? pick(members) : match.creator;
        const sensible: Record<string, [string, string]> = {
          open: rng() < 0.7 ? ['apuntarse', pick(USERS)] : ['cerrar-ok', match.creator],
          closed: ['sortear', match.creator],
          teams: [rng() < 0.8 ? 'empezar' : 'sortear', match.creator],
          in_progress: [pick(['gana:blue', 'gana:red']), member],
          awaiting_result: [rng() < 0.85 ? 'confirmar' : 'rechazar', member],
        };
        [button, who] = sensible[match.status] ?? [button, who];
      }
      const [action, extra] = button.split(':');
      sent.push((await run(app, 'button', `partida:${action}:${match.id}${extra ? `:${extra}` : ''}`, {}, as(who))).sent);
    }

    for (const messages of sent) {
      interactions++;
      assert.ok(messages.length >= 1, 'toda interacción recibe respuesta');
      for (const message of messages) for (const embed of message.embeds) titles.set(embed.title ?? '', (titles.get(embed.title ?? '') ?? 0) + 1);
    }
  };

  for (let round = 0; round < rounds; round++) {
    await Promise.all(Array.from({ length: 1 + Math.floor(rng() * 6) }, act));
    checkInvariants(app.db, app.ctx.stats);
  }

  const count = (status: string) => Number(app.db.prepare('SELECT COUNT(*) AS n FROM matches WHERE status = ?').get(status)!.n);
  return { app, titles, interactions, finished: count('finished'), cancelled: count('cancelled'), total: Number(app.db.prepare('SELECT COUNT(*) AS n FROM matches').get()!.n) };
}

for (const seed of [1, 2026, 77777]) {
  test(`uso desordenado y simultáneo (semilla ${seed}): ninguna invariante se rompe y nada falla`, async (t) => {
    const walk = await randomWalk(seed, 350);
    t.diagnostic(`${walk.interactions} interacciones · ${walk.total} partidas · ${walk.finished} terminadas · ${walk.cancelled} canceladas`);
    assert.equal(walk.titles.get('❌ Algo ha fallado') ?? 0, 0, 'ningún error inesperado');
    assert.equal(walk.titles.get('❌ Comando desconocido') ?? 0, 0);
    // El paseo tiene que haber llegado lejos de verdad: partidas terminadas, canceladas y errores esperados.
    assert.ok(walk.finished >= 3, `partidas terminadas: ${walk.finished}`);
    assert.ok(walk.cancelled >= 3, `partidas canceladas: ${walk.cancelled}`);
    assert.ok((walk.titles.get('❌ No puedes hacer eso') ?? 0) > 0);
    assert.ok((walk.titles.get('❌ Ya no se puede') ?? 0) > 0);
    assert.ok(walk.interactions > 1000);
  });
}

test('volumen: 400 partidas de 5 vs 5 y las consultas siguen siendo inmediatas', (t) => {
  const db = testDb();
  const clock = { now: Date.parse('2026-01-01T00:00:00Z') };
  const now = () => new Date((clock.now += 60_000));
  const rng = seeded(9);
  const matches = new MatchService({ db, now, rng });
  const results = new ResultService({ db, now });
  const stats = new StatsService({ db });
  const pool = Array.from({ length: 60 }, (_, i) => ({ id: String(1000 + i), displayName: `Jugador ${i}` }));

  const started = performance.now();
  for (let n = 0; n < 400; n++) {
    const players = [...pool].sort(() => rng() - 0.5).slice(0, 10);
    const host = { id: players[0]!.id, isAdmin: false };
    const match = matches.create({ guildId: 'g1', guildName: 'Carga', creator: players[0]! });
    for (const p of players.slice(1)) matches.join(match.id, p);
    matches.close(match.id, host);
    matches.drawTeams(match.id, host);
    const teams = matches.start(match.id, host);
    assert.ok(teams.ok);
    const blue = teams.match.participants.find((p) => p.team === 'blue')!;
    const red = teams.match.participants.find((p) => p.team === 'red')!;
    results.propose(match.id, { id: blue.discordId, isAdmin: false }, rng() < 0.5 ? 'blue' : 'red');
    const done = results.confirm(match.id, { id: red.discordId, isAdmin: false });
    assert.ok(done.ok && done.match.status === 'finished');
  }
  const writing = performance.now() - started;

  const timed = <T>(fn: () => T): [T, number] => {
    const from = performance.now();
    const value = fn();
    return [value, performance.now() - from];
  };
  const [ranking, rankingMs] = timed(() => stats.ranking('g1'));
  const [history, historyMs] = timed(() => stats.history('g1', { page: 40 }));
  const [profile, profileMs] = timed(() => stats.player('g1', '1000'));
  const [mine, mineMs] = timed(() => stats.history('g1', { discordId: '1000' }));
  t.diagnostic(`400 partidas escritas en ${writing.toFixed(0)} ms · ranking ${rankingMs.toFixed(1)} ms · historial ${historyMs.toFixed(1)} ms · perfil ${profileMs.toFixed(1)} ms`);

  assert.equal(ranking.total, 60);
  assert.equal(history.total, 400);
  assert.equal(history.pages, 40);
  assert.equal(history.entries.at(-1)!.number, 1, 'la última página acaba en la primera partida');
  assert.equal(mine.total, profile.played);
  assert.equal(profile.wins + profile.losses, profile.played);
  // Discord da 3 segundos para responder. Margen enorme: esto solo salta si una consulta se vuelve lenta de verdad.
  for (const [name, ms] of [['ranking', rankingMs], ['historial', historyMs], ['perfil', profileMs], ['historial de un jugador', mineMs]] as const) assert.ok(ms < 500, `${name}: ${ms.toFixed(0)} ms`);
  checkInvariants(db, stats);
});

test('muchas partidas a la vez: la lista no se pasa del límite de Discord', async () => {
  const app = setup();
  for (let n = 1; n <= 40; n++) await partida(app, 'crear', { formato: 1 }, String(n));
  const list = await partida(app, 'lista');
  const embed = list.last().embeds[0]!;
  assert.equal(embed.description!.split('\n').length, LIST_LIMIT);
  assert.ok(embed.description!.length < 4096, `${embed.description!.length} caracteres`);
  assert.match(embed.footer!.text, /Se muestran 15 de 40/);
  assert.equal(matchListView(app.ctx.matches.listActive('g1').slice(0, 3)).embeds[0]!.toJSON().footer, undefined);

  const which = await partida(app, 'apuntarse', {}, '99');
  assert.match(which.last().embeds[0]!.description!, /#020…\.$/, 'la lista de candidatas también se corta');
});

test('reinicio de verdad: el bot se cae a mitad de una partida y sigue donde estaba', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-lol-'));
  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678', DATABASE_PATH: join(dir, 'bot.sqlite') });
  const boot = () => buildApp(config, silentLogger, { riot: null, ddragon: new DataDragon(async () => ['17.1.1']), rng: seeded(3) });
  const apps: ReturnType<typeof boot>[] = [];
  t.after(() => {
    for (const app of apps) {
      try {
        app.db.close();
      } catch {
        // ya estaba cerrada
      }
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const first = boot();
  apps.push(first);
  assert.deepEqual(first.migrationsApplied.length, 3);
  const { matchId, blue, red } = await playing(first, 4);
  await run(first, 'button', `partida:gana:${matchId}:blue`, {}, blue[0]!);
  const open = await partida(first, 'crear', { formato: 2 }, '20');
  const openId = Number(open.last().buttons[0]!.split(':')[2]);
  await press(first, 'apuntarse', openId, '21');
  // Caída sin aviso: el primer proceso no llega a cerrar nada.

  const second = boot();
  apps.push(second);
  assert.deepEqual(second.migrationsApplied, [], 'no vuelve a migrar');
  const pending = second.ctx.matches.get(matchId)!;
  assert.equal(pending.status, 'awaiting_result');
  assert.deepEqual(pending.proposal?.confirmedBy, [blue[0]]);
  assert.deepEqual(second.ctx.matches.get(openId)!.participants.map((p) => p.discordId), ['20', '21']);

  // Los botones de los mensajes antiguos siguen valiendo: el estado está en la base de datos.
  const done = await press(second, 'confirmar', matchId, red[0]!);
  assert.match(done.last().embeds[0]!.description!, /Ganó el Equipo Azul/);
  const join3 = await press(second, 'apuntarse', openId, '22');
  assert.match(join3.last().embeds[0]!.fields![0]!.name, /Jugadores \(3\/4\)/);
  assert.equal(second.ctx.stats.player('g1', blue[0]!).wins, 1);
  const next = await partida(second, 'crear', {}, '30');
  assert.equal(next.last().embeds[0]!.title, 'PARTIDA #003 · 5 vs 5', 'la numeración continúa');

  // Parada ordenada y tercer arranque.
  first.db.close();
  second.db.close();
  const third = boot();
  apps.push(third);
  assert.equal(third.ctx.matches.get(matchId)!.winner, 'blue');
  assert.equal(third.ctx.stats.history('g1').total, 1);
  checkInvariants(third.db, third.ctx.stats);
});

test('si Discord no acepta la respuesta de un botón, el cambio vale y el mensaje se actualiza aparte', async () => {
  const app = setup();
  const created = await partida(app, 'crear', { formato: 1 });
  const matchId = Number(created.last().buttons[0]!.split(':')[2]);
  const click = fake('button', `partida:apuntarse:${matchId}`, {}, '2');
  (click.interaction as unknown as { update: () => Promise<void> }).update = async () => {
    throw new Error('Unknown interaction');
  };
  await handleInteraction(click.interaction, app.ctx, app.registry);

  assert.deepEqual(app.ctx.matches.get(matchId)!.participants.map((p) => p.discordId), ['1', '2'], 'el jugador queda apuntado');
  assert.equal(app.lobby.refreshed.at(-1)?.participants.length, 2, 'el mensaje público se redibuja por la otra vía');
  assert.deepEqual(click.sent, [], 'no se intenta avisar de un error que no lo es');
});

test('un error dentro de un comando no tumba nada y lo siguiente funciona', async () => {
  const app = setup();
  const original = app.ctx.matches.create.bind(app.ctx.matches);
  app.ctx.matches.create = () => {
    throw new Error('disco lleno');
  };
  const broken = await partida(app, 'crear');
  assert.match(broken.last().embeds[0]!.title!, /Algo ha fallado/);
  assert.equal(broken.last().ephemeral, true);
  app.ctx.matches.create = original;
  const fine = await partida(app, 'crear');
  assert.equal(fine.last().embeds[0]!.title, 'PARTIDA #001 · 5 vs 5', 'el fallo no dejó nada a medias, ni siquiera el número');
});

test('los fallos de Riot quedan en el registro: la clave caducada, una vez cada diez minutos', async () => {
  const lines: string[] = [];
  const clock = { now: 0 };
  const log = riotFailureLogger(createLogger('info', (line) => lines.push(line)), () => clock.now);
  const expired = new RiotApiError('unauthorized', 'caducada', 403);
  log(expired, 'riot/account/v1');
  log(expired, 'lol/summoner/v4');
  clock.now += 9 * 60_000;
  log(expired, 'riot/account/v1');
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /ERROR Riot rechaza la clave de la API.*RIOT_API_KEY/);
  clock.now += 2 * 60_000;
  log(expired, 'riot/account/v1');
  assert.equal(lines.length, 2);
  log(new RiotApiError('unavailable', 'Riot ha respondido 503', 503), 'lol/league/v4');
  assert.match(lines[2]!, /WARN  Fallo al consultar a Riot.*"kind":"unavailable"/);

  // El cliente avisa de los fallos de verdad, no de un «no existe», y nunca con datos del jugador.
  const seen: string[] = [];
  const answer = (status: number) => async () => ({ status, headers: { get: () => null }, json: async () => ({}) });
  const client = (status: number) => new RiotClient({ apiKey: 'RGAPI-prueba', fetch: answer(status), clock: fakeClock(), onFailure: (error, endpoint) => seen.push(`${error.kind}@${endpoint}`) });
  await assert.rejects(client(404).getAccountByRiotId('Miki', 'EUW', 'europe'), /no encuentra/);
  assert.deepEqual(seen, []);
  await assert.rejects(client(403).getAccountByRiotId('Miki', 'EUW', 'europe'));
  await assert.rejects(client(503).getSummoner('puuid-secreto', 'euw1'));
  assert.deepEqual(seen, ['unauthorized@riot/account/v1', 'unavailable@lol/summoner/v4']);
  assert.ok(!seen.join().includes('Miki') && !seen.join().includes('puuid-secreto'));
});

test('solo un bot a la vez por base de datos, y el bloqueo no queda huérfano', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-lol-'));
  const path = join(dir, 'datos', 'bot.sqlite');
  const held: ({ release(): void } | null)[] = [];
  t.after(() => {
    for (const lock of held) lock?.release();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const first = acquireInstanceLock(path);
  held.push(first);
  assert.ok(first, 'el primero arranca');
  assert.equal(acquireInstanceLock(path), null, 'el segundo se da cuenta y no arranca');
  assert.equal(acquireInstanceLock(path), null);

  first.release();
  first.release(); // liberar dos veces no rompe nada
  const next = acquireInstanceLock(path);
  held.push(next);
  assert.ok(next, 'al cerrarse el primero, el siguiente puede arrancar');
  const other = acquireInstanceLock(join(dir, 'otra', 'bot.sqlite'));
  held.push(other);
  assert.ok(other, 'otra base de datos es otro bot');
});
