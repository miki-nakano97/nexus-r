// Fase 4 con Discord simulado: resultado con botones, /perfil, /ranking, /historial y /admin.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMMANDS } from '../src/discord/commands/index.ts';
import { PENDING_MINUTES, PendingActions } from '../src/discord/pending-actions.ts';
import { lobbyView } from '../src/discord/views/match-views.ts';
import { field, mentions, partida, played, playing, press, run, setup, type App, type FakeOptions } from './discord-helpers.ts';

const ADMIN: FakeOptions = { userId: '99', admin: true };
const gana = (app: App, matchId: number, winner: 'blue' | 'red', who: string | FakeOptions) => run(app, 'button', `partida:gana:${matchId}:${winner}`, {}, who);
const admin = (app: App, sub: string, options: Record<string, unknown> = {}, who: string | FakeOptions = ADMIN) => run(app, 'command', 'admin', { _sub: sub, ...options }, who);
const user = (id: string) => ({ id, displayName: 'Jugador ' + id, displayAvatarURL: () => 'https://cdn.discordapp.com/avatar.png' });
const token = (sent: { buttons: string[] }) => sent.buttons[0]!.split(':')[2]!;
const description = (i: { last(): { embeds: { description?: string }[] } }) => i.last().embeds[0]!.description!;
const title = (i: { last(): { embeds: { title?: string }[] } }) => i.last().embeds[0]!.title!;

test('resultado: lo indica un jugador, un compañero no basta, y lo cierra el otro equipo', async () => {
  const app = setup();
  const { matchId, blue, red } = await playing(app, 4);

  const proposed = await gana(app, matchId, 'blue', blue[0]!);
  assert.deepEqual(proposed.sent.map((s) => s.method), ['update'], 'se redibuja el mensaje de la partida');
  assert.match(description(proposed), new RegExp(`<@${blue[0]}> indica que \\*\\*ganó el Equipo Azul\\*\\*`));
  assert.match(description(proposed), /Falta que lo confirme un jugador del Equipo Rojo\./);
  assert.deepEqual(proposed.last().labels, ['Confirmar resultado', 'No es correcto']);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'awaiting_result');

  const mate = await press(app, 'confirmar', matchId, blue[1]!);
  assert.match(description(mate), /Falta que lo confirme un jugador del Equipo Rojo\./);
  assert.deepEqual(mentions(description(mate).split('Confirmado por:')[1]!), [blue[0], blue[1]]);

  const rival = await press(app, 'confirmar', matchId, red[0]!);
  assert.match(description(rival), /🏁 Finalizada · 🏆 \*\*Ganó el Equipo Azul\*\*\n(⏱️ \d+ min · )?Terminó <t:\d+:R>$/);
  assert.equal(field(rival.last(), /Equipo Azul/).name, '🔵 Equipo Azul 🏆');
  assert.equal(field(rival.last(), /Equipo Rojo/).name, '🔴 Equipo Rojo');
  assert.deepEqual(rival.last().buttons, [], 'una partida terminada no tiene botones');
  assert.equal(rival.last().embeds[0]!.footer!.text, 'Creada por Jugador 1');
});

test('resultado: quien no juega no puede, confirmar dos veces avisa y un clic tardío no cambia nada', async () => {
  const app = setup();
  const { matchId, blue, red } = await playing(app, 2);

  const outsider = await gana(app, matchId, 'blue', '50');
  assert.deepEqual(outsider.sent.map((s) => s.method), ['update', 'followUp']);
  assert.match(title(outsider), /No juegas esta partida/);
  assert.equal(outsider.last().ephemeral, true);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'in_progress');

  await gana(app, matchId, 'red', red[0]!);
  const twice = await press(app, 'confirmar', matchId, red[0]!);
  assert.match(title(twice), /Ya lo habías confirmado/);
  const other = await gana(app, matchId, 'blue', blue[0]!);
  assert.match(title(other), /Ya no se puede/, 'ya hay un resultado propuesto');

  await press(app, 'confirmar', matchId, blue[0]!);
  for (const late of [await press(app, 'confirmar', matchId, blue[0]!), await press(app, 'rechazar', matchId, blue[0]!), await gana(app, matchId, 'blue', blue[0]!)]) {
    assert.match(title(late), /Ya no se puede/);
    assert.match(late.sent[0]!.embeds[0]!.description!, /Ganó el Equipo Rojo/, 'el mensaje sigue enseñando el resultado bueno');
  }
  assert.equal(app.ctx.matches.get(matchId)!.winner, 'red');
});

test('resultado: «No es correcto» devuelve la partida a en juego y avisa de quién discrepa', async () => {
  const app = setup();
  const { matchId, blue, red } = await playing(app, 2);
  await gana(app, matchId, 'blue', blue[0]!);
  const rejected = await press(app, 'rechazar', matchId, red[0]!);
  assert.match(description(rejected), /En juego/);
  assert.match(description(rejected), new RegExp(`<@${red[0]}> no está de acuerdo con que ganara el Equipo Azul`));
  assert.match(description(rejected), /\/admin resultado/);
  assert.deepEqual(rejected.last().labels, ['🔵 Ganó el Azul', '🔴 Ganó el Rojo', 'Cancelar partida']);

  await gana(app, matchId, 'red', red[0]!);
  const done = await press(app, 'confirmar', matchId, blue[0]!);
  assert.match(description(done), /Ganó el Equipo Rojo/);
});

test('resultado: un administrador que no juega lo confirma él solo', async () => {
  const app = setup();
  const { matchId, blue } = await playing(app, 4);
  await gana(app, matchId, 'blue', blue[0]!);
  const done = await press(app, 'confirmar', matchId, ADMIN);
  assert.match(description(done), /Ganó el Equipo Azul\*\* · resultado fijado por un administrador/);
  const log = await admin(app, 'registro', { numero: 1 });
  assert.match(description(log), /<@99> fijó el resultado · Equipo Azul/);
});

test('/perfil enseña las estadísticas de la comunidad aparte de las de League of Legends', async () => {
  const app = setup();
  const before = await run(app, 'command', 'perfil', {}, '1');
  assert.match(field(before.last(), /Comunidad/).value, /Todavía no ha jugado ninguna partida/);

  const first = await played(app, 2, 'blue');
  await played(app, 2, 'blue');
  // Las dos las gana el azul; el jugador 1 puede haber caído en cualquiera de los dos equipos cada vez.
  const mine = app.ctx.stats.player('g1', '1');
  assert.equal(mine.played, 2);

  const profile = await run(app, 'command', 'perfil', {}, '1');
  const community = field(profile.last(), /Comunidad/).value;
  assert.match(community, new RegExp(`\\*\\*Partidas:\\*\\* 2 · \\*\\*Victorias:\\*\\* ${mine.wins} · \\*\\*Derrotas:\\*\\* ${mine.losses}`));
  assert.match(community, new RegExp(`\\*\\*Porcentaje de victorias:\\*\\* ${Math.round((mine.wins / 2) * 100)} %`));
  assert.match(community, /\*\*Racha:\*\* \d (victoria|derrota)/);
  assert.match(community, /\*\*Últimas:\*\* (✅|❌) (✅|❌)$/m);
  assert.match(community, /\*\*Puesto:\*\* \d\.º de \d+ \(por victorias\)/);
  assert.match(field(profile.last(), /League of Legends/).value, /Sin cuenta vinculada/, 'el bloque de Riot no se mezcla');
  assert.match(profile.last().embeds[0]!.footer!.text, /solo cuentan partidas organizadas con este bot/);

  const winner = await run(app, 'command', 'perfil', { usuario: user(first.blue[0]!) }, '1');
  assert.match(field(winner.last(), /Comunidad/).value, /\*\*Victorias:\*\* [12]/);
  const stranger = await run(app, 'command', 'perfil', { usuario: user('77') }, '1');
  assert.match(field(stranger.last(), /Comunidad/).value, /Todavía no ha jugado/);
});

test('/ranking: vacío, por victorias con medallas y por porcentaje con su mínimo', async () => {
  const app = setup();
  const empty = await run(app, 'command', 'ranking');
  assert.match(title(empty), /Ranking vacío/);

  const first = await played(app, 4, 'blue');
  const ranking = await run(app, 'command', 'ranking');
  assert.equal(ranking.last().ephemeral, false);
  assert.equal(title(ranking), 'Ranking de la comunidad · por victorias');
  const lines = description(ranking).split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0]!, /^🥇 <@\d+> · \*\*1\*\* V · 0 D · 100 %$/);
  assert.match(lines[1]!, /^🥈 /);
  assert.match(lines[3]!, /^\*\*4\.\*\* <@\d+> · \*\*0\*\* V · 1 D · 0 %$/);
  assert.deepEqual(mentions(lines.slice(0, 2).join()).sort(), [...first.blue].sort(), 'arriba, los que ganaron');
  assert.match(ranking.last().embeds[0]!.footer!.text, /4 jugadores\. .*No es una clasificación de League of Legends/);

  const rate = await run(app, 'command', 'ranking', { orden: 'winrate' });
  assert.match(description(rate), /Nadie ha jugado todavía 3 partidas/);
  await played(app, 4, 'red');
  await played(app, 4, 'red');
  const rate3 = await run(app, 'command', 'ranking', { orden: 'winrate' });
  assert.equal(title(rate3), 'Ranking de la comunidad · por porcentaje de victorias');
  assert.match(rate3.last().embeds[0]!.footer!.text, /Mínimo 3 partidas/);
  const played3 = await run(app, 'command', 'ranking', { orden: 'played', pagina: 9 });
  assert.equal(description(played3).split('\n').length, 4, 'una página que no existe enseña la última');
});

test('/historial: de la comunidad y de un jugador', async () => {
  const app = setup();
  const empty = await run(app, 'command', 'historial');
  assert.match(description(empty), /Todavía no hay ninguna partida terminada/);

  const first = await played(app, 2, 'blue');
  const second = await played(app, 2, 'red');
  const all = await run(app, 'command', 'historial');
  assert.equal(title(all), 'Historial de partidas');
  const lines = description(all).split('\n');
  assert.match(lines[0]!, /^\*\*#002\*\* · 1 vs 1 · 🏆 🔴 Equipo Rojo · <t:\d+:d>$/);
  assert.match(lines[1]!, /^\*\*#001\*\* · 1 vs 1 · 🏆 🔵 Equipo Azul · <t:\d+:d>$/);
  assert.match(all.last().embeds[0]!.footer!.text, /^2 partidas\./);

  const who = first.blue[0]!;
  const mine = await run(app, 'command', 'historial', { usuario: user(who) });
  assert.equal(title(mine), `Historial de Jugador ${who}`);
  const own = description(mine).split('\n');
  assert.match(own[1]!, /^✅ Victoria · \*\*#001\*\* · 1 vs 1 · 🔵 Equipo Azul · <t:\d+:d>$/);
  assert.match(own[0]!, second.red[0] === who ? /^✅ Victoria · \*\*#002\*\*.*🔴 Equipo Rojo/ : /^❌ Derrota · \*\*#002\*\*.*🔵 Equipo Azul/);
  const nobody = await run(app, 'command', 'historial', { usuario: user('77') });
  assert.match(description(nobody), /Todavía no ha terminado ninguna partida/);
});

test('/partida ver de una partida terminada la enseña en privado y no mueve su mensaje', async () => {
  const app = setup();
  const { matchId } = await played(app, 2, 'blue');
  const messageId = app.ctx.matches.get(matchId)!.messageId;
  const shown = await partida(app, 'ver', { numero: 1 }, '40');
  assert.equal(shown.last().ephemeral, true);
  assert.match(description(shown), /Ganó el Equipo Azul/);
  assert.deepEqual(shown.last().buttons, []);
  assert.equal(app.ctx.matches.get(matchId)!.messageId, messageId);
  assert.deepEqual(app.lobby.retired, []);
});

test('/admin solo con el permiso «Gestionar servidor», también al confirmar', async () => {
  const app = setup();
  await played(app, 2, 'blue');
  for (const sub of ['resultado', 'anular', 'registro']) {
    const denied = await admin(app, sub, { numero: 1, ganador: 'red', motivo: 'x' }, '1');
    assert.match(title(denied), /Solo para administradores/, sub);
    assert.equal(denied.last().ephemeral, true);
  }
  const definition = COMMANDS.find((c) => c.data.name === 'admin')!.data.toJSON();
  assert.equal(definition.default_member_permissions, String(1n << 5n), 'Discord lo esconde a quien no puede gestionar el servidor');

  // Pierde el permiso entre la pregunta y el «Sí».
  const ask = await admin(app, 'resultado', { numero: 1, ganador: 'red', motivo: 'x' });
  const late = await run(app, 'button', `admin:ok:${token(ask.last())}`, {}, { userId: '99', admin: false });
  assert.match(title(late), /No puedes hacer eso/);
  assert.equal(app.ctx.matches.getByNumber('g1', 1)!.winner, 'blue');
});

test('/admin resultado: corrige con confirmación, cambia las estadísticas y lo deja en el registro', async () => {
  const app = setup();
  const { matchId, blue, red } = await played(app, 2, 'blue');
  assert.equal(app.ctx.stats.player('g1', blue[0]!).wins, 1);

  const same = await admin(app, 'resultado', { numero: 1, ganador: 'blue', motivo: 'x' });
  assert.match(description(same), /ya tiene ese resultado/);
  assert.deepEqual(same.last().buttons, []);

  const ask = await admin(app, 'resultado', { numero: 1, ganador: 'red', motivo: 'Se apuntó *al revés*' });
  assert.equal(ask.last().ephemeral, true);
  assert.match(title(ask), /¿Corregir el resultado de la partida #001\?/);
  assert.match(description(ask), /ganó el 🔵 Equipo Azul\. Pasará a \*\*🔴 Equipo Rojo\*\*/);
  assert.match(description(ask), /\*\*Motivo:\*\* Se apuntó \\\*al revés\\\*/);
  assert.deepEqual(ask.last().labels, ['Sí, corregir el resultado', 'No, dejarlo como está']);
  assert.equal(app.ctx.matches.get(matchId)!.winner, 'blue', 'preguntar no cambia nada');

  const before = app.lobby.refreshed.length;
  const done = await run(app, 'button', `admin:ok:${token(ask.last())}`, {}, ADMIN);
  assert.equal(done.last().method, 'update');
  assert.match(title(done), /Resultado guardado/);
  assert.equal(app.lobby.refreshed.length, before + 1, 'el mensaje público de la partida se actualiza');
  assert.match(lobbyView(app.lobby.refreshed.at(-1)!).embeds[0]!.toJSON().description!, /Ganó el Equipo Rojo\*\* · resultado fijado por un administrador/);
  assert.deepEqual([app.ctx.stats.player('g1', blue[0]!).wins, app.ctx.stats.player('g1', red[0]!).wins], [0, 1]);

  const again = await run(app, 'button', `admin:ok:${token(ask.last())}`, {}, ADMIN);
  assert.match(title(again), /Confirmación caducada/, 'una confirmación solo vale una vez');

  const log = await admin(app, 'registro', { numero: 1 });
  assert.match(description(log), /<t:\d+:f> · <@99> corrigió el resultado · Equipo Azul → Equipo Rojo\n> Se apuntó \\\*al revés\\\*/);
  assert.match(log.last().embeds[0]!.footer!.text, /^1 cambio\./);
});

test('/admin resultado fija el de una partida en juego; «No» y la confirmación de otro no cambian nada', async () => {
  const app = setup();
  const { matchId } = await playing(app, 2);
  const ask = await admin(app, 'resultado', { numero: 1, ganador: 'blue', motivo: 'se fueron' });
  assert.match(title(ask), /¿Fijar el resultado de la partida #001\?/);

  const other = await run(app, 'button', `admin:ok:${token(ask.last())}`, {}, { userId: '98', admin: true });
  assert.match(title(other), /Confirmación caducada/, 'solo confirma quien lo pidió');
  assert.equal(app.ctx.matches.get(matchId)!.status, 'in_progress');

  const ask2 = await admin(app, 'resultado', { numero: 1, ganador: 'blue', motivo: 'se fueron' });
  const no = await run(app, 'button', `admin:no:${token(ask2.last())}`, {}, ADMIN);
  assert.match(title(no), /Sin cambios/);
  assert.equal(app.ctx.matches.get(matchId)!.status, 'in_progress');

  const ask3 = await admin(app, 'resultado', { numero: 1, ganador: 'blue', motivo: 'se fueron' });
  await run(app, 'button', `admin:ok:${token(ask3.last())}`, {}, ADMIN);
  const match = app.ctx.matches.get(matchId)!;
  assert.deepEqual([match.status, match.winner, match.resultSource], ['finished', 'blue', 'admin']);
});

test('/admin anular: la partida deja de contar y el registro lo cuenta', async () => {
  const app = setup();
  const { blue } = await played(app, 2, 'blue');
  const ask = await admin(app, 'anular', { numero: 1, motivo: 'era una prueba' });
  assert.match(title(ask), /¿Anular la partida #001\?/);
  assert.match(description(ask), /Dejará de contar en las estadísticas/);
  const done = await run(app, 'button', `admin:ok:${token(ask.last())}`, {}, ADMIN);
  assert.match(title(done), /Partida anulada/);
  assert.equal(app.ctx.stats.player('g1', blue[0]!).played, 0);
  assert.match(title(await run(app, 'command', 'ranking')), /Ranking vacío/);
  assert.deepEqual(lobbyView(app.lobby.refreshed.at(-1)!).components, []);

  const twice = await admin(app, 'anular', { numero: 1, motivo: 'otra vez' });
  assert.match(title(twice), /Ya no se puede/);
  const revive = await admin(app, 'resultado', { numero: 1, ganador: 'red', motivo: 'x' });
  assert.match(title(revive), /Ya no se puede/);
  const log = await admin(app, 'registro', { numero: 1 });
  assert.match(description(log), /<@99> anuló la partida\n> era una prueba/);

  const missing = await admin(app, 'registro', { numero: 9 });
  assert.match(title(missing), /Partida no encontrada/);
  const clean = await playing(app, 2);
  assert.match(description(await admin(app, 'registro', { numero: 2 })), /Nadie ha cambiado nada a mano/);
  assert.ok(clean.matchId);
});

test('las confirmaciones de administración caducan a los pocos minutos', () => {
  const clock = { now: 1_000_000 };
  const pending = new PendingActions(() => clock.now);
  const action = { kind: 'annul', actorId: '1', matchId: 1, reason: 'x' } as const;
  const fresh = pending.put(action);
  const old = pending.put(action);
  assert.notEqual(fresh, old);
  assert.deepEqual(pending.take(fresh), action);
  assert.equal(pending.take(fresh), null);
  clock.now += PENDING_MINUTES * 60_000;
  assert.equal(pending.take(old), null);
  assert.equal(pending.take('no-existe'), null);
});

test('/ayuda lista los comandos nuevos', async () => {
  const app = setup();
  const help = await run(app, 'command', 'ayuda');
  for (const name of ['/ranking', '/historial', '/admin resultado', '/admin anular', '/admin registro']) assert.ok(help.last().embeds[0]!.description!.includes(name), name);
  assert.ok(help.last().embeds[0]!.description!.length < 4096);
});
