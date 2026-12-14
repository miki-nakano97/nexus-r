// Estadísticas detalladas: perfil ampliado, compañeros y rivales, cara a cara, cifras del
// servidor, rachas en el ranking, nivel y maestría de Riot, y el detalle del resumen para NEXUS.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSummary, type LiveState } from '../src/api/summary.ts';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config/env.ts';
import { COMMUNITY_NOTE, guildStatsView, rankingView, sideBar, streakBadge, versusView } from '../src/discord/views/stats-views.ts';
import { masteryText, profileView } from '../src/discord/views/profile-views.ts';
import { minutesLabel, thousands } from '../src/discord/ui.ts';
import { openDatabase } from '../src/db/database.ts';
import { migrate, readMigrations } from '../src/db/migrate.ts';
import { MatchService, type Actor } from '../src/domain/matches/match-service.ts';
import { ResultService } from '../src/domain/matches/result-service.ts';
import { PlayerRepository } from '../src/domain/players/player-repository.ts';
import { durationMinutes, MAX_DURATION_MINUTES } from '../src/domain/stats/insights.ts';
import { DAILY_DAYS, readOverview } from '../src/domain/stats/overview.ts';
import { StatsService } from '../src/domain/stats/stats-service.ts';
import type { TeamSide, TeamStrategy } from '../src/domain/teams/strategy.ts';
import { silentLogger } from '../src/logger.ts';
import { RiotClient } from '../src/riot/client.ts';
import { DataDragon } from '../src/riot/ddragon.ts';
import { fake, field, played as playedInDiscord, run, setup as discordSetup } from './discord-helpers.ts';
import { handleInteraction } from '../src/discord/router.ts';
import { fakeClock, fakeRiot, testDb, type FakeRiotAccount } from './helpers.ts';

const GUILD = { guildId: 'g1', guildName: 'Servidor de prueba' };
const player = (n: number) => ({ id: String(n), displayName: 'Jugador ' + n });
const actor = (n: number): Actor => ({ id: String(n), isAdmin: false });
/** Reparto fijo: la primera mitad de la lista va al azul y la segunda al rojo. */
const byOrder: TeamStrategy = { name: 'por-orden', split: (players, size) => ({ blue: players.slice(0, size).map((p) => p.discordId), red: players.slice(size).map((p) => p.discordId) }) };

function setup(start = '2026-12-01T18:00:00Z') {
  const db = testDb();
  const time = { now: new Date(start) };
  const advance = (minutes: number) => (time.now = new Date(time.now.getTime() + minutes * 60_000));
  const matches = new MatchService({ db, now: () => time.now, strategy: byOrder });
  const results = new ResultService({ db, now: () => time.now });
  const stats = new StatsService({ db, now: () => time.now });
  /** Partida terminada: azul = primera mitad, rojo = segunda. `minutes` es lo que dura. */
  const played = (blue: number[], red: number[], winner: TeamSide, minutes = 30, guild = GUILD) => {
    advance(5);
    const all = [...blue, ...red];
    const match = matches.create({ ...guild, creator: player(all[0]!), teamSize: blue.length });
    for (const n of all.slice(1)) assert.ok(matches.join(match.id, player(n)).ok);
    assert.ok(matches.close(match.id, actor(all[0]!)).ok);
    assert.ok(matches.drawTeams(match.id, actor(all[0]!)).ok);
    assert.ok(matches.start(match.id, actor(all[0]!)).ok);
    advance(minutes);
    assert.ok(results.propose(match.id, actor(blue[0]!), winner).ok);
    const done = results.confirm(match.id, actor(red[0]!));
    assert.ok(done.ok && done.match.status === 'finished');
    return match;
  };
  return { db, matches, results, stats, played, time, advance };
}

test('la duración solo cuenta si se sabe y es creíble', () => {
  assert.equal(durationMinutes('2026-12-01T18:00:00Z', '2026-12-01T18:34:20Z'), 34);
  assert.equal(durationMinutes(null, '2026-12-01T18:34:00Z'), null, 'sin hora de inicio');
  assert.equal(durationMinutes('2026-12-01T18:00:00Z', '2026-12-01T18:00:10Z'), null, 'diez segundos no es una partida');
  assert.equal(durationMinutes('2026-12-01T18:00:00Z', '2026-12-02T18:00:00Z'), null, 'el resultado se confirmó al día siguiente');
  assert.equal(durationMinutes('2026-12-01T18:00:00Z', new Date(Date.parse('2026-12-01T18:00:00Z') + MAX_DURATION_MINUTES * 60_000).toISOString()), MAX_DURATION_MINUTES);
  assert.equal(minutesLabel(34), '34 min');
  assert.equal(minutesLabel(60), '1 h');
  assert.equal(minutesLabel(95), '1 h 35 min');
  assert.equal(thousands(1234567), '1\u202f234\u202f567');
  assert.equal(thousands(950), '950');
});

test('perfil ampliado: lados, formatos, peor racha, últimos 30 días, fechas y duración media', () => {
  const s = setup();
  // Jugador 1: azul G, azul G, rojo P, rojo G, y un 2 vs 2 en azul que pierde dos veces.
  s.played([1], [2], 'blue', 20);
  s.played([1], [2], 'blue', 40);
  s.played([2], [1], 'blue', 30);
  s.played([2], [1], 'red', 30);
  s.played([1, 3], [2, 4], 'red', 30);
  const firstAt = s.stats.player('g1', '1').firstAt;
  s.advance(40 * 24 * 60); // pasan 40 días
  s.played([1, 3], [2, 4], 'red', 30);

  const one = s.stats.player('g1', '1');
  assert.deepEqual([one.played, one.wins, one.losses], [6, 3, 3]);
  assert.deepEqual(one.sides, { blue: { played: 4, wins: 2 }, red: { played: 2, wins: 1 } });
  assert.deepEqual(one.formats, [
    { teamSize: 1, played: 4, wins: 3 },
    { teamSize: 2, played: 2, wins: 0 },
  ]);
  assert.equal(one.bestWinStreak, 2);
  assert.equal(one.worstLossStreak, 2);
  assert.deepEqual(one.streak, { kind: 'loss', length: 2 });
  assert.deepEqual(one.last30, { played: 1, wins: 0 }, 'solo la partida de después del salto');
  assert.equal(one.firstAt, firstAt);
  assert.ok(one.lastAt! > one.firstAt!);
  assert.equal(one.averageMinutes, 30);

  const empty = s.stats.profile('g1', '77');
  assert.equal(empty.stats.played, 0);
  assert.equal(empty.standing, null);
  assert.deepEqual(empty.relations, { bestDuo: null, frequentDuo: null, nemesis: null, victim: null });
});

test('compañeros y rivales: mejor dúo, con quien más juega, bestia negra y víctima', () => {
  const s = setup();
  // 1 con 2: tres victorias. 1 con 3: cuatro partidas y una sola victoria.
  for (let i = 0; i < 3; i++) s.played([1, 2], [5, 6], 'blue');
  s.played([1, 3], [5, 6], 'blue');
  for (let i = 0; i < 3; i++) s.played([1, 3], [4, 7], 'red');
  // Con 8 solo una partida: no llega al mínimo de dos.
  s.played([1, 8], [9, 10], 'blue');

  const { relations, standing } = s.stats.profile('g1', '1');
  assert.deepEqual([relations.bestDuo?.discordId, relations.bestDuo?.played, relations.bestDuo?.wins], ['2', 3, 3]);
  assert.deepEqual([relations.frequentDuo?.discordId, relations.frequentDuo?.played, relations.frequentDuo?.wins], ['3', 4, 1]);
  assert.deepEqual([relations.nemesis?.discordId, relations.nemesis?.played, relations.nemesis?.wins], ['4', 3, 0], 'contra el 4 pierde las tres');
  assert.deepEqual([relations.victim?.discordId, relations.victim?.played, relations.victim?.wins], ['5', 4, 4], 'al 5 le gana las cuatro');
  assert.deepEqual(standing, { position: 1, of: 10 });

  // Si el mejor dúo y el más frecuente son la misma persona, no se repite.
  const two = s.stats.profile('g1', '2').relations;
  assert.equal(two.bestDuo?.discordId, '1');
  assert.equal(two.frequentDuo, null);
  // Quien solo ha perdido contra alguien no tiene víctima; quien solo ha ganado, tampoco bestia negra.
  const four = s.stats.profile('g1', '4').relations;
  assert.equal(four.nemesis, null);
  assert.equal(four.victim?.discordId, '1');
});

test('cara a cara: juntos, enfrentados y las últimas coincidencias', () => {
  const s = setup();
  s.played([1], [2], 'blue');
  s.played([2], [1], 'blue');
  s.played([1], [2], 'blue');
  s.played([1, 2], [3, 4], 'red');
  s.played([1, 2], [3, 4], 'blue');
  s.played([3], [4], 'blue'); // ni el 1 ni el 2
  s.played([1, 9], [2, 8], 'blue', 30, { guildId: 'g2', guildName: 'Otro' }); // otro servidor: no cuenta

  const result = s.stats.versus('g1', '1', '2');
  assert.deepEqual(result.against, { played: 3, aWins: 2, bWins: 1 });
  assert.deepEqual(result.together, { played: 2, wins: 1 });
  assert.equal(result.recent.length, 5);
  assert.deepEqual(result.recent.map((g) => g.together), [true, true, false, false, false], 'de la más reciente a la más antigua');
  assert.deepEqual([result.recent[0]!.aWon, result.recent[0]!.bWon], [true, true]);
  // Visto desde el otro lado, lo mismo al revés.
  assert.deepEqual(s.stats.versus('g1', '2', '1').against, { played: 3, aWins: 1, bWins: 2 });
  assert.deepEqual(s.stats.versus('g1', '1', '77'), { together: { played: 0, wins: 0 }, against: { played: 0, aWins: 0, bWins: 0 }, recent: [] });

  const sent = versusView({ id: '1', name: 'Uno' }, { id: '2', name: 'Dos' }, result).embeds[0]!.toJSON();
  assert.equal(sent.title, 'Cara a cara · Uno y Dos');
  const faced = sent.fields!.find((f) => /Enfrentados/.test(f.name))!.value;
  assert.match(faced, /<@1> \*\*2\*\* – \*\*1\*\* <@2>/);
  assert.match(faced, /3 partidas en equipos contrarios\. Manda <@1>\./);
  assert.match(sent.fields!.find((f) => /Juntos/.test(f.name))!.value, /2 partidas en el mismo equipo · 1 V \/ 1 D \(50 %\)/);
  assert.equal(sent.fields!.find((f) => /Últimas/.test(f.name))!.value.split('\n').length, 5);
  assert.match(versusView({ id: '1', name: 'Uno' }, { id: '77', name: 'Nadie' }, s.stats.versus('g1', '1', '77')).embeds[0]!.toJSON().description!, /no han coincidido/);
  assert.equal(sideBar(2, 1), '🟦🟦🟦🟦🟦🟦🟦🟥🟥🟥');
  assert.equal(sideBar(0, 0), '');
});

test('cifras del servidor: lados, formatos, duración, actividad y récords', () => {
  const s = setup();
  s.played([1], [2], 'blue', 20);
  s.played([1], [2], 'blue', 50);
  s.played([1], [2], 'blue', 35);
  s.played([3], [2], 'red', 35);
  s.played([1, 3], [2, 4], 'red', 2000); // el resultado se confirmó al día siguiente: sin duración
  const open = s.matches.create({ ...GUILD, creator: player(1), teamSize: 5 });
  const gone = s.matches.create({ ...GUILD, creator: player(2), teamSize: 5 });
  assert.ok(s.matches.cancel(gone.id, actor(2)).ok);
  assert.ok(open.id > 0);

  const g = s.stats.guild('g1');
  assert.deepEqual(g.counts, { total: 7, finished: 5, cancelled: 1, active: 1 });
  assert.equal(g.finished, 5);
  assert.equal(g.players, 4);
  assert.deepEqual(g.sideWins, { blue: 3, red: 2 });
  assert.deepEqual(g.formats, [
    { teamSize: 1, played: 4 },
    { teamSize: 2, played: 1 },
  ]);
  assert.equal(g.averageMinutes, 35, 'la partida confirmada al día siguiente no entra en la media');
  assert.deepEqual(g.longest, { number: 2, minutes: 50 });
  assert.deepEqual(g.shortest, { number: 1, minutes: 20 });
  assert.deepEqual([g.last7, g.last30], [5, 5]);
  assert.equal(g.busiestDay?.played, 4);
  assert.equal(g.records.mostPlayed?.discordId, '2');
  assert.equal(g.records.mostWins?.discordId, '1');
  assert.equal(g.records.bestRate?.discordId, '1', 'tres de cuatro, con el mínimo de partidas');
  assert.deepEqual([g.records.bestStreak?.discordId, g.records.bestStreak?.bestWinStreak], ['1', 3]);
  assert.deepEqual([g.records.hottest?.discordId, g.records.hottest?.streak], ['2', 2], 'el 2 gana las dos últimas');

  const sent = guildStatsView('Mi servidor', g).embeds[0]!.toJSON();
  assert.equal(sent.title, 'Estadísticas de Mi servidor');
  assert.match(sent.description!, /\*\*Partidas terminadas:\*\* 5 · \*\*En marcha:\*\* 1 · \*\*Canceladas:\*\* 1/);
  assert.match(sent.description!, /\*\*Jugadores:\*\* 4/);
  const value = (name: RegExp) => sent.fields!.find((f) => name.test(f.name))!.value;
  assert.match(value(/lado/), /🔵 \*\*Azul:\*\* 3 \(60 %\) · 🔴 \*\*Rojo:\*\* 2 \(40 %\)\n🟦🟦🟦🟦🟦🟦🟥🟥🟥🟥/);
  assert.match(value(/Formatos/), /\*\*1 vs 1:\*\* 4 · \*\*2 vs 2:\*\* 1/);
  assert.match(value(/Duración/), /Media: \*\*35 min\*\*\nMás larga: #002 \(50 min\)\nMás corta: #001 \(20 min\)/);
  assert.match(value(/Récords/), /🏆 \*\*Más victorias:\*\* <@1> · 3/);
  assert.match(value(/Récords/), /🔥 \*\*Mejor racha:\*\* <@1> · 3 victorias seguidas/);
  assert.match(value(/Historia/), /\*\*Primera partida:\*\* <t:\d+:D>/);
  assert.ok(sent.footer!.text.endsWith(COMMUNITY_NOTE));

  // Otro servidor: nada de esto.
  const other = s.stats.guild('g2');
  assert.equal(other.finished, 0);
  assert.match(guildStatsView('Vacío', other).embeds[0]!.toJSON().description!, /Todavía no hay ninguna partida terminada/);
});

test('ranking: racha en curso, orden por mejor racha y el puesto de quien pregunta', () => {
  const s = setup();
  for (let i = 0; i < 4; i++) s.played([1], [2], 'blue');
  s.played([2], [1], 'blue');
  s.played([2], [3], 'blue');
  s.played([3], [4], 'blue');

  const wins = s.stats.ranking('g1', 'wins');
  assert.deepEqual(wins.entries.map((r) => [r.discordId, r.wins, r.streak, r.bestWinStreak]), [
    ['1', 4, -1, 4],
    ['2', 2, 2, 2],
    ['3', 1, 1, 1],
    ['4', 0, -1, 0],
  ]);
  assert.deepEqual(s.stats.ranking('g1', 'streak').entries.map((r) => r.discordId), ['1', '2', '3', '4']);
  assert.equal(s.stats.standing('g1', '3')?.position, 3);
  assert.equal(s.stats.standing('g1', '77'), null);
  assert.equal(s.stats.standing('g1', '3', 'winrate'), null, 'no llega al mínimo de partidas');

  assert.equal(streakBadge(3), ' · 🔥 3');
  assert.equal(streakBadge(-2), ' · 🧊 2');
  assert.equal(streakBadge(1), '');
  const lines = rankingView(wins, 'wins').embeds[0]!.toJSON().description!.split('\n');
  assert.equal(lines[0], '🥇 <@1> · **4** V · 1 D · 80 %');
  assert.equal(lines[1], '🥈 <@2> · **2** V · 4 D · 33 % · 🔥 2');
  assert.match(rankingView(s.stats.ranking('g1', 'streak'), 'streak').embeds[0]!.toJSON().description!, /🥇 <@1> · mejor racha \*\*4\*\*/);

  // Quien no sale en la página ve su puesto al final; quien sí sale, no.
  const firstPage = { ...wins, entries: wins.entries.slice(0, 2) };
  const own = s.stats.standing('g1', '4');
  assert.match(rankingView(firstPage, 'wins', own).embeds[0]!.toJSON().description!, /\n\n\*\*Tu puesto:\*\* 4\.º de 4 · 0 V · 1 D · 0 %$/);
  assert.doesNotMatch(rankingView(wins, 'wins', own).embeds[0]!.toJSON().description!, /Tu puesto/);
});

test('historial: cada partida con su duración', () => {
  const s = setup();
  s.played([1], [2], 'blue', 42);
  s.played([1], [2], 'red', 2000);
  const server = s.stats.history('g1');
  assert.deepEqual(server.entries.map((e) => [e.number, e.minutes]), [
    [2, null],
    [1, 42],
  ]);
  assert.deepEqual(s.stats.history('g1', { discordId: '1' }).entries.map((e) => [e.outcome, e.minutes]), [
    ['loss', null],
    ['win', 42],
  ]);
});

test('Riot: la maestría se pide al endpoint oficial y se valida', async () => {
  const requests: string[] = [];
  const riot = new RiotClient({
    apiKey: 'RGAPI-prueba',
    clock: fakeClock(),
    fetch: async (url) => {
      requests.push(url);
      return { status: 200, headers: { get: () => null }, json: async () => [{ championId: 103, championLevel: 12, championPoints: 345678, puuid: 'p1', tokensEarned: 0 }, { championId: 1, championLevel: 5, championPoints: 21000 }] };
    },
  });
  assert.deepEqual(await riot.getTopMasteries('p1', 'euw1', 3), [
    { championId: 103, level: 12, points: 345678 },
    { championId: 1, level: 5, points: 21000 },
  ]);
  assert.equal(requests[0], 'https://euw1.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/p1/top?count=3');
  await riot.getTopMasteries('p1', 'euw1', 999);
  assert.match(requests[1]!, /count=10$/, 'nunca pide más de diez');
});

test('Data Dragon: nombres de campeones en español, y sin red se queda con lo que sabía', async () => {
  const state = { fail: false, calls: 0 };
  const ddragon = new DataDragon(async (url) => {
    if (url.endsWith('versions.json')) return ['17.1.1'];
    state.calls++;
    if (state.fail) throw new Error('sin red');
    assert.equal(url, 'https://ddragon.leagueoflegends.com/cdn/17.1.1/data/es_ES/champion.json');
    return { data: { Ahri: { key: '103', name: 'Ahri' }, MonkeyKing: { key: '62', name: 'Wukong' }, Roto: { key: 'x', name: 'Roto' } } };
  });
  const names = await ddragon.championNames();
  assert.deepEqual([...names.entries()], [[103, 'Ahri'], [62, 'Wukong']]);
  await ddragon.championNames();
  assert.equal(state.calls, 1, 'una sola descarga por versión');

  const offline = new DataDragon(async (url) => {
    if (url.endsWith('versions.json')) return ['17.1.1'];
    throw new Error('sin red');
  });
  assert.equal((await offline.championNames()).size, 0);
});

const MIKI: FakeRiotAccount = { puuid: 'puuid-miki', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', iconId: 5, level: 312, ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 30, losses: 20 }], masteries: [{ championId: 103, level: 12, points: 345678 }, { championId: 62, level: 7, points: 80500 }] };

async function linked() {
  const app = discordSetup({ accounts: [{ ...MIKI }] });
  const started = await app.ctx.linking.startLink({ discordId: '1', displayName: 'Jugador 1', riotId: 'Miki#EUW' });
  assert.ok(started.ok);
  app.riot.accounts[0]!.iconId = started.challenge.requiredIconId;
  const done = await app.ctx.linking.confirmLink('1');
  assert.ok(done.ok, 'la cuenta queda vinculada');
  return { app, account: done.account };
}

test('al vincular se guardan el nivel, el icono y la maestría, y se refrescan cada 30 minutos', async () => {
  const db = testDb();
  const riot = fakeRiot([{ ...MIKI }]);
  const time = { now: new Date('2026-12-14T10:00:00Z') };
  const { LinkingService } = await import('../src/domain/players/linking-service.ts');
  const service = new LinkingService({ db, riot: riot.gateway, defaultPlatform: 'euw1', now: () => time.now, random: () => 0.5 });
  const start = await service.startLink({ discordId: '1', displayName: 'Jugador 1', riotId: 'Miki#EUW' });
  assert.ok(start.ok);
  riot.accounts[0]!.iconId = start.challenge.requiredIconId;
  const done = await service.confirmLink('1');
  assert.ok(done.ok);
  assert.deepEqual(done.account.profile, { level: 312, iconId: start.challenge.requiredIconId, masteries: MIKI.masteries, updatedAt: time.now.toISOString() });

  const calls = () => riot.calls.filter((c) => /^(ranks|summoner|masteries)/.test(c)).length;
  const before = calls();
  await service.getAccountWithFreshRanks('1');
  assert.equal(calls(), before, 'reciente: no se vuelve a pedir nada');

  // A los 31 minutos se piden las tres cosas; si la maestría falla, se conserva la anterior.
  time.now = new Date(time.now.getTime() + 31 * 60_000);
  riot.accounts[0]!.level = 313;
  riot.state.failMasteries = true;
  const fresh = await service.getAccountWithFreshRanks('1');
  assert.equal(calls(), before + 3);
  assert.equal(fresh!.profile.level, 313);
  assert.deepEqual(fresh!.profile.masteries, MIKI.masteries);
  assert.equal(fresh!.profile.updatedAt, time.now.toISOString());
  assert.deepEqual(new PlayerRepository(db).getActiveAccount('1')!.profile, fresh!.profile, 'queda guardado');

  // Si Riot falla entero, el perfil sale con lo que había y se reintenta la próxima vez.
  time.now = new Date(time.now.getTime() + 31 * 60_000);
  riot.state.failRanks = true;
  riot.state.failWith = null;
  const original = riot.gateway.getSummoner;
  riot.gateway.getSummoner = async () => {
    throw new (await import('../src/riot/client.ts')).RiotApiError('unavailable', 'caído', 503);
  };
  const stale = await service.getAccountWithFreshRanks('1');
  assert.equal(stale!.profile.updatedAt, fresh!.profile.updatedAt);
  riot.gateway.getSummoner = original;
});

test('/perfil enseña nivel, balance de clasificatorias y maestría con el nombre del campeón', async () => {
  const { account } = await linked();
  assert.equal(account!.profile.level, 312);
  const champions = new Map([[103, { id: 'Ahri', name: 'Ahri' }]]);
  assert.equal(masteryText(account, champions), '1. **Ahri** · nivel 12 · 345\u202f678 puntos\n2. **Campeón 62** · nivel 7 · 80\u202f500 puntos');
  assert.equal(masteryText(null), '');

  const sent = profileView({ displayName: 'Miki', avatarUrl: null, account, profile: null, isSelf: true, champions, riotIconUrl: 'https://ddragon.leagueoflegends.com/cdn/17.1.1/img/profileicon/5.png' }).embeds[0]!.toJSON();
  assert.deepEqual(sent.fields!.map((f) => f.name), ['League of Legends', 'Maestría', 'Comunidad · este servidor']);
  assert.match(sent.fields![0]!.value, /\*\*Región:\*\* .+ · \*\*Nivel:\*\* 312/);
  assert.match(sent.fields![0]!.value, /\*\*Solo\/Dúo:\*\* Oro II · 40 PL · 30 V \/ 20 D \(60 %\)/);
  assert.equal(sent.author?.name, 'Miki#EUW');
  assert.match(sent.author!.icon_url!, /profileicon\/5\.png$/);
});

test('en Discord: /perfil con sus bloques nuevos, /versus y /estadisticas', async () => {
  const app = discordSetup();
  const first = await playedInDiscord(app, 4, 'blue');
  await playedInDiscord(app, 4, 'blue');

  const profile = await run(app, 'command', 'perfil', {}, '1');
  const names = profile.last().embeds[0]!.fields!.map((f) => f.name);
  assert.deepEqual(names.slice(0, 3), ['League of Legends', 'Comunidad · este servidor', 'Lados y formatos']);
  assert.match(field(profile.last(), /Lados/).value, /\*\*2 vs 2:\*\* \d V \/ \d D/);
  assert.match(field(profile.last(), /Comunidad/).value, /\*\*Juega desde:\*\* <t:\d+:D>/);

  const other = { id: first.red[0]!, displayName: 'Rival' };
  const versus = await run(app, 'command', 'versus', { usuario: other }, first.blue[0]!);
  assert.equal(versus.sent[0]!.ephemeral, false);
  assert.match(versus.last().embeds[0]!.title!, /^Cara a cara · Jugador \d+ y Rival$/);
  assert.ok(field(versus.last(), /Enfrentados/).value.length > 0);
  const self = await run(app, 'command', 'versus', { usuario: { id: '1', displayName: 'Yo' } }, '1');
  assert.equal(self.sent[0]!.ephemeral, true, 'compararse con uno mismo se avisa en privado');
  assert.match(self.last().embeds[0]!.title!, /Hacen falta dos jugadores/);

  const stats = await run(app, 'command', 'estadisticas');
  assert.equal(stats.last().embeds[0]!.title, 'Estadísticas de Servidor de prueba');
  assert.match(stats.last().embeds[0]!.description!, /\*\*Partidas terminadas:\*\* 2/);
  assert.match(field(stats.last(), /lado/).value, /🔵 \*\*Azul:\*\* 2 \(100 %\)/);

  const ranking = fake('command', 'ranking', {}, '1');
  await handleInteraction(ranking.interaction, app.ctx, app.registry);
  assert.match(ranking.last().embeds[0]!.footer!.text, /🔥 racha de victorias/);
});

test('la migración 0004 se aplica sobre una base ya en uso sin tocar las cuentas', () => {
  const db = openDatabase(':memory:');
  const all = readMigrations();
  migrate(db, all.filter((m) => m.version <= 3));
  db.prepare(`INSERT INTO players (discord_id, display_name, created_at, updated_at) VALUES ('1', 'Uno', 'x', 'x')`).run();
  db.prepare(`INSERT INTO riot_accounts (discord_id, puuid, game_name, tag_line, platform, verification, verified_at, linked_at, ranks, ranks_updated_at) VALUES ('1', 'p1', 'Uno', 'EUW', 'euw1', 'icon', 'x', 'x', '[]', NULL)`).run();
  assert.deepEqual(migrate(db, all).applied, ['0004_riot_profile']);
  const account = new PlayerRepository(db).getActiveAccount('1')!;
  assert.equal(account.gameName, 'Uno');
  assert.deepEqual(account.profile, { level: null, iconId: null, masteries: [], updatedAt: null });
  // Un valor estropeado en la caché no rompe el perfil: se trata como vacío.
  db.prepare(`UPDATE riot_accounts SET profile = 'esto no es JSON'`).run();
  assert.equal(new PlayerRepository(db).getActiveAccount('1')!.profile.updatedAt, null);
});

test('el resumen para NEXUS lleva el detalle (lados, formatos, duración, actividad) y sigue sin datos de jugadores', () => {
  const s = setup('2026-12-10T18:00:00Z');
  s.played([1], [2], 'blue', 30);
  s.played([1, 3], [2, 4], 'red', 40);
  s.played([5], [6], 'blue', 30, { guildId: 'g2', guildName: 'Otro servidor' });
  s.matches.create({ ...GUILD, creator: player(7), teamSize: 5 });

  const overview = readOverview(s.db, 8, s.time.now);
  assert.deepEqual([overview.detail.blueWins, overview.detail.redWins], [2, 1]);
  assert.deepEqual(overview.detail.formats, [
    { teamSize: 1, matches: 2 },
    { teamSize: 2, matches: 1 },
  ]);
  assert.equal(overview.detail.averageMinutes, 33);
  assert.equal(overview.detail.daily.length, DAILY_DAYS);
  assert.deepEqual(overview.detail.daily.at(-1), { day: '2026-12-10', matches: 3 });
  assert.equal(overview.detail.daily.slice(0, -1).every((d) => d.matches === 0), true);
  assert.equal(overview.detail.activePlayers, 7);
  const g1 = overview.guilds.find((g) => g.guildId === 'g1')!;
  assert.deepEqual([g1.players, g1.blueWins, g1.redWins], [5, 1, 1]);
  assert.deepEqual(overview.recent.map((m) => [m.status, m.players, m.minutes]).slice(0, 2), [
    ['open', 1, null],
    ['finished', 2, 30],
  ]);

  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678' });
  const live: LiveState = { connected: true, user: 'Nexus-R#1', avatar: null, startedAt: s.time.now.toISOString(), guilds: [{ id: 'g1', name: 'Servidor de prueba', members: 10, icon: null }] };
  const summary = buildSummary({ config, overview, live, commands: [], now: s.time.now });
  assert.deepEqual(summary.detalle, {
    victoriasAzul: 2,
    victoriasRojo: 1,
    formatos: [
      { formato: 1, partidas: 2 },
      { formato: 2, partidas: 1 },
    ],
    duracionMedia: 33,
    actividad: overview.detail.daily.map((d) => ({ dia: d.day, partidas: d.matches })),
    jugadoresActivos: 7,
  });
  const server = summary.servidores.find((x) => x.id === 'g1')!;
  assert.deepEqual([server.jugadores, server.victoriasAzul, server.victoriasRojo, server.canceladas], [5, 1, 1, 0]);
  assert.deepEqual([summary.recientes[1]!.jugadores, summary.recientes[1]!.minutos], [2, 30]);
  const text = JSON.stringify(summary);
  for (let n = 1; n <= 7; n++) assert.ok(!text.includes(`Jugador ${n}`), 'ningún nombre de jugador');
  assert.doesNotMatch(text, /discord_?id|puuid|displayName/i);

  // Sin tabla que leer no hay nada que montar: la app de prueba arranca con el detalle a cero.
  const empty = buildApp(config, silentLogger, { db: testDb(), riot: null });
  const zero = readOverview(empty.db, 8, s.time.now);
  assert.deepEqual([zero.detail.blueWins, zero.detail.redWins, zero.detail.averageMinutes, zero.detail.activePlayers], [0, 0, null, 0]);
  assert.equal(zero.detail.daily.length, DAILY_DAYS);
});
