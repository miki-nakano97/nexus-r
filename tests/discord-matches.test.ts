// /partida y los botones del mensaje de la partida, con Discord simulado.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleInteraction } from '../src/discord/router.ts';
import { lobbyView, matchTag } from '../src/discord/views/match-views.ts';
import { fake, setup, type FakeOptions, type Sent } from './discord-helpers.ts';

type App = ReturnType<typeof setup>;

const run = async (app: App, kind: 'command' | 'button', name: string, options: Record<string, unknown> = {}, who: string | FakeOptions = {}) => {
  const i = fake(kind, name, options, who);
  await handleInteraction(i.interaction, app.ctx, app.registry);
  return i;
};
const partida = (app: App, sub: string, options: Record<string, unknown> = {}, who: string | FakeOptions = {}) => run(app, 'command', 'partida', { _sub: sub, ...options }, who);
const press = (app: App, action: string, matchId: number, who: string | FakeOptions = {}) => run(app, 'button', `partida:${action}:${matchId}`, {}, who);

/** Crea una partida (jugador 1) y apunta con el botón a los jugadores 2..n. Devuelve su id. */
async function lobby(app: App, players: number, formato?: number) {
  const created = await partida(app, 'crear', formato ? { formato } : {});
  const matchId = Number(created.last().buttons[0]!.split(':')[2]);
  for (let n = 2; n <= players; n++) await press(app, 'apuntarse', matchId, String(n));
  return { matchId, created };
}

const field = (sent: Sent, name: RegExp) => sent.embeds[0]!.fields!.find((f) => name.test(f.name))!;
const mentions = (text: string) => [...text.matchAll(/<@(\d+)>/g)].map((m) => m[1]!);

test('/partida crear publica el mensaje con el creador apuntado y recuerda dónde está', async () => {
  const app = setup();
  const created = await partida(app, 'crear');
  const message = created.last();
  assert.equal(message.method, 'reply');
  assert.equal(message.ephemeral, false, 'la partida la ve todo el canal');
  assert.equal(message.embeds[0]!.title, 'PARTIDA #001 · 5 vs 5');
  assert.match(message.embeds[0]!.description!, /faltan \*\*9\*\* jugadores/);
  assert.equal(field(message, /Jugadores/).name, 'Jugadores (1/10)');
  assert.deepEqual(mentions(field(message, /Jugadores/).value), ['1']);
  assert.deepEqual(message.labels, ['Apuntarse', 'Salir', 'Cerrar inscripciones', 'Cancelar partida']);
  assert.match(message.embeds[0]!.footer!.text, /Creada por Jugador 1/);

  const stored = app.ctx.matches.getByNumber('g1', 1)!;
  assert.equal(stored.messageId, created.replyMessage.id);
  assert.equal(stored.channelId, 'canal-1');

  const second = await partida(app, 'crear', { formato: 3 }, '2');
  assert.equal(second.last().embeds[0]!.title, 'PARTIDA #002 · 3 vs 3');
});

test('partida completa de 10: apuntarse, cerrar, sortear, volver a sortear y empezar', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 9);

  // El décimo entra y el mensaje pasa a «completa».
  const tenth = await press(app, 'apuntarse', matchId, '10');
  assert.equal(tenth.last().method, 'update', 'se redibuja el mismo mensaje');
  assert.equal(field(tenth.last(), /Jugadores/).name, 'Jugadores (10/10)');
  assert.match(tenth.last().embeds[0]!.description!, /Partida completa/);
  assert.deepEqual(mentions(field(tenth.last(), /Jugadores/).value), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);

  // El undécimo no cabe: el mensaje se mantiene y él recibe el aviso en privado.
  const extra = await press(app, 'apuntarse', matchId, '11');
  assert.deepEqual(extra.sent.map((s) => s.method), ['update', 'followUp']);
  assert.match(extra.last().embeds[0]!.title!, /Partida completa/);
  assert.equal(extra.last().ephemeral, true);

  const closed = await press(app, 'cerrar', matchId);
  assert.match(closed.last().embeds[0]!.description!, /Inscripciones cerradas/);
  assert.deepEqual(closed.last().labels, ['Sortear equipos', 'Reabrir inscripciones', 'Cancelar partida']);

  const drawn = await press(app, 'sortear', matchId);
  const blue = mentions(field(drawn.last(), /Equipo Azul/).value);
  const red = mentions(field(drawn.last(), /Equipo Rojo/).value);
  assert.equal(blue.length, 5);
  assert.equal(red.length, 5);
  assert.equal(new Set([...blue, ...red]).size, 10, 'nadie repetido ni fuera');
  assert.ok(field(drawn.last(), /Equipo Azul/).inline, 'los equipos van uno al lado del otro');
  assert.match(field(drawn.last(), /Equipo Azul/).value, /^1\. <@\d+>/);
  assert.deepEqual(drawn.last().labels, ['Empezar partida', 'Volver a sortear', 'Reabrir inscripciones', 'Cancelar partida']);

  const rerolls = new Set<string>([blue.join()]);
  for (let i = 0; i < 5; i++) rerolls.add(mentions(field((await press(app, 'sortear', matchId)).last(), /Equipo Azul/).value).join());
  assert.ok(rerolls.size > 1, 'volver a sortear cambia los equipos');

  const started = await press(app, 'empezar', matchId);
  assert.match(started.last().embeds[0]!.description!, /En juego/);
  assert.deepEqual(started.last().labels, ['Cancelar partida']);
  assert.equal(field(started.last(), /Equipo Azul/).value.split('\n').length, 5);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'in_progress');
});

test('solo quien la creó o un administrador puede cerrar, sortear, empezar o cancelar', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 4, 2);
  const intruder = await press(app, 'cerrar', matchId, '3');
  assert.deepEqual(intruder.sent.map((s) => s.method), ['update', 'followUp']);
  assert.match(intruder.last().embeds[0]!.title!, /No puedes hacer eso/);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'open');

  const cancel = await press(app, 'cancelar', matchId, '3');
  assert.match(cancel.last().embeds[0]!.title!, /No puedes hacer eso/);
  assert.deepEqual(cancel.last().buttons, [], 'ni siquiera se le ofrece la confirmación');

  const admin = await press(app, 'cerrar', matchId, { userId: '99', admin: true });
  assert.match(admin.last().embeds[0]!.description!, /Inscripciones cerradas/);
});

test('cerrar con huecos pregunta en privado y ajusta el formato; impar no se puede', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 7);
  const odd = await press(app, 'cerrar', matchId);
  assert.match(odd.last().embeds[0]!.title!, /Número impar/);
  assert.match(odd.last().embeds[0]!.description!, /Hay 7 apuntados/);

  await press(app, 'apuntarse', matchId, '8');
  const ask = await press(app, 'cerrar', matchId);
  assert.deepEqual(ask.sent.map((s) => s.method), ['reply']);
  assert.equal(ask.last().ephemeral, true);
  assert.match(ask.last().embeds[0]!.title!, /con 8 jugadores/);
  assert.deepEqual(ask.last().labels, ['Sí, cerrar como 4 vs 4', 'Seguir esperando']);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'open', 'preguntar no cierra');

  const wait = await press(app, 'nada', matchId);
  assert.match(wait.last().embeds[0]!.title!, /Sin cambios/);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'open');

  const yes = await press(app, 'cerrar-ok', matchId);
  assert.equal(yes.last().method, 'update', 'se sustituye la pregunta privada');
  assert.match(yes.last().embeds[0]!.description!, /4 vs 4/);
  // El mensaje público se actualiza aparte, porque el botón estaba en otro mensaje.
  assert.equal(app.lobby.refreshed.at(-1)!.status, 'closed');
  assert.equal(lobbyView(app.lobby.refreshed.at(-1)!).embeds[0]!.toJSON().title, 'PARTIDA #001 · 4 vs 4');
});

test('cancelar pide confirmación, y al confirmar el mensaje público queda sin botones', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 3);
  const ask = await press(app, 'cancelar', matchId);
  assert.equal(ask.last().ephemeral, true);
  assert.deepEqual(ask.last().labels, ['Sí, cancelar la partida', 'No, dejarla']);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'open');

  const yes = await press(app, 'cancelar-ok', matchId);
  assert.match(yes.last().embeds[0]!.title!, /Partida cancelada/);
  const publicMessage = lobbyView(app.lobby.refreshed.at(-1)!);
  assert.match(publicMessage.embeds[0]!.toJSON().description!, /Cancelada/);
  assert.deepEqual(publicMessage.components, []);

  const twice = await press(app, 'cancelar-ok', matchId);
  assert.match(twice.last().embeds[0]!.title!, /Ya no se puede/);

  // Un botón antiguo de una partida cancelada explica que ya no vale.
  const late = await press(app, 'apuntarse', matchId, '7');
  assert.match(late.last().embeds[0]!.title!, /Inscripciones cerradas/);
});

test('reabrir desde los equipos devuelve la lista y el formato original', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 8);
  await press(app, 'cerrar-ok', matchId);
  await press(app, 'sortear', matchId);
  const reopened = await press(app, 'reabrir', matchId);
  assert.equal(reopened.last().embeds[0]!.title, 'PARTIDA #001 · 5 vs 5');
  assert.equal(field(reopened.last(), /Jugadores/).name, 'Jugadores (8/10)');
  assert.deepEqual(reopened.last().labels, ['Apuntarse', 'Salir', 'Cerrar inscripciones', 'Cancelar partida']);
});

test('salir con el botón, y los avisos de apuntarse dos veces o salir sin estar', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 3);
  const twice = await press(app, 'apuntarse', matchId, '2');
  assert.match(twice.last().embeds[0]!.title!, /Ya estás apuntado/);
  const left = await press(app, 'salir', matchId, '2');
  assert.deepEqual(left.sent.map((s) => s.method), ['update']);
  assert.deepEqual(mentions(field(left.last(), /Jugadores/).value), ['1', '3']);
  const again = await press(app, 'salir', matchId, '2');
  assert.match(again.last().embeds[0]!.title!, /No estabas apuntado/);
});

test('/partida apuntarse y abandonar: responden en privado y actualizan el mensaje público', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 1);
  const join = await partida(app, 'apuntarse', {}, '2');
  assert.equal(join.last().ephemeral, true);
  assert.match(join.last().embeds[0]!.description!, /partida #001/);
  assert.equal(app.lobby.refreshed.at(-1)!.participants.length, 2);

  const leave = await partida(app, 'abandonar', {}, '2');
  assert.match(leave.last().embeds[0]!.title!, /Has salido/);
  assert.equal(app.lobby.refreshed.at(-1)!.participants.length, 1);

  const nothing = await partida(app, 'abandonar', {}, '2');
  assert.match(nothing.last().embeds[0]!.title!, /No hay ninguna partida/);
  assert.equal(app.ctx.matches.get(matchId)!.participants.length, 1);
});

test('/partida abandonar con los equipos hechos reabre la partida y lo explica', async () => {
  const app = setup();
  const { matchId } = await lobby(app, 4, 2);
  await press(app, 'cerrar', matchId);
  await press(app, 'sortear', matchId);
  const leave = await partida(app, 'abandonar', {}, '3');
  assert.match(leave.last().embeds[0]!.description!, /se han vuelto a abrir/);
  assert.equal(app.lobby.refreshed.at(-1)!.status, 'open');
});

test('sin número: vale si solo hay una candidata; con varias pide cuál; inexistente lo dice', async () => {
  const app = setup();
  const none = await partida(app, 'apuntarse', {}, '5');
  assert.match(none.last().embeds[0]!.title!, /No hay ninguna partida/);

  await partida(app, 'crear', {}, '1');
  await partida(app, 'crear', {}, '2');
  const which = await partida(app, 'apuntarse', {}, '5');
  assert.match(which.last().embeds[0]!.title!, /Hay varias partidas/);
  assert.match(which.last().embeds[0]!.description!, /#001, #002/);

  const second = await partida(app, 'apuntarse', { numero: 2 }, '5');
  assert.match(second.last().embeds[0]!.description!, /partida #002/);
  const missing = await partida(app, 'apuntarse', { numero: 9 }, '6');
  assert.match(missing.last().embeds[0]!.title!, /Partida no encontrada/);

  const other = await partida(app, 'apuntarse', { numero: 1 }, '5');
  assert.match(other.last().embeds[0]!.title!, /Ya estás en otra partida/);
  assert.match(other.last().embeds[0]!.description!, /#002/);
});

test('/partida ver vuelve a publicar la partida y retira el mensaje antiguo', async () => {
  const app = setup();
  const { matchId, created } = await lobby(app, 2);
  const shown = await partida(app, 'ver');
  assert.equal(shown.last().ephemeral, false);
  assert.equal(field(shown.last(), /Jugadores/).name, 'Jugadores (2/10)');
  assert.equal(app.ctx.matches.get(matchId)!.messageId, shown.replyMessage.id, 'el mensaje nuevo pasa a ser el de la partida');
  assert.deepEqual(app.lobby.retired, [{ messageId: created.replyMessage.id, number: 1 }]);

  // Si alguien pulsa en una copia antigua, se actualiza esa copia y también la vigente.
  const before = app.lobby.refreshed.length;
  await press(app, 'apuntarse', matchId, { userId: '3', messageId: created.replyMessage.id });
  assert.equal(app.lobby.refreshed.length, before + 1);
  await press(app, 'apuntarse', matchId, { userId: '4', messageId: shown.replyMessage.id });
  assert.equal(app.lobby.refreshed.length, before + 1, 'pulsando en la vigente no hace falta');
});

test('/partida lista enseña solo las partidas en marcha, con su estado', async () => {
  const app = setup();
  const empty = await partida(app, 'lista');
  assert.match(empty.last().embeds[0]!.title!, /No hay partidas en marcha/);

  const { matchId } = await lobby(app, 2, 1);
  await partida(app, 'crear', { formato: 3 }, '5');
  const third = await partida(app, 'crear', {}, '6');
  await press(app, 'cancelar-ok', Number(third.last().buttons[0]!.split(':')[2]), '6');
  await press(app, 'cerrar', matchId);

  const list = await partida(app, 'lista');
  assert.equal(list.last().ephemeral, true);
  const lines = list.last().embeds[0]!.description!.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /\*\*#001\*\* · 1 vs 1 · 🔒 Inscripciones cerradas · 2 jugadores/);
  assert.match(lines[1]!, /\*\*#002\*\* · 3 vs 3 · 🟢 Inscripciones abiertas · 1\/6 jugadores/);
  assert.match(lines[0]!, /discord\.com\/channels\/g1\/canal-1\//);
});

test('el Riot ID vinculado aparece junto al jugador, con el formato de Discord escapado', async () => {
  const app = setup({ accounts: [{ puuid: 'p', gameName: 'x_Miki_x', tagLine: 'EUW', platform: 'euw1', iconId: 5 }] });
  const start = fake('command', 'vincular', { riot_id: 'x_Miki_x#EUW' });
  await handleInteraction(start.interaction, app.ctx, app.registry);
  app.riot.accounts[0]!.iconId = Number(/profileicon\/(\d+)\.png/.exec(start.last().embeds[0]!.thumbnail!.url)![1]);
  await run(app, 'button', 'vincular:confirmar');

  const created = await partida(app, 'crear');
  assert.equal(field(created.last(), /Jugadores/).value, '1. <@1> · x\\_Miki\\_x#EUW');
});

test('diez jugadores pulsando «Apuntarse» a la vez en un 3 vs 3: entran cinco y nadie dos veces', async () => {
  const app = setup();
  const created = await partida(app, 'crear', { formato: 3 });
  const matchId = Number(created.last().buttons[0]!.split(':')[2]);
  const clicks = await Promise.all(Array.from({ length: 10 }, (_, n) => press(app, 'apuntarse', matchId, String(n + 2))));
  const match = app.ctx.matches.get(matchId)!;
  assert.equal(match.participants.length, 6);
  assert.equal(new Set(match.participants.map((p) => p.discordId)).size, 6);
  assert.equal(clicks.filter((c) => c.last().method === 'followUp').length, 5, 'los que no caben reciben su aviso');
});

test('un botón de una partida que no existe responde sin romper', async () => {
  const app = setup();
  for (const action of ['apuntarse', 'cerrar', 'cancelar', 'cancelar-ok']) {
    const i = await press(app, action, 999);
    assert.match(i.last().embeds[0]!.title!, /Partida no encontrada/, action);
  }
});

test('/partida fuera de un servidor', async () => {
  const app = setup();
  const dm = await partida(app, 'crear', {}, { guildId: null });
  assert.match(dm.last().embeds[0]!.title!, /Solo en servidores/);
});

test('/ayuda lista cada subcomando de /partida', async () => {
  const app = setup();
  const help = await run(app, 'command', 'ayuda');
  for (const sub of ['crear', 'apuntarse', 'abandonar', 'ver', 'lista']) assert.ok(help.last().embeds[0]!.description!.includes(`/partida ${sub}`), sub);
  assert.equal(matchTag(7), '#007');
});
