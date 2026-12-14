// Utilidades compartidas por las pruebas: base de datos en memoria, reloj y Riot falsos.

import { openDatabase, type Db } from '../src/db/database.ts';
import { migrate } from '../src/db/migrate.ts';
import type { RiotGateway } from '../src/domain/players/linking-service.ts';
import { RiotApiError, type Mastery, type RankEntry } from '../src/riot/client.ts';
import type { Clock } from '../src/riot/rate-limiter.ts';
import type { Platform } from '../src/riot/routing.ts';

export function testDb(): Db {
  const db = openDatabase(':memory:');
  migrate(db);
  return db;
}

/** Reloj manual: `sleep` no espera, solo adelanta el tiempo. */
export function fakeClock(start = 1_000_000): Clock & { t: number; sleeps: number[] } {
  const clock = {
    t: start,
    sleeps: [] as number[],
    now: () => clock.t,
    sleep: async (ms: number) => {
      clock.sleeps.push(ms);
      clock.t += ms;
    },
  };
  return clock;
}

export type FakeRiotAccount = { puuid: string; gameName: string; tagLine: string; platform: Platform | null; iconId: number; ranks?: RankEntry[]; level?: number; masteries?: Mastery[] };

/** Riot de mentira: cuentas en memoria, con contador de llamadas y fallos programables. */
export function fakeRiot(accounts: FakeRiotAccount[]) {
  const calls: string[] = [];
  const state = { failWith: null as RiotApiError | null, failRanks: false, failMasteries: false };
  const byPuuid = (puuid: string) => {
    const account = accounts.find((a) => a.puuid === puuid);
    if (!account) throw new RiotApiError('not_found', 'no existe', 404);
    return account;
  };
  const guard = (call: string) => {
    calls.push(call);
    if (state.failWith) throw state.failWith;
  };
  const gateway: RiotGateway = {
    async getAccountByRiotId(gameName, tagLine) {
      guard(`account:${gameName}#${tagLine}`);
      const account = accounts.find((a) => a.gameName.toLowerCase() === gameName.toLowerCase() && a.tagLine.toLowerCase() === tagLine.toLowerCase());
      if (!account) throw new RiotApiError('not_found', 'no existe', 404);
      return { puuid: account.puuid, gameName: account.gameName, tagLine: account.tagLine };
    },
    async getLolPlatform(puuid) {
      guard(`platform:${puuid}`);
      return byPuuid(puuid).platform;
    },
    async getSummoner(puuid, platform) {
      guard(`summoner:${puuid}@${platform}`);
      const account = byPuuid(puuid);
      if (account.platform !== platform) throw new RiotApiError('not_found', 'sin invocador', 404);
      return { puuid, profileIconId: account.iconId, summonerLevel: account.level ?? 100 };
    },
    async getRanks(puuid) {
      guard(`ranks:${puuid}`);
      if (state.failRanks) throw new RiotApiError('unavailable', 'caído', 503);
      return byPuuid(puuid).ranks ?? [];
    },
    async getTopMasteries(puuid, _platform, count = 3) {
      guard(`masteries:${puuid}`);
      if (state.failMasteries) throw new RiotApiError('unavailable', 'caído', 503);
      return (byPuuid(puuid).masteries ?? []).slice(0, count);
    },
  };
  return { gateway, calls, state, accounts };
}
