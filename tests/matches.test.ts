import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditFor } from '../src/audit/audit-log.ts';
import { MatchService, type Actor } from '../src/domain/matches/match-service.ts';
import { PlayerRepository } from '../src/domain/players/player-repository.ts';
import { randomStrategy, shuffle, type TeamStrategy } from '../src/domain/teams/strategy.ts';
import { testDb } from './helpers.ts';

const GUILD = { guildId: 'g1', guildName: 'Servidor de prueba' };
const player = (n: number) => ({ id: String(n), displayName: 'Jugador ' + n });
const actor = (n: number, isAdmin = false): Actor => ({ id: String(n), isAdmin });

/** Generador determinista, para que los sorteos de las pruebas se puedan repetir. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function setup(options: { strategy?: TeamStrategy; seed?: number } = {}) {
  const db = testDb();
  const time = { now: new Date('2026-12-14T18:00:00Z') };
  const service = new MatchService({ db, now: () => time.now, rng: seeded(options.seed ?? 7), strategy: options.strategy });
  /** Crea una partida con el jugador 1 y apunta a los jugadores 2..n. */
  const lobby = (players: number, teamSize?: number, guild = GUILD) => {
    const match = service.create({ ...guild, creator: player(1), teamSize });
    for (let n = 2; n <= players; n++) assert.ok(service.join(match.id, player(n)).ok, `jugador ${n}`);
    return match.id;
  };
  return { db, service, lobby, time };
}

const ids = (list: { discordId: string }[]) => list.map((p) => p.discordId);
const team = (match: { participants: { discordId: string; team: string | null; slot: number | null }[] }, side: string) =>
  match.participants.filter((p) => p.team === side).sort((a, b) => a.slot! - b.slot!).map((p) => p.discordId);

test('crear: numeración por servidor, formato 5 vs 5 por defecto y creador apuntado', () => {
  const { service } = setup();
  const first = service.create({ ...GUILD, creator: player(1) });
  assert.equal(first.number, 1);
  assert.equal(first.status, 'open');
  assert.equal(first.teamSize, 5);
  assert.deepEqual(ids(first.participants), ['1']);
  assert.equal(first.creatorName, 'Jugador 1');

  assert.equal(service.create({ ...GUILD, creator: player(2) }).number, 2);
  assert.equal(service.create({ guildId: 'g2', guildName: 'Otro', creator: player(3) }).number, 1, 'cada servidor lleva su cuenta');
  assert.throws(() => service.create({ ...GUILD, creator: player(4), teamSize: 6 }), RangeError);
});

test('quien crea una segunda partida estando apuntado a otra no queda apuntado a las dos', () => {
  const { service } = setup();
  service.create({ ...GUILD, creator: player(1) });
  const second = service.create({ ...GUILD, creator: player(1) });
  assert.deepEqual(second.participants, []);
});

test('apuntarse: orden de llegada, sin duplicados y con tope', () => {
  const { service } = setup();
  const match = service.create({ ...GUILD, creator: player(1), teamSize: 2 });
  assert.ok(service.join(match.id, player(2)).ok);
  const twice = service.join(match.id, player(2));
  assert.ok(!twice.ok && twice.error === 'already_joined');
  service.join(match.id, player(3));
  const full = service.join(match.id, player(4));
  assert.ok(full.ok);
  assert.deepEqual(ids(full.match.participants), ['1', '2', '3', '4']);
  const extra = service.join(match.id, player(5));
  assert.ok(!extra.ok && extra.error === 'full');
  assert.equal(extra.match?.participants.length, 4, 'el error trae el estado actual');
  const missing = service.join(999, player(5));
  assert.ok(!missing.ok && missing.error === 'not_found' && missing.match === null);
});

test('un jugador solo puede estar en una partida sin empezar por servidor', () => {
  const { service } = setup();
  const a = service.create({ ...GUILD, creator: player(1), teamSize: 1 });
  const b = service.create({ ...GUILD, creator: player(2), teamSize: 1 });
  const blocked = service.join(b.id, player(1));
  assert.ok(!blocked.ok && blocked.error === 'in_other_match');
  assert.equal(blocked.other, a.number);

  // En otro servidor sí puede.
  const elsewhere = service.create({ guildId: 'g2', guildName: 'Otro', creator: player(9), teamSize: 1 });
  assert.ok(service.join(elsewhere.id, player(1)).ok);

  // Cuando la suya empieza, ya puede apuntarse a la siguiente.
  service.join(a.id, player(3));
  service.close(a.id, actor(1));
  service.drawTeams(a.id, actor(1));
  service.start(a.id, actor(1));
  assert.ok(service.join(b.id, player(1)).ok);
});

test('salir: libre mientras está abierta; con equipos hechos, reabre la partida', () => {
  const { service, lobby } = setup();
  const id = lobby(4, 2);
  assert.ok(service.leave(id, '4').ok);
  const again = service.leave(id, '4');
  assert.ok(!again.ok && again.error === 'not_joined');
  service.join(id, player(4));

  service.close(id, actor(1));
  service.drawTeams(id, actor(1));
  const left = service.leave(id, '3');
  assert.ok(left.ok);
  assert.equal(left.match.status, 'open');
  assert.deepEqual(ids(left.match.participants), ['1', '2', '4']);
  assert.ok(left.match.participants.every((p) => p.team === null && p.slot === null), 'los equipos se borran');
  assert.equal(left.match.closedAt, null);
});

test('una vez empezada ya no se puede salir ni apuntarse', () => {
  const { service, lobby } = setup();
  const id = lobby(2, 1);
  service.close(id, actor(1));
  service.drawTeams(id, actor(1));
  service.start(id, actor(1));
  const leave = service.leave(id, '2');
  assert.ok(!leave.ok && leave.error === 'wrong_state');
  const join = service.join(id, player(3));
  assert.ok(!join.ok && join.error === 'not_open');
});

test('cerrar: completa cierra sin más; con huecos pide confirmación y ajusta el formato', () => {
  const { service, lobby } = setup();
  const full = lobby(10);
  const closed = service.close(full, actor(1));
  assert.ok(closed.ok);
  assert.equal(closed.match.status, 'closed');
  assert.equal(closed.match.teamSize, 5);

  const { service: s2, lobby: l2 } = setup();
  const partial = l2(8);
  const ask = s2.close(partial, actor(1));
  assert.ok(!ask.ok && ask.error === 'needs_confirmation');
  assert.equal(ask.count, 8);
  assert.equal(ask.match?.status, 'open', 'pedir confirmación no cierra nada');
  const yes = s2.close(partial, actor(1), true);
  assert.ok(yes.ok);
  assert.equal(yes.match.teamSize, 4, '8 jugadores juegan 4 vs 4');
  assert.equal(yes.match.formatSize, 5);
});

test('cerrar: no con un jugador ni con número impar', () => {
  const { service, lobby } = setup();
  const one = lobby(1);
  const few = service.close(one, actor(1), true);
  assert.ok(!few.ok && few.error === 'too_few');
  for (let n = 2; n <= 7; n++) service.join(one, player(n));
  const odd = service.close(one, actor(1), true);
  assert.ok(!odd.ok && odd.error === 'odd_count');
  assert.equal(odd.count, 7);
});

test('sortear: dos equipos del tamaño justo, sin repetir ni dejar a nadie fuera', () => {
  const { service, lobby } = setup();
  const id = lobby(10);
  const early = service.drawTeams(id, actor(1));
  assert.ok(!early.ok && early.error === 'wrong_state', 'primero hay que cerrar');
  service.close(id, actor(1));
  const drawn = service.drawTeams(id, actor(1));
  assert.ok(drawn.ok);
  assert.equal(drawn.match.status, 'teams');
  assert.equal(drawn.match.teamStrategy, 'random');
  const blue = team(drawn.match, 'blue');
  const red = team(drawn.match, 'red');
  assert.equal(blue.length, 5);
  assert.equal(red.length, 5);
  assert.deepEqual([...blue, ...red].sort(), ['1', '10', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.deepEqual(drawn.match.participants.filter((p) => p.team === 'blue').map((p) => p.slot).sort(), [1, 2, 3, 4, 5]);
});

test('el sorteo es aleatorio de verdad: todos los repartos de un 2 vs 2 salen, y con parecida frecuencia', () => {
  const counts = new Map<string, number>();
  const rng = seeded(123);
  const players = ['a', 'b', 'c', 'd'].map((discordId) => ({ discordId, ranks: [] }));
  for (let i = 0; i < 6000; i++) {
    const { blue } = randomStrategy.split(players, 2, rng);
    const key = [...blue].sort().join('');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(counts.size, 6, 'las 6 parejas posibles para el equipo azul');
  for (const [key, n] of counts) assert.ok(n > 850 && n < 1150, `${key}: ${n}`);
  assert.deepEqual(shuffle([1, 2, 3], () => 0.999).sort(), [1, 2, 3]);
});

test('volver a sortear cambia los equipos sin duplicar participantes', () => {
  const { service, lobby, db } = setup();
  const id = lobby(10);
  service.close(id, actor(1));
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const drawn = service.drawTeams(id, actor(1));
    assert.ok(drawn.ok);
    seen.add(team(drawn.match, 'blue').join(','));
  }
  assert.ok(seen.size > 1, 'sale más de un reparto');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM match_participants WHERE match_id = ?').get(id)!.n, 10);
});

test('una estrategia defectuosa no puede guardar equipos inválidos', () => {
  const broken: TeamStrategy = { name: 'rota', split: (players) => ({ blue: [players[0]!.discordId, players[0]!.discordId], red: [players[1]!.discordId, players[2]!.discordId] }) };
  const { service, lobby } = setup({ strategy: broken });
  const id = lobby(4, 2);
  service.close(id, actor(1));
  assert.throws(() => service.drawTeams(id, actor(1)), /no es válido/);
  const after = service.get(id)!;
  assert.equal(after.status, 'closed', 'la transacción se deshace');
  assert.ok(after.participants.every((p) => p.team === null));
});

test('una estrategia nueva se enchufa sin tocar el servicio (preparado para el equilibrio)', () => {
  const byOrder: TeamStrategy = { name: 'por-orden', split: (players, size) => ({ blue: players.slice(0, size).map((p) => p.discordId), red: players.slice(size).map((p) => p.discordId) }) };
  const { service, lobby } = setup({ strategy: byOrder });
  const id = lobby(4, 2);
  service.close(id, actor(1));
  const drawn = service.drawTeams(id, actor(1));
  assert.ok(drawn.ok);
  assert.deepEqual(team(drawn.match, 'blue'), ['1', '2']);
  assert.deepEqual(team(drawn.match, 'red'), ['3', '4']);
  assert.equal(drawn.match.teamStrategy, 'por-orden');
});

test('reabrir borra los equipos y recupera el formato original', () => {
  const { service, lobby } = setup();
  const id = lobby(8);
  service.close(id, actor(1), true);
  service.drawTeams(id, actor(1));
  const reopened = service.reopen(id, actor(1));
  assert.ok(reopened.ok);
  assert.equal(reopened.match.status, 'open');
  assert.equal(reopened.match.teamSize, 5);
  assert.equal(reopened.match.teamStrategy, null);
  assert.ok(reopened.match.participants.every((p) => p.team === null));
  assert.ok(service.join(id, player(9)).ok, 'vuelve a admitir gente');
  const again = service.reopen(id, actor(1));
  assert.ok(!again.ok && again.error === 'wrong_state');
});

test('empezar: solo con equipos hechos', () => {
  const { service, lobby } = setup();
  const id = lobby(2, 1);
  const early = service.start(id, actor(1));
  assert.ok(!early.ok && early.error === 'wrong_state');
  service.close(id, actor(1));
  const noTeams = service.start(id, actor(1));
  assert.ok(!noTeams.ok && noTeams.error === 'wrong_state');
  service.drawTeams(id, actor(1));
  const started = service.start(id, actor(1));
  assert.ok(started.ok);
  assert.equal(started.match.status, 'in_progress');
  assert.ok(started.match.startedAt);
  const reroll = service.drawTeams(id, actor(1));
  assert.ok(!reroll.ok && reroll.error === 'wrong_state', 'en juego ya no se vuelve a sortear');
});

test('solo quien la creó o un administrador gestiona la partida', () => {
  const { service, lobby } = setup();
  const id = lobby(4, 2);
  for (const attempt of [() => service.close(id, actor(2)), () => service.cancel(id, actor(2))]) {
    const result = attempt();
    assert.ok(!result.ok && result.error === 'forbidden');
  }
  assert.equal(service.get(id)!.status, 'open');
  assert.ok(service.close(id, actor(99, true)).ok, 'un administrador sí puede');
  for (const attempt of [() => service.drawTeams(id, actor(2)), () => service.reopen(id, actor(2))]) {
    const result = attempt();
    assert.ok(!result.ok && result.error === 'forbidden');
  }
  service.drawTeams(id, actor(1));
  const start = service.start(id, actor(2));
  assert.ok(!start.ok && start.error === 'forbidden');
});

test('cancelar: una sola vez, con auditoría, y libera a los jugadores', () => {
  const { service, lobby, db } = setup();
  const id = lobby(4, 2);
  const cancelled = service.cancel(id, actor(1), 'no hay gente');
  assert.ok(cancelled.ok);
  assert.equal(cancelled.match.status, 'cancelled');
  const twice = service.cancel(id, actor(1));
  assert.ok(!twice.ok && twice.error === 'wrong_state');
  const [entry] = auditFor(db, 'match', String(id));
  assert.equal(entry?.action, 'match.cancel');
  assert.deepEqual(entry?.before, { status: 'open' });
  assert.equal(entry?.reason, 'no hay gente');
  assert.equal(auditFor(db, 'match', String(id)).length, 1);

  const next = service.create({ ...GUILD, creator: player(1) });
  assert.deepEqual(ids(next.participants), ['1'], 'ya puede apuntarse a otra');
});

test('carrera por la última plaza: entra uno solo', () => {
  const { service } = setup();
  const match = service.create({ ...GUILD, creator: player(1), teamSize: 1 });
  const results = [2, 3, 4, 5].map((n) => service.join(match.id, player(n)));
  assert.deepEqual(results.map((r) => r.ok), [true, false, false, false]);
  assert.ok(results.slice(1).every((r) => !r.ok && r.error === 'full'));
  assert.equal(service.get(match.id)!.participants.length, 2);
});

test('acciones contradictorias a la vez: gana la primera y la segunda ve el estado nuevo', () => {
  const { service, lobby } = setup();
  const id = lobby(4, 2);
  assert.ok(service.close(id, actor(1)).ok);
  const second = service.close(id, actor(1));
  assert.ok(!second.ok && second.error === 'wrong_state');
  assert.equal(second.match?.status, 'closed');
  const lateJoin = service.join(id, player(9));
  assert.ok(!lateJoin.ok && lateJoin.error === 'not_open');
});

test('listas y búsqueda por número; el Riot ID vinculado acompaña al participante', () => {
  const { service, lobby, db } = setup();
  const a = lobby(2, 1);
  const b = service.create({ ...GUILD, creator: player(5) }).id;
  service.cancel(b, actor(5));
  const c = service.create({ ...GUILD, creator: player(6) }).id;
  assert.deepEqual(service.listActive('g1').map((m) => m.id), [a, c]);
  assert.deepEqual(service.listOpen('g1').map((m) => m.id), [a, c]);
  assert.equal(service.getByNumber('g1', 2)?.status, 'cancelled');
  assert.equal(service.getByNumber('g1', 99), null);
  assert.equal(service.getByNumber('otro', 1), null);

  new PlayerRepository(db).insertAccount({ discordId: '1', puuid: 'p1', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', verification: 'icon', ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 1, wins: 1, losses: 1 }] }, new Date());
  const details = service.get(a)!;
  assert.equal(details.participants[0]!.riotId, 'Miki#EUW');
  assert.equal(details.participants[0]!.ranks[0]?.tier, 'GOLD');
  assert.equal(details.participants[1]!.riotId, null);
});

test('las partidas y sus equipos sobreviven a un reinicio (mismo archivo, servicio nuevo)', () => {
  const { service, lobby, db } = setup();
  const id = lobby(4, 2);
  service.close(id, actor(1));
  const drawn = service.drawTeams(id, actor(1));
  assert.ok(drawn.ok);
  const afterRestart = new MatchService({ db }).get(id)!;
  assert.equal(afterRestart.status, 'teams');
  assert.deepEqual(team(afterRestart, 'blue'), team(drawn.match, 'blue'));
  assert.equal(new MatchService({ db }).create({ ...GUILD, creator: player(8) }).number, 2, 'el contador de partidas también');
});
