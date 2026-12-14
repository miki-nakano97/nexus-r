import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MatchService, type Actor } from '../src/domain/matches/match-service.ts';
import { ResultService, teamsPending } from '../src/domain/matches/result-service.ts';
import { MIN_GAMES_FOR_WIN_RATE, PAGE_SIZE, StatsService, paginate, summarize } from '../src/domain/stats/stats-service.ts';
import type { TeamSide, TeamStrategy } from '../src/domain/teams/strategy.ts';
import { testDb } from './helpers.ts';

const GUILD = { guildId: 'g1', guildName: 'Servidor de prueba' };
const player = (n: number) => ({ id: String(n), displayName: 'Jugador ' + n });
const actor = (n: number, isAdmin = false): Actor => ({ id: String(n), isAdmin });
const ADMIN = actor(99, true);

/** Reparto fijo para las pruebas: la primera mitad de la lista va al azul y la segunda al rojo. */
const byOrder: TeamStrategy = { name: 'por-orden', split: (players, size) => ({ blue: players.slice(0, size).map((p) => p.discordId), red: players.slice(size).map((p) => p.discordId) }) };

function setup() {
  const db = testDb();
  const time = { now: new Date('2026-12-14T18:00:00Z') };
  const tick = () => (time.now = new Date(time.now.getTime() + 60_000));
  const matches = new MatchService({ db, now: () => time.now, strategy: byOrder });
  const results = new ResultService({ db, now: () => time.now });
  const stats = new StatsService({ db, now: () => time.now });

  /** Partida en juego con esos jugadores: el primero la crea; azul = primera mitad, rojo = segunda. */
  const playing = (players: number[], guild = GUILD) => {
    tick();
    const [first, ...rest] = players;
    const match = matches.create({ ...guild, creator: player(first!), teamSize: players.length / 2 });
    for (const n of rest) assert.ok(matches.join(match.id, player(n)).ok);
    assert.ok(matches.close(match.id, actor(first!)).ok);
    assert.ok(matches.drawTeams(match.id, actor(first!)).ok);
    assert.ok(matches.start(match.id, actor(first!)).ok);
    return match.id;
  };
  /** Partida terminada por los jugadores: lo propone uno de cada equipo. */
  const played = (players: number[], winner: TeamSide, guild = GUILD) => {
    const id = playing(players, guild);
    tick();
    assert.ok(results.propose(id, actor(players[0]!), winner).ok);
    const done = results.confirm(id, actor(players.at(-1)!));
    assert.ok(done.ok && done.match.status === 'finished');
    return id;
  };
  return { db, matches, results, stats, playing, played, time, tick };
}

test('proponer deja el resultado pendiente; con un jugador de cada equipo queda confirmado', () => {
  const { results, playing, matches } = setup();
  const id = playing([1, 2, 3, 4]); // azul: 1, 2 · rojo: 3, 4
  const proposed = results.propose(id, actor(1), 'blue');
  assert.ok(proposed.ok);
  assert.equal(proposed.match.status, 'awaiting_result');
  assert.equal(proposed.match.winner, null, 'todavía no hay ganador');
  assert.equal(proposed.match.proposal?.winner, 'blue');
  assert.equal(proposed.match.proposal?.proposedBy, '1');
  assert.deepEqual(proposed.match.proposal?.confirmedBy, ['1'], 'quien propone ya confirma');
  assert.deepEqual(teamsPending(proposed.match), ['red']);

  // Un compañero de equipo confirma: no basta, falta el otro equipo.
  const mate = results.confirm(id, actor(2));
  assert.ok(mate.ok);
  assert.equal(mate.match.status, 'awaiting_result');
  assert.deepEqual(mate.match.proposal?.confirmedBy, ['1', '2']);

  const rival = results.confirm(id, actor(3));
  assert.ok(rival.ok);
  assert.equal(rival.match.status, 'finished');
  assert.equal(rival.match.winner, 'blue');
  assert.equal(rival.match.resultSource, 'vote');
  assert.ok(rival.match.finishedAt);
  assert.equal(rival.match.proposal, null);
  assert.equal(matches.get(id)!.status, 'finished');
});

test('también puede proponerlo el equipo que ha perdido', () => {
  const { results, playing } = setup();
  const id = playing([1, 2]);
  assert.ok(results.propose(id, actor(2), 'blue').ok); // el rojo admite que ganó el azul
  const done = results.confirm(id, actor(1));
  assert.ok(done.ok && done.match.status === 'finished' && done.match.winner === 'blue');
});

test('el resultado no se registra dos veces: segunda propuesta, doble confirmación y clics tardíos', () => {
  const { results, playing, db } = setup();
  const id = playing([1, 2, 3, 4]);
  assert.ok(results.propose(id, actor(1), 'blue').ok);

  const second = results.propose(id, actor(3), 'red');
  assert.ok(!second.ok && second.error === 'wrong_state', 'ya hay una propuesta pendiente');
  assert.equal(second.match?.proposal?.winner, 'blue');

  const twice = results.confirm(id, actor(1));
  assert.ok(!twice.ok && twice.error === 'already_voted');

  assert.ok(results.confirm(id, actor(4)).ok);
  for (const late of [results.confirm(id, actor(3)), results.reject(id, actor(3)), results.propose(id, actor(3), 'red')]) {
    assert.ok(!late.ok && late.error === 'wrong_state');
    assert.equal(late.match?.winner, 'blue', 'el resultado no se mueve');
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM result_proposals WHERE match_id = ?').get(id)!.n, 1);
  assert.throws(() => db.exec(`INSERT INTO result_proposals (match_id, winner, proposed_by, status, created_at) VALUES (${id}, 'red', '1', 'pending', 'x'); INSERT INTO result_proposals (match_id, winner, proposed_by, status, created_at) VALUES (${id}, 'red', '1', 'pending', 'x')`), /UNIQUE/, 'la base de datos no admite dos pendientes');
});

test('rechazar devuelve la partida a «en juego» y se puede volver a proponer', () => {
  const { results, playing } = setup();
  const id = playing([1, 2, 3, 4]);
  results.propose(id, actor(1), 'blue');
  const rejected = results.reject(id, actor(4));
  assert.ok(rejected.ok);
  assert.equal(rejected.match.status, 'in_progress');
  assert.equal(rejected.match.proposal, null);
  assert.deepEqual(rejected.match.rejection, { winner: 'blue', rejectedBy: '4' });

  const again = results.propose(id, actor(4), 'red');
  assert.ok(again.ok);
  assert.equal(again.match.rejection, null);
  assert.deepEqual(again.match.proposal?.confirmedBy, ['4'], 'las confirmaciones de la propuesta anterior no se arrastran');
  const done = results.confirm(id, actor(1));
  assert.ok(done.ok && done.match.winner === 'red');
});

test('quien no juega la partida no puede indicar, confirmar ni rechazar', () => {
  const { results, playing } = setup();
  const id = playing([1, 2]);
  const outsider = results.propose(id, actor(7), 'blue');
  assert.ok(!outsider.ok && outsider.error === 'not_participant');
  results.propose(id, actor(1), 'blue');
  for (const attempt of [results.confirm(id, actor(7)), results.reject(id, actor(7))]) assert.ok(!attempt.ok && attempt.error === 'not_participant');
  assert.equal(results.confirm(999, actor(1)).ok, false);
});

test('no se puede dar resultado a una partida que no ha empezado', () => {
  const { results, matches } = setup();
  const match = matches.create({ ...GUILD, creator: player(1), teamSize: 1 });
  const early = results.propose(match.id, ADMIN, 'blue');
  assert.ok(!early.ok && early.error === 'wrong_state');
  const forced = results.setResult(match.id, ADMIN, 'blue', 'prueba');
  assert.ok(!forced.ok && forced.error === 'wrong_state');
});

test('un administrador que no juega confirma él solo, y queda apuntado en la auditoría', () => {
  const { results, playing } = setup();
  const id = playing([1, 2, 3, 4]);
  results.propose(id, actor(1), 'blue');
  const done = results.confirm(id, ADMIN);
  assert.ok(done.ok);
  assert.equal(done.match.status, 'finished');
  assert.equal(done.match.resultSource, 'admin');
  const [entry] = results.auditTrail(id);
  assert.equal(entry?.action, 'match.result.set');
  assert.equal(entry?.actorId, '99');
  assert.deepEqual(entry?.after, { status: 'finished', winner: 'blue' });
});

test('un administrador que sí juega vota como cualquiera', () => {
  const { results, playing } = setup();
  const id = playing([1, 2, 3, 4]);
  const proposed = results.propose(id, actor(1, true), 'blue');
  assert.ok(proposed.ok && proposed.match.status === 'awaiting_result');
  const again = results.confirm(id, actor(1, true));
  assert.ok(!again.ok && again.error === 'already_voted', 'su permiso no le da la victoria');
  assert.equal(results.auditTrail(id).length, 0);
});

test('administración: fijar el resultado de una partida en juego o con propuesta pendiente', () => {
  const { results, playing, db } = setup();
  const a = playing([1, 2]);
  const notAdmin = results.setResult(a, actor(1), 'blue', 'porque sí');
  assert.ok(!notAdmin.ok && notAdmin.error === 'forbidden');
  const set = results.setResult(a, ADMIN, 'red', 'se fueron sin apuntarlo');
  assert.ok(set.ok && set.match.status === 'finished' && set.match.winner === 'red' && set.match.resultSource === 'admin');

  const b = playing([3, 4]);
  results.propose(b, actor(3), 'blue');
  const over = results.setResult(b, ADMIN, 'red', 'discusión');
  assert.ok(over.ok && over.match.winner === 'red' && over.match.proposal === null);
  assert.equal(db.prepare('SELECT status FROM result_proposals WHERE match_id = ?').get(b)!.status, 'superseded');
  assert.equal(results.auditTrail(b)[0]?.action, 'match.result.set');
});

test('administración: corregir un resultado conserva la fecha y deja el antes y el después', () => {
  const { results, played, stats, tick } = setup();
  const id = played([1, 2, 3, 4], 'blue');
  const before = results.setResult(id, ADMIN, 'blue', 'x');
  assert.ok(!before.ok && before.error === 'same_result');
  const finishedAt = before.match!.finishedAt;
  assert.equal(stats.player('g1', '1').wins, 1);

  tick();
  const fixed = results.setResult(id, ADMIN, 'red', 'se apuntó al revés');
  assert.ok(fixed.ok);
  assert.equal(fixed.match.winner, 'red');
  assert.equal(fixed.match.finishedAt, finishedAt, 'la fecha de la partida no cambia');
  const [entry] = results.auditTrail(id);
  assert.equal(entry?.action, 'match.result.correct');
  assert.deepEqual(entry?.before, { status: 'finished', winner: 'blue' });
  assert.deepEqual(entry?.after, { status: 'finished', winner: 'red' });
  assert.equal(entry?.reason, 'se apuntó al revés');

  // Las estadísticas siguen a la corrección sin recalcular nada.
  assert.deepEqual([stats.player('g1', '1').wins, stats.player('g1', '1').losses], [0, 1]);
  assert.deepEqual([stats.player('g1', '3').wins, stats.player('g1', '3').losses], [1, 0]);
});

test('administración: anular quita la partida de las estadísticas y no se puede repetir', () => {
  const { results, played, stats, matches } = setup();
  const id = played([1, 2], 'blue');
  played([1, 2], 'red');
  assert.equal(stats.player('g1', '1').played, 2);
  const no = results.annul(id, actor(1), 'x');
  assert.ok(!no.ok && no.error === 'forbidden');

  const annulled = results.annul(id, ADMIN, 'era una prueba');
  assert.ok(annulled.ok && annulled.match.status === 'cancelled');
  assert.deepEqual(results.auditTrail(id).map((e) => [e.action, e.before, e.reason]), [['match.annul', { status: 'finished', winner: 'blue' }, 'era una prueba']]);
  const s = stats.player('g1', '1');
  assert.deepEqual([s.played, s.wins, s.losses], [1, 0, 1]);
  assert.equal(stats.history('g1').total, 1);
  assert.equal(stats.ranking('g1').entries.find((r) => r.discordId === '2')?.wins, 1);

  const twice = results.annul(id, ADMIN, 'otra vez');
  assert.ok(!twice.ok && twice.error === 'wrong_state');
  const revive = results.setResult(id, ADMIN, 'blue', 'x');
  assert.ok(!revive.ok && revive.error === 'wrong_state', 'una anulada no vuelve');
  assert.equal(matches.get(id)!.status, 'cancelled');
});

test('estadísticas: partidas, victorias, derrotas, porcentaje, rachas y últimos resultados', () => {
  const { stats, played, playing, results } = setup();
  const empty = stats.player('g1', '1');
  assert.deepEqual(
    { played: empty.played, wins: empty.wins, losses: empty.losses, winRate: empty.winRate, streak: empty.streak, bestWinStreak: empty.bestWinStreak, recent: empty.recent },
    { played: 0, wins: 0, losses: 0, winRate: null, streak: null, bestWinStreak: 0, recent: [] },
  );

  // Jugador 1 siempre en el azul: gana, gana, gana, pierde, gana, gana.
  for (const winner of ['blue', 'blue', 'blue', 'red', 'blue', 'blue'] as const) played([1, 2], winner);
  const one = stats.player('g1', '1');
  assert.deepEqual([one.played, one.wins, one.losses], [6, 5, 1]);
  assert.ok(Math.abs(one.winRate! - 5 / 6) < 1e-9);
  assert.deepEqual(one.streak, { kind: 'win', length: 2 });
  assert.equal(one.bestWinStreak, 3);
  assert.deepEqual(one.recent, ['win', 'win', 'loss', 'win', 'win', 'win'], 'hasta diez, del más reciente al más antiguo');

  const two = stats.player('g1', '2');
  assert.deepEqual([two.played, two.wins, two.losses], [6, 1, 5]);
  assert.deepEqual(two.streak, { kind: 'loss', length: 2 });

  // Lo que no está terminado no cuenta: en juego, pendiente de confirmar, cancelada.
  const live = playing([1, 2]);
  results.propose(live, actor(1), 'blue');
  assert.equal(stats.player('g1', '1').played, 6);
  // Y cada servidor lleva lo suyo.
  played([1, 2], 'red', { guildId: 'g2', guildName: 'Otro' });
  assert.equal(stats.player('g1', '1').played, 6);
  assert.deepEqual([stats.player('g2', '1').played, stats.player('g2', '2').wins], [1, 1]);
  assert.equal(summarize([]).played, 0);
});

test('ranking: por victorias, por porcentaje (con mínimo de partidas) y por partidas jugadas', () => {
  const { stats, played } = setup();
  played([1, 2], 'blue');
  played([1, 2], 'blue');
  played([1, 3], 'blue');
  played([1, 3], 'red');
  played([4, 5], 'blue');
  // 1: 4 jugadas, 3 victorias · 2: 2 y 0 · 3: 2 y 1 · 4: 1 y 1 · 5: 1 y 0
  const wins = stats.ranking('g1').entries;
  assert.deepEqual(wins.map((r) => [r.position, r.discordId, r.wins, r.losses]), [
    [1, '1', 3, 1],
    [2, '4', 1, 0], // con las mismas victorias, antes el mejor porcentaje
    [3, '3', 1, 1],
    [4, '2', 0, 2], // sin victorias, antes quien más ha jugado
    [5, '5', 0, 1],
  ]);
  assert.equal(wins[0]!.winRate, 0.75);
  assert.equal(wins[0]!.displayName, 'Jugador 1');

  assert.equal(MIN_GAMES_FOR_WIN_RATE, 3);
  assert.deepEqual(stats.ranking('g1', 'winrate').entries.map((r) => r.discordId), ['1'], 'con 1 o 2 partidas no se entra en el ranking por porcentaje');
  assert.deepEqual(stats.ranking('g1', 'played').entries.map((r) => r.discordId), ['1', '3', '2', '4', '5']);
  assert.deepEqual(stats.ranking('vacio').entries, []);
});

test('historial: del servidor o de un jugador, de la más reciente a la más antigua, por páginas', () => {
  const { stats, played } = setup();
  for (let i = 0; i < 12; i++) played(i % 2 ? [1, 2] : [3, 4], i % 3 ? 'blue' : 'red');

  const first = stats.history('g1');
  assert.equal(first.total, 12);
  assert.equal(first.pages, 2);
  assert.equal(first.entries.length, PAGE_SIZE);
  assert.deepEqual(first.entries.slice(0, 3).map((e) => e.number), [12, 11, 10]);
  assert.equal(first.entries[0]!.outcome, null);
  const second = stats.history('g1', { page: 2 });
  assert.deepEqual(second.entries.map((e) => e.number), [2, 1]);
  assert.equal(stats.history('g1', { page: 99 }).page, 2, 'una página que no existe se ajusta a la última');

  const mine = stats.history('g1', { discordId: '1' });
  assert.equal(mine.total, 6);
  assert.deepEqual(mine.entries.map((e) => e.number), [12, 10, 8, 6, 4, 2]);
  assert.deepEqual(mine.entries.map((e) => e.outcome), ['win', 'loss', 'win', 'win', 'loss', 'win']);
  assert.ok(mine.entries.every((e) => e.team === 'blue'));
  assert.equal(stats.history('g1', { discordId: '77' }).total, 0);

  assert.deepEqual(paginate([1, 2, 3], 0, 2), { entries: [1, 2], page: 1, pages: 2, total: 3 });
  assert.deepEqual(paginate([], 5), { entries: [], page: 1, pages: 1, total: 0 });
});

test('los resultados sobreviven a un reinicio', () => {
  const { db, played, playing, results } = setup();
  const done = played([1, 2], 'red');
  const pending = playing([3, 4]);
  results.propose(pending, actor(3), 'blue');

  const matches = new MatchService({ db });
  assert.equal(matches.get(done)!.winner, 'red');
  assert.deepEqual(matches.get(pending)!.proposal?.confirmedBy, ['3']);
  const afterRestart = new ResultService({ db }).confirm(pending, actor(4));
  assert.ok(afterRestart.ok && afterRestart.match.status === 'finished');
  assert.equal(new StatsService({ db }).player('g1', '3').wins, 1);
});
