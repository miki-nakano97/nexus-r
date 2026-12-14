// Bot público y unión con NEXUS: invitación, comandos globales, varios servidores a la vez
// y la API local de solo lectura.

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { test } from 'node:test';
import { PermissionFlagsBits } from 'discord.js';
import { startLocalApi } from '../src/api/local-api.ts';
import { buildSummary, MAX_SERVERS, type LiveState } from '../src/api/summary.ts';
import { loadConfig } from '../src/config/env.ts';
import { COMMANDS, commandPayload } from '../src/discord/commands/index.ts';
import { INVITE_PERMISSIONS, inviteUrl } from '../src/discord/invite.ts';
import { PublishError, publishCommands } from '../src/discord/publish-commands.ts';
import { readOverview } from '../src/domain/stats/overview.ts';
import { silentLogger } from '../src/logger.ts';
import { lobby, partida, played, press, run, setup } from './discord-helpers.ts';

const CLIENT = '123456789012345678';
const in2 = (userId: string) => ({ userId, guildId: 'g2' });

test('el enlace de invitación pide lo justo y siempre instala en un servidor', () => {
  const url = new URL(inviteUrl(CLIENT));
  assert.equal(url.origin + url.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(url.searchParams.get('client_id'), CLIENT);
  assert.deepEqual(url.searchParams.get('scope')!.split(' ').sort(), ['applications.commands', 'bot']);
  assert.equal(url.searchParams.get('integration_type'), '0');
  const permissions = BigInt(url.searchParams.get('permissions')!);
  assert.equal(permissions, INVITE_PERMISSIONS);
  assert.equal(permissions, PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.EmbedLinks);
  // Nada peligroso: ni administrador, ni gestionar, ni leer el historial de mensajes.
  for (const dangerous of [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ManageRoles, PermissionFlagsBits.KickMembers, PermissionFlagsBits.BanMembers, PermissionFlagsBits.MentionEveryone]) {
    assert.equal(permissions & dangerous, 0n);
  }
});

test('/invitar y /ayuda dan el botón para añadir el bot, en privado', async () => {
  const app = setup();
  const invite = await run(app, 'command', 'invitar');
  assert.equal(invite.last().ephemeral, true);
  assert.deepEqual(invite.last().links, [inviteUrl(CLIENT)]);
  assert.match(invite.last().labels[0]!, /Añadir Bot de prueba a un servidor/);
  assert.match(invite.last().embeds[0]!.description!, /Gestionar servidor/);
  assert.ok(invite.last().embeds[0]!.description!.includes(inviteUrl(CLIENT)), 'el enlace también va escrito, para poder copiarlo');

  const help = await run(app, 'command', 'ayuda');
  assert.deepEqual(help.last().links, [inviteUrl(CLIENT)]);
  assert.match(help.last().embeds[0]!.description!, /`\/invitar`/);
});

test('todos los comandos se publican solo para servidores: ni mensajes directos ni instalación personal', () => {
  const body = commandPayload();
  assert.equal(body.length, COMMANDS.length);
  for (const command of body) {
    assert.deepEqual(command.contexts, [0], command.name);
    assert.deepEqual(command.integration_types, [0], command.name);
  }
  // /admin sigue reservado a quien puede gestionar el servidor.
  assert.equal(body.find((c) => c.name === 'admin')!.default_member_permissions, PermissionFlagsBits.ManageGuild.toString());
});

function fakeRest(failOn: (route: string) => number | null = () => null) {
  const calls: { route: string; count: number }[] = [];
  return {
    calls,
    put: async (route: string, options?: { body?: unknown }) => {
      const status = failOn(route);
      if (status) throw Object.assign(new Error('Discord dice que no'), { status });
      calls.push({ route, count: (options?.body as unknown[]).length });
      return [];
    },
  };
}

test('publicar para todos: comandos globales y el servidor de pruebas queda sin copia propia', async () => {
  const rest = fakeRest();
  const result = await publishCommands(rest, { clientId: CLIENT, guildId: '999999999999999999' }, 'global');
  assert.deepEqual(rest.calls, [
    { route: `/applications/${CLIENT}/commands`, count: COMMANDS.length },
    { route: `/applications/${CLIENT}/guilds/999999999999999999/commands`, count: 0 },
  ]);
  assert.deepEqual(result, { mode: 'global', names: COMMANDS.map((c) => c.data.name), clearedGuild: true });

  const alone = fakeRest();
  assert.equal((await publishCommands(alone, { clientId: CLIENT, guildId: null }, 'global')).clearedGuild, false);
  assert.equal(alone.calls.length, 1);

  // Si el bot ya no está en el servidor de pruebas, no hay nada que vaciar y no es un fallo…
  const gone = fakeRest((route) => (route.includes('/guilds/') ? 403 : null));
  assert.equal((await publishCommands(gone, { clientId: CLIENT, guildId: '999999999999999999' }, 'global')).clearedGuild, false);
  // …pero un fallo al publicar los globales sí lo es.
  await assert.rejects(publishCommands(fakeRest(() => 401), { clientId: CLIENT, guildId: null }, 'global'), /Discord dice que no/);
});

test('publicar solo en el servidor de pruebas no toca los comandos de todos', async () => {
  const rest = fakeRest();
  const result = await publishCommands(rest, { clientId: CLIENT, guildId: '999999999999999999' }, 'guild');
  assert.deepEqual(rest.calls, [{ route: `/applications/${CLIENT}/guilds/999999999999999999/commands`, count: COMMANDS.length }]);
  assert.equal(result.clearedGuild, false);
  await assert.rejects(publishCommands(fakeRest(), { clientId: CLIENT, guildId: null }, 'guild'), PublishError);
});

test('dos servidores a la vez: cada uno con su numeración, su ranking y su historial', async () => {
  const app = setup();
  await played(app, 2, 'blue'); // servidor g1, jugadores 1 y 2
  const other = await partida(app, 'crear', { formato: 1 }, in2('1'));
  assert.match(other.last().embeds[0]!.title!, /#001/, 'la numeración empieza de cero en cada servidor');
  const otherId = Number(other.last().buttons[0]!.split(':')[2]);
  assert.match((await press(app, 'apuntarse', otherId, in2('7'))).last().embeds[0]!.description!, /completa/i);

  // El jugador 1 puede estar en una partida sin empezar de cada servidor.
  const again = await lobby(app, 1);
  assert.ok(app.ctx.matches.get(again.matchId)!.participants.some((p) => p.discordId === '1'));

  // El ranking y el historial de un servidor no enseñan nada del otro.
  const ranking1 = await run(app, 'command', 'ranking');
  assert.match(ranking1.last().embeds[0]!.description!, /<@1>|<@2>/);
  const ranking2 = await run(app, 'command', 'ranking', {}, in2('1'));
  assert.doesNotMatch(JSON.stringify(ranking2.last().embeds), /<@1>|<@2>/);
  const history2 = await run(app, 'command', 'historial', {}, in2('7'));
  assert.doesNotMatch(JSON.stringify(history2.last().embeds), /#001/);
  assert.equal(app.ctx.stats.player('g1', '1')!.played, 1);
  assert.equal(app.ctx.stats.player('g2', '1')?.played ?? 0, 0);

  // Un administrador de un servidor no llega a las partidas de otro por su número.
  const foreign = await run(app, 'command', 'admin', { _sub: 'anular', numero: 1, motivo: 'no es mía' }, { userId: '50', admin: true, guildId: 'g3' });
  assert.doesNotMatch(JSON.stringify(foreign.last()), /admin:ok/);
  assert.equal(app.ctx.matches.getByNumber('g1', 1)!.status, 'finished');
});

const LIVE: LiveState = {
  connected: true,
  user: 'Nexus-R#2479',
  avatar: 'https://cdn.discordapp.com/avatars/1/a.png',
  startedAt: '2026-12-14T10:00:00.000Z',
  guilds: [
    { id: 'g1', name: 'Servidor de prueba', members: 40, icon: null },
    { id: 'g9', name: 'Recién llegado', members: 3, icon: 'https://cdn.discordapp.com/icons/g9/b.png' },
  ],
};

test('el resumen para NEXUS: estado, recuentos y servidores, sin ningún dato de jugadores', async () => {
  const app = setup();
  await played(app, 4, 'red'); // g1 #1 terminada
  await lobby(app, 3); // g1 #2 abierta
  const cancelled = await partida(app, 'crear', { formato: 1 }, in2('1')); // g2 #1
  const cancelledId = Number(cancelled.last().buttons[0]!.split(':')[2]);
  assert.ok(app.ctx.matches.cancel(cancelledId, { id: '1', isAdmin: false }).ok);
  await run(app, 'command', 'vincular', { riot_id: 'Miki#EUW' });

  const overview = readOverview(app.db);
  assert.deepEqual({ matches: overview.matches, finished: overview.finished, active: overview.active, cancelled: overview.cancelled }, { matches: 3, finished: 1, active: 1, cancelled: 1 });
  assert.equal(overview.players, 4);

  const summary = buildSummary({ config: app.ctx.config, overview, live: LIVE, commands: app.ctx.commandList, now: new Date('2026-12-14T12:00:00Z') });
  assert.equal(summary.version, 1);
  assert.deepEqual(summary.bot, { nombre: 'Bot de prueba', usuario: 'Nexus-R#2479', avatar: LIVE.avatar, clientId: CLIENT, invitacion: inviteUrl(CLIENT), conectado: true, encendidoDesde: LIVE.startedAt, riot: false });
  assert.deepEqual(summary.totales, { servidores: 2, jugadores: 4, cuentasVinculadas: overview.linkedAccounts, partidas: 3, terminadas: 1, enMarcha: 1, canceladas: 1 });
  // Primero donde está ahora (con más partidas delante); después, donde ya no está pero hay partidas guardadas.
  assert.deepEqual(summary.servidores.map((s) => [s.id, s.presente, s.partidas, s.terminadas, s.enMarcha, s.miembros]), [
    ['g1', true, 2, 1, 1, 40],
    ['g9', true, 0, 0, 0, 3],
    ['g2', false, 1, 0, 0, null],
  ]);
  assert.equal(summary.recientes.length, 3);
  assert.ok(summary.recientes.some((m) => m.estado === 'finished' && m.ganador === 'red' && m.formato === 2 && m.servidor === 'Servidor de prueba'));
  assert.ok(summary.comandos.some((c) => c.nombre === 'partida crear') && summary.comandos.some((c) => c.nombre === 'invitar'));

  // Ningún ID ni nombre de jugador sale del bot.
  const text = JSON.stringify(summary);
  assert.doesNotMatch(text, /Jugador \d|puuid|Miki|discord_id|discordId/);
  for (const id of ['"1"', '"2"', '"3"', '"4"']) assert.ok(!text.includes(id));

  // Sin conexión con Discord todavía: cuenta los servidores que conoce por la base de datos.
  const offline = buildSummary({ config: app.ctx.config, overview, live: { ...LIVE, connected: false, user: null, avatar: null, guilds: [] }, commands: [] });
  assert.equal(offline.bot.conectado, false);
  assert.deepEqual(offline.servidores.map((s) => s.id).sort(), ['g1', 'g2']);
  assert.equal(offline.totales.servidores, 2);

  // Con muchísimos servidores la lista se corta; el total no.
  const many = { ...LIVE, guilds: Array.from({ length: MAX_SERVERS + 25 }, (_, n) => ({ id: 's' + n, name: 'Servidor ' + n, members: n, icon: null })) };
  const big = buildSummary({ config: app.ctx.config, overview, live: many, commands: [] });
  assert.equal(big.servidores.length, MAX_SERVERS);
  assert.equal(big.totales.servidores, MAX_SERVERS + 25);
});

function get(port: number, path: string, options: { host?: string; method?: string } = {}): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: options.method ?? 'GET', headers: options.host ? { host: options.host } : {} }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('la API local: solo lectura, solo desde este equipo y sin permisos para páginas web', async (t) => {
  let fail = false;
  const api = (await startLocalApi({ port: 0, logger: silentLogger, summary: () => (fail ? assert.fail('roto') : { version: 1, hola: 'ñ' }) }))!;
  t.after(() => api.close());
  assert.ok(api.port > 0);

  const ok = await get(api.port, '/v1/resumen');
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.body), { version: 1, hola: 'ñ' });
  assert.match(String(ok.headers['content-type']), /application\/json; charset=utf-8/);
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.equal(ok.headers['access-control-allow-origin'], undefined, 'una página web no puede leerla');
  assert.equal((await get(api.port, '/v1/resumen?x=1', { host: `localhost:${api.port}` })).status, 200);

  // Un dominio que apunte a 127.0.0.1 (DNS rebinding) no pasa.
  for (const host of ['evil.example', `evil.example:${api.port}`, '127.0.0.1', `127.0.0.1:${api.port + 1}`]) {
    assert.equal((await get(api.port, '/v1/resumen', { host })).status, 403, host);
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal((await get(api.port, '/v1/resumen', { method })).status, 405, method);
  for (const path of ['/', '/v1', '/v1/resumen/', '/v1/otra', '/v1/../v1/resumen']) assert.equal((await get(api.port, path)).status, 404, path);

  // Un fallo al preparar el resumen no tumba nada: 500 y sigue atendiendo.
  fail = true;
  const broken = await get(api.port, '/v1/resumen');
  assert.equal(broken.status, 500);
  assert.doesNotMatch(broken.body, /roto|stack/);
  fail = false;
  assert.equal((await get(api.port, '/v1/resumen')).status, 200);
});

test('si el puerto de la API está ocupado, el bot sigue sin ella', async (t) => {
  const first = (await startLocalApi({ port: 0, logger: silentLogger, summary: () => ({}) }))!;
  t.after(() => first.close());
  const warnings: string[] = [];
  const second = await startLocalApi({ port: first.port, logger: { ...silentLogger, warn: (message: string) => void warnings.push(message) }, summary: () => ({}) });
  assert.equal(second, null);
  assert.match(warnings[0]!, /sigue sin ella/);
});

test('configuración: nombre Nexus-R y puerto de la API', () => {
  const base = { DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: CLIENT };
  assert.equal(loadConfig(base).botName, 'Nexus-R');
  assert.equal(loadConfig(base).localApiPort, 47914);
  assert.equal(loadConfig({ ...base, LOCAL_API_PORT: '0' }).localApiPort, 0);
  assert.equal(loadConfig({ ...base, LOCAL_API_PORT: '5000' }).localApiPort, 5000);
  assert.throws(() => loadConfig({ ...base, LOCAL_API_PORT: 'abc' }), /LOCAL_API_PORT/);
  assert.throws(() => loadConfig({ ...base, LOCAL_API_PORT: '70000' }), /LOCAL_API_PORT/);
});
