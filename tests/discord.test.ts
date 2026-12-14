// Pruebas de la capa de Discord con interacciones simuladas: se recorre el mismo camino que
// en Discord (router → comando o botón → dominio → vista), sin conectarse a ningún sitio.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Interaction } from 'discord.js';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config/env.ts';
import { BUTTONS, buildRegistry, COMMANDS } from '../src/discord/commands/index.ts';
import { handleInteraction } from '../src/discord/router.ts';
import type { Command } from '../src/discord/types.ts';
import { formatRank, formatRanks, legalNotice } from '../src/discord/ui.ts';
import { silentLogger } from '../src/logger.ts';
import { DataDragon } from '../src/riot/ddragon.ts';
import { fakeRiot, testDb, type FakeRiotAccount } from './helpers.ts';

const MIKI: FakeRiotAccount = { puuid: 'puuid-miki', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', iconId: 5, ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }] };

type Sent = { method: string; embeds: { title?: string; description?: string; fields?: { name: string; value: string }[]; thumbnail?: { url: string }; footer?: { text: string } }[]; buttons: string[]; ephemeral: boolean };

function setup(withRiot = true) {
  const riot = fakeRiot([{ ...MIKI }]);
  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678', BOT_NAME: 'Bot de prueba' });
  // Las esperas del bot no duran nada en las pruebas; `waits.onSleep` permite simular lo que pasa mientras espera.
  const waits = { slept: [] as number[], onSleep: (_ms: number) => {} };
  const sleep = async (ms: number) => {
    waits.slept.push(ms);
    waits.onSleep(ms);
  };
  const app = buildApp(config, silentLogger, { db: testDb(), riot: withRiot ? riot.gateway : null, ddragon: new DataDragon(async () => ['17.1.1']), sleep });
  return { ...app, riot, waits };
}

/** Interacción simulada: guarda todo lo que el bot «envía» para poder comprobarlo. */
function fake(kind: 'command' | 'button', name: string, options: Record<string, unknown> = {}, userId = '1') {
  const sent: Sent[] = [];
  const record = (method: string) => async (payload: any = {}) => {
    if (method === 'deferReply' || method === 'deferUpdate') state.deferred = true;
    else if (method === 'reply' || method === 'update') state.replied = true;
    sent.push({
      method,
      embeds: (payload.embeds ?? []).map((e: any) => e.toJSON()),
      buttons: (payload.components ?? []).flatMap((row: any) => row.toJSON().components.map((c: any) => c.custom_id)),
      ephemeral: payload.flags === 64,
    });
  };
  const state = {
    deferred: false,
    replied: false,
    type: kind === 'command' ? 2 : 3,
    commandName: name,
    customId: name,
    guildId: 'g1',
    member: null,
    user: { id: userId, displayName: 'Jugador ' + userId, displayAvatarURL: () => 'https://cdn.discordapp.com/avatar.png' },
    isChatInputCommand: () => kind === 'command',
    isButton: () => kind === 'button',
    isRepliable: () => true,
    options: {
      getString: (key: string) => (options[key] as string | undefined) ?? null,
      getUser: (key: string) => (options[key] as object | undefined) ?? null,
    },
    deferReply: record('deferReply'),
    deferUpdate: record('deferUpdate'),
    reply: record('reply'),
    editReply: record('editReply'),
    followUp: record('followUp'),
    update: record('update'),
  };
  return { interaction: state as unknown as Interaction, sent, last: () => sent.at(-1)! };
}

test('los comandos tienen definiciones válidas para Discord y nombres únicos', () => {
  const names = COMMANDS.map((c) => c.data.toJSON().name);
  assert.deepEqual(names, ['vincular', 'desvincular', 'perfil', 'ayuda']);
  assert.equal(new Set(names).size, names.length);
  for (const command of COMMANDS) {
    const json = command.data.toJSON();
    assert.match(json.name, /^[a-z0-9_-]{1,32}$/);
    assert.ok(json.description.length >= 1 && json.description.length <= 100, json.name);
  }
  const region = COMMANDS[0]!.data.toJSON().options?.find((o) => o.name === 'region') as { choices?: unknown[] };
  assert.ok(region.choices && region.choices.length <= 25);
  assert.equal(new Set(BUTTONS.map((b) => b.scope)).size, BUTTONS.length);
});

test('un comando o un ámbito de botones repetido se detecta al arrancar', () => {
  assert.throws(() => buildRegistry([COMMANDS[0]!, COMMANDS[0]!], []), /repetido/);
  assert.throws(() => buildRegistry([], [BUTTONS[0]!, BUTTONS[0]!]), /repetido/);
});

test('/ayuda lista todos los comandos y lleva el aviso legal de Riot', async () => {
  const { ctx, registry } = setup();
  const i = fake('command', 'ayuda');
  await handleInteraction(i.interaction, ctx, registry);
  const embed = i.last().embeds[0]!;
  assert.equal(i.last().ephemeral, true);
  for (const command of COMMANDS) assert.ok(embed.description?.includes('/' + command.data.name), command.data.name);
  assert.equal(embed.footer?.text, legalNotice('Bot de prueba'));
  assert.match(embed.footer!.text, /isn't endorsed by Riot Games/);
});

test('/vincular: si Riot tarda en ver el icono nuevo, el bot espera y vincula solo, sin más pulsaciones', async () => {
  const { ctx, registry, riot, waits } = setup();
  const start = fake('command', 'vincular', { riot_id: 'Miki#EUW' });
  await handleInteraction(start.interaction, ctx, registry);
  const iconId = Number(/profileicon\/(\d+)\.png/.exec(start.last().embeds[0]!.thumbnail!.url)![1]);

  // El jugador ya ha cambiado el icono, pero Riot no lo enseña hasta la tercera espera.
  waits.onSleep = () => {
    if (waits.slept.length === 3) riot.accounts[0]!.iconId = iconId;
  };
  const press = fake('button', 'vincular:confirmar');
  await handleInteraction(press.interaction, ctx, registry);

  assert.deepEqual(press.sent.map((s) => s.method), ['deferUpdate', 'editReply', 'editReply']);
  assert.match(press.sent[1]!.embeds[0]!.title!, /Comprobando Miki#EUW/);
  assert.deepEqual(press.sent[1]!.buttons, [], 'mientras comprueba no hay nada que pulsar');
  assert.match(press.last().embeds[0]!.title!, /Cuenta vinculada/);
  assert.deepEqual(waits.slept, [3_000, 5_000, 7_000]);
  assert.equal(ctx.linking.getAccount('1')?.puuid, 'puuid-miki');
});

test('/vincular: con el icono ya visible en Riot, vincula al instante sin mensaje de espera', async () => {
  const { ctx, registry, riot, waits } = setup();
  const start = fake('command', 'vincular', { riot_id: 'Miki#EUW' });
  await handleInteraction(start.interaction, ctx, registry);
  riot.accounts[0]!.iconId = Number(/profileicon\/(\d+)\.png/.exec(start.last().embeds[0]!.thumbnail!.url)![1]);
  const press = fake('button', 'vincular:confirmar');
  await handleInteraction(press.interaction, ctx, registry);
  assert.deepEqual(press.sent.map((s) => s.method), ['deferUpdate', 'editReply']);
  assert.match(press.last().embeds[0]!.title!, /Cuenta vinculada/);
  assert.deepEqual(waits.slept, []);
});

test('/vincular de principio a fin: reto con icono, aviso si no cambia, vinculación al cambiarlo', async () => {
  const { ctx, registry, riot, waits } = setup();

  const start = fake('command', 'vincular', { riot_id: 'miki#euw' });
  await handleInteraction(start.interaction, ctx, registry);
  assert.deepEqual(start.sent.map((s) => s.method), ['deferReply', 'editReply']);
  assert.equal(start.sent[0]!.ephemeral, true, 'el reto solo lo ve quien lo pide');
  assert.deepEqual(start.last().buttons, ['vincular:confirmar', 'vincular:cancelar']);
  const challengeEmbed = start.last().embeds[0]!;
  assert.match(challengeEmbed.title!, /Miki#EUW \(EUW\)/);
  const iconId = Number(/profileicon\/(\d+)\.png/.exec(challengeEmbed.thumbnail!.url)![1]);
  assert.notEqual(iconId, 5);
  assert.match(challengeEmbed.thumbnail!.url, /17\.1\.1/);

  // Pulsa sin haber cambiado el icono: el bot espera los 90 s y, al no verlo, devuelve el reto con aviso y botones.
  const early = fake('button', 'vincular:confirmar');
  await handleInteraction(early.interaction, ctx, registry);
  assert.deepEqual(early.sent.map((s) => s.method), ['deferUpdate', 'editReply', 'editReply']);
  assert.equal(waits.slept.reduce((a, b) => a + b, 0), 90_000);
  assert.match(early.last().embeds[0]!.description!, /sigue enseñando otro icono/);
  assert.deepEqual(early.last().buttons, ['vincular:confirmar', 'vincular:cancelar']);
  assert.equal(ctx.linking.getAccount('1'), null);

  // Cambia el icono y pulsa: vinculado, sin botones.
  riot.accounts[0]!.iconId = iconId;
  const done = fake('button', 'vincular:confirmar');
  await handleInteraction(done.interaction, ctx, registry);
  assert.match(done.last().embeds[0]!.title!, /Cuenta vinculada/);
  assert.deepEqual(done.last().buttons, []);
  assert.ok(done.last().embeds[0]!.fields!.some((f) => f.value.includes('Oro II')));
  assert.equal(ctx.linking.getAccount('1')?.puuid, 'puuid-miki');

  // Un botón antiguo pulsado otra vez no rompe nada: enseña la cuenta ya vinculada.
  const stale = fake('button', 'vincular:confirmar');
  await handleInteraction(stale.interaction, ctx, registry);
  assert.match(stale.last().embeds[0]!.title!, /Cuenta vinculada/);
});

test('/vincular explica cada error con un mensaje propio', async () => {
  const { ctx, registry } = setup();
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ riot_id: 'sin-almohadilla' }, /Riot ID no válido/],
    [{ riot_id: 'Nadie#XXX' }, /No encuentro ese Riot ID/],
    [{ riot_id: 'Miki#EUW', region: 'na1' }, /Sin League of Legends en esa región/],
  ];
  for (const [options, title] of cases) {
    const i = fake('command', 'vincular', options);
    await handleInteraction(i.interaction, ctx, registry);
    assert.match(i.last().embeds[0]!.title!, title);
    assert.deepEqual(i.last().buttons, []);
  }
});

test('sin clave de Riot, /vincular avisa y el resto de comandos funciona', async () => {
  const { ctx, registry } = setup(false);
  const link = fake('command', 'vincular', { riot_id: 'Miki#EUW' });
  await handleInteraction(link.interaction, ctx, registry);
  assert.match(link.last().embeds[0]!.title!, /Vinculación desactivada/);

  const profile = fake('command', 'perfil');
  await handleInteraction(profile.interaction, ctx, registry);
  assert.match(profile.last().embeds[0]!.title!, /Perfil de Jugador 1/);
});

test('cancelar el reto lo borra', async () => {
  const { ctx, registry } = setup();
  await handleInteraction(fake('command', 'vincular', { riot_id: 'Miki#EUW' }).interaction, ctx, registry);
  const cancel = fake('button', 'vincular:cancelar');
  await handleInteraction(cancel.interaction, ctx, registry);
  assert.match(cancel.last().embeds[0]!.title!, /cancelada/);
  const late = fake('button', 'vincular:confirmar');
  await handleInteraction(late.interaction, ctx, registry);
  assert.match(late.last().embeds[0]!.title!, /No hay nada que confirmar/);
});

async function link(app: ReturnType<typeof setup>, userId = '1') {
  const start = fake('command', 'vincular', { riot_id: 'Miki#EUW' }, userId);
  await handleInteraction(start.interaction, app.ctx, app.registry);
  app.riot.accounts[0]!.iconId = Number(/profileicon\/(\d+)\.png/.exec(start.last().embeds[0]!.thumbnail!.url)![1]);
  await handleInteraction(fake('button', 'vincular:confirmar', {}, userId).interaction, app.ctx, app.registry);
  assert.ok(app.ctx.linking.getAccount(userId));
}

test('/desvincular pide confirmación antes de actuar', async () => {
  const app = setup();
  const { ctx, registry } = app;

  const none = fake('command', 'desvincular');
  await handleInteraction(none.interaction, ctx, registry);
  assert.match(none.last().embeds[0]!.title!, /No tienes ninguna cuenta vinculada/);

  await link(app);
  const ask = fake('command', 'desvincular');
  await handleInteraction(ask.interaction, ctx, registry);
  assert.equal(ask.last().ephemeral, true);
  assert.deepEqual(ask.last().buttons, ['desvincular:si', 'desvincular:no']);
  assert.ok(ctx.linking.getAccount('1'), 'pedirlo no desvincula');

  const no = fake('button', 'desvincular:no');
  await handleInteraction(no.interaction, ctx, registry);
  assert.ok(ctx.linking.getAccount('1'));

  const yes = fake('button', 'desvincular:si');
  await handleInteraction(yes.interaction, ctx, registry);
  assert.match(yes.last().embeds[0]!.title!, /Cuenta desvinculada/);
  assert.equal(ctx.linking.getAccount('1'), null);

  const twice = fake('button', 'desvincular:si');
  await handleInteraction(twice.interaction, ctx, registry);
  assert.match(twice.last().embeds[0]!.title!, /No tienes ninguna cuenta vinculada/);
});

test('/perfil separa League of Legends de la comunidad, propio y ajeno', async () => {
  const app = setup();
  const { ctx, registry } = app;
  await link(app);

  const mine = fake('command', 'perfil');
  await handleInteraction(mine.interaction, ctx, registry);
  assert.equal(mine.sent[0]!.ephemeral, false, 'el perfil es público');
  const fields = mine.last().embeds[0]!.fields!;
  assert.deepEqual(fields.map((f) => f.name), ['League of Legends', 'Comunidad']);
  assert.match(fields[0]!.value, /Miki#EUW/);
  assert.match(fields[0]!.value, /Solo\/Dúo:\*\* Oro II · 40 PL/);

  const other = { id: '2', displayName: 'Otra persona', displayAvatarURL: () => 'https://cdn.discordapp.com/otro.png' };
  const theirs = fake('command', 'perfil', { usuario: other });
  await handleInteraction(theirs.interaction, ctx, registry);
  assert.match(theirs.last().embeds[0]!.title!, /Perfil de Otra persona/);
  assert.equal(theirs.last().embeds[0]!.fields![0]!.value, 'Sin cuenta vinculada.');
});

test('varios usuarios a la vez: cada uno con su reto y sin cruzarse', async () => {
  const riot = fakeRiot(Array.from({ length: 10 }, (_, n) => ({ puuid: `p${n}`, gameName: `Jugador${n}`, tagLine: 'EUW', platform: 'euw1' as const, iconId: 5 })));
  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678' });
  const { ctx, registry } = buildApp(config, silentLogger, { db: testDb(), riot: riot.gateway, ddragon: new DataDragon(async () => ['17.1.1']) });

  const starts = Array.from({ length: 10 }, (_, n) => fake('command', 'vincular', { riot_id: `Jugador${n}#EUW` }, String(100 + n)));
  await Promise.all(starts.map((s) => handleInteraction(s.interaction, ctx, registry)));
  starts.forEach((s, n) => (riot.accounts[n]!.iconId = Number(/profileicon\/(\d+)\.png/.exec(s.last().embeds[0]!.thumbnail!.url)![1])));
  await Promise.all(starts.map((_, n) => handleInteraction(fake('button', 'vincular:confirmar', {}, String(100 + n)).interaction, ctx, registry)));

  for (let n = 0; n < 10; n++) assert.equal(ctx.linking.getAccount(String(100 + n))?.puuid, `p${n}`);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM riot_accounts WHERE unlinked_at IS NULL').get()!.n, 10);
});

test('un comando o botón desconocido responde sin romper', async () => {
  const { ctx, registry } = setup();
  const command = fake('command', 'no-existe');
  await handleInteraction(command.interaction, ctx, registry);
  assert.match(command.last().embeds[0]!.title!, /Comando desconocido/);
  const button = fake('button', 'antiguo:accion');
  await handleInteraction(button.interaction, ctx, registry);
  assert.match(button.last().embeds[0]!.title!, /Botón caducado/);
});

test('si un comando lanza un error, el usuario recibe un aviso y el bot sigue', async () => {
  const { ctx } = setup();
  const boom = (afterDefer: boolean): Command => ({
    data: COMMANDS[3]!.data,
    async execute(interaction) {
      if (afterDefer) await interaction.deferReply();
      throw new Error('fallo inesperado');
    },
  });
  const direct = fake('command', 'ayuda');
  await handleInteraction(direct.interaction, ctx, buildRegistry([boom(false)], []));
  assert.equal(direct.last().method, 'reply');
  assert.match(direct.last().embeds[0]!.title!, /Algo ha fallado/);
  assert.equal(direct.last().ephemeral, true);

  const deferred = fake('command', 'ayuda');
  await handleInteraction(deferred.interaction, ctx, buildRegistry([boom(true)], []));
  assert.equal(deferred.last().method, 'followUp', 'tras un defer no se puede usar reply');
});

test('formato de la clasificación', () => {
  assert.equal(formatRank({ queue: 'RANKED_SOLO_5x5', tier: 'EMERALD', division: 'IV', lp: 7, wins: 1, losses: 1 }), 'Esmeralda IV · 7 PL');
  assert.equal(formatRank({ queue: 'RANKED_SOLO_5x5', tier: 'MASTER', division: 'I', lp: 312, wins: 1, losses: 1 }), 'Maestro · 312 PL');
  assert.equal(formatRanks([]), 'Sin clasificar');
  const both = formatRanks([
    { queue: 'RANKED_FLEX_SR', tier: 'SILVER', division: 'I', lp: 0, wins: 1, losses: 1 },
    { queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 1, losses: 1 },
    { queue: 'RANKED_TFT', tier: 'GOLD', division: 'II', lp: 40, wins: 1, losses: 1 },
  ]);
  assert.equal(both, '**Solo/Dúo:** Oro II · 40 PL\n**Flexible:** Plata I · 0 PL');
});
