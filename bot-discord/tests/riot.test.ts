import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRiotError, RiotClient } from '../src/riot/client.ts';
import { DataDragon } from '../src/riot/ddragon.ts';
import { RateLimiter } from '../src/riot/rate-limiter.ts';
import { accountRegionOf, parseRiotId, PLATFORMS, regionOf } from '../src/riot/routing.ts';
import { fakeClock } from './helpers.ts';

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | Error;

/** fetch de mentira: responde en orden y apunta cada petición. */
function fakeFetch(replies: Reply[]) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (url: string, init: { headers: Record<string, string> }) => {
    requests.push({ url, headers: init.headers });
    const reply = replies.shift();
    if (!reply) throw new Error('sin respuesta preparada');
    if (reply instanceof Error) throw reply;
    return {
      status: reply.status,
      headers: { get: (name: string) => reply.headers?.[name.toLowerCase()] ?? null },
      json: async () => reply.body,
    };
  };
  return { fetch, requests };
}

const client = (replies: Reply[], clock = fakeClock()) => {
  const net = fakeFetch(replies);
  return { riot: new RiotClient({ apiKey: 'RGAPI-prueba', fetch: net.fetch, clock }), clock, ...net };
};

test('parseRiotId acepta nombres con espacios y rechaza lo que no es un Riot ID', () => {
  assert.deepEqual(parseRiotId('Miki#EUW'), { gameName: 'Miki', tagLine: 'EUW' });
  assert.deepEqual(parseRiotId('  Hide on  bush #KR1 '), { gameName: 'Hide on bush', tagLine: 'KR1' });
  assert.deepEqual(parseRiotId('Ñandú#1234'), { gameName: 'Ñandú', tagLine: '1234' });
  for (const bad of ['Miki', '#EUW', 'Miki#', 'ab#EUW', 'Miki#demasiado', 'Miki#E W', 'x'.repeat(17) + '#EUW']) assert.equal(parseRiotId(bad), null, bad);
});

test('cada plataforma tiene región, y account-v1 nunca usa sea', () => {
  for (const platform of PLATFORMS) {
    assert.ok(['americas', 'asia', 'europe', 'sea'].includes(regionOf(platform)));
    assert.notEqual(accountRegionOf(platform), 'sea');
  }
  assert.equal(regionOf('euw1'), 'europe');
  assert.equal(accountRegionOf('oc1'), 'asia');
});

test('el limitador deja pasar la ráfaga y hace esperar a la siguiente', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter([{ limit: 3, ms: 1_000 }], clock);
  const start = clock.t;
  for (let i = 0; i < 3; i++) await limiter.acquire();
  assert.equal(clock.t, start, 'las tres primeras salen al instante');
  await limiter.acquire();
  assert.ok(clock.t - start >= 1_000, 'la cuarta espera a que se libere la ventana');
});

test('el limitador respeta todas las ventanas a la vez y el orden de llegada', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter([{ limit: 2, ms: 1_000 }, { limit: 3, ms: 10_000 }], clock);
  const start = clock.t;
  const order: number[] = [];
  await Promise.all([1, 2, 3, 4].map((n) => limiter.acquire().then(() => order.push(n))));
  assert.deepEqual(order, [1, 2, 3, 4]);
  assert.ok(clock.t - start >= 10_000, 'la cuarta espera a la ventana larga');
});

test('penalize bloquea hasta que pasa el tiempo indicado', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter([{ limit: 10, ms: 1_000 }], clock);
  const start = clock.t;
  limiter.penalize(5_000);
  await limiter.acquire();
  assert.ok(clock.t - start >= 5_000);
});

test('la cuenta se pide al host regional, con la clave en la cabecera y el nombre codificado', async () => {
  const { riot, requests } = client([{ status: 200, body: { puuid: 'p1', gameName: 'Hide on bush', tagLine: 'KR1' } }]);
  const account = await riot.getAccountByRiotId('Hide on bush', 'KR1', 'asia');
  assert.equal(account.puuid, 'p1');
  assert.equal(requests[0]!.url, 'https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Hide%20on%20bush/KR1');
  assert.equal(requests[0]!.headers['X-Riot-Token'], 'RGAPI-prueba');
  assert.ok(!requests[0]!.url.includes('RGAPI'), 'la clave nunca va en la URL');
});

test('invocador y rango van al host de plataforma', async () => {
  const { riot, requests } = client([
    { status: 200, body: { puuid: 'p1', profileIconId: 7, summonerLevel: 300, revisionDate: 1 } },
    { status: 200, body: [{ queueType: 'RANKED_SOLO_5x5', tier: 'GOLD', rank: 'II', leaguePoints: 40, wins: 10, losses: 8, puuid: 'p1' }, { queueType: 'RARO' }] },
  ]);
  assert.equal((await riot.getSummoner('p1', 'euw1')).profileIconId, 7);
  assert.deepEqual(await riot.getRanks('p1', 'euw1'), [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }]);
  assert.equal(requests[0]!.url, 'https://euw1.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/p1');
  assert.equal(requests[1]!.url, 'https://euw1.api.riotgames.com/lol/league/v4/entries/by-puuid/p1');
});

test('la plataforma de LoL se normaliza y lo desconocido da null', async () => {
  const { riot } = client([{ status: 200, body: { puuid: 'p', game: 'lol', region: 'EUW1' } }, { status: 200, body: { region: 'marte' } }, { status: 404 }]);
  assert.equal(await riot.getLolPlatform('p', 'europe'), 'euw1');
  assert.equal(await riot.getLolPlatform('p', 'europe'), null);
  assert.equal(await riot.getLolPlatform('p', 'europe'), null);
});

test('404, clave caducada y respuesta rara se distinguen', async () => {
  const { riot } = client([{ status: 404 }, { status: 403 }, { status: 401 }, { status: 200, body: { sin: 'puuid' } }]);
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'not_found'));
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'unauthorized'));
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'unauthorized'));
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'invalid_response'));
});

test('un 429 espera lo que dice Retry-After y reintenta', async () => {
  const { riot, clock, requests } = client([{ status: 429, headers: { 'retry-after': '3' } }, { status: 200, body: { puuid: 'p', profileIconId: 1, summonerLevel: 1 } }]);
  const start = clock.t;
  assert.equal((await riot.getSummoner('p', 'euw1')).profileIconId, 1);
  assert.equal(requests.length, 2);
  assert.ok(clock.t - start >= 3_000);
});

test('un Retry-After demasiado largo no bloquea al usuario: falla enseguida', async () => {
  const { riot, requests } = client([{ status: 429, headers: { 'retry-after': '120' } }]);
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'rate_limited'));
  assert.equal(requests.length, 1);
});

test('los 429 seguidos se rinden al tercer intento', async () => {
  const again = { status: 429, headers: { 'retry-after': '1' } };
  const { riot, requests } = client([again, again, again]);
  await assert.rejects(riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'rate_limited'));
  assert.equal(requests.length, 3);
});

test('un fallo de red o un 5xx se reintenta; si persiste, no disponible', async () => {
  const ok = { status: 200, body: { puuid: 'p', profileIconId: 2, summonerLevel: 1 } };
  const first = client([new Error('ECONNRESET'), { status: 503 }, ok]);
  assert.equal((await first.riot.getSummoner('p', 'euw1')).profileIconId, 2);

  const second = client([{ status: 500 }, { status: 502 }, { status: 503 }]);
  await assert.rejects(second.riot.getSummoner('p', 'euw1'), (e) => isRiotError(e, 'unavailable'));
  assert.equal(second.requests.length, 3);
});

test('los mensajes de error no contienen la clave', async () => {
  const { riot } = client([{ status: 403 }]);
  try {
    await riot.getSummoner('p', 'euw1');
    assert.fail('debía fallar');
  } catch (error) {
    assert.ok(!JSON.stringify({ m: (error as Error).message, s: (error as Error).stack }).includes('RGAPI-prueba'));
  }
});

test('Data Dragon: usa la última versión, la guarda 6 h y aguanta los fallos', async () => {
  let calls = 0;
  let t = 0;
  let fail = false;
  const dd = new DataDragon(async () => {
    calls++;
    if (fail) throw new Error('caído');
    return ['17.1.1', '16.24.1'];
  }, () => t);
  t = 10_000_000;
  assert.equal(await dd.profileIconUrl(7), 'https://ddragon.leagueoflegends.com/cdn/17.1.1/img/profileicon/7.png');
  await dd.profileIconUrl(8);
  assert.equal(calls, 1);
  t += 7 * 60 * 60 * 1_000;
  fail = true;
  assert.match(await dd.profileIconUrl(9), /17\.1\.1/);
  assert.equal(calls, 2);
});
