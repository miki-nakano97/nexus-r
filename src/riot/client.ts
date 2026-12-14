// Cliente de la API oficial de Riot. Solo usa endpoints documentados:
//   account-v1   /riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}
//                /riot/account/v1/region/by-game/lol/by-puuid/{puuid}
//   summoner-v4  /lol/summoner/v4/summoners/by-puuid/{puuid}
//   league-v4    /lol/league/v4/entries/by-puuid/{puuid}
//   champion-mastery-v4  /lol/champion-mastery/v4/champion-masteries/by-puuid/{puuid}/top
// Respeta los límites (RateLimiter por host), obedece Retry-After en los 429 y valida cada respuesta.

import { z } from 'zod';
import { RateLimiter, systemClock, type Clock, type RateWindow } from './rate-limiter.ts';
import { isPlatform, type AccountRegion, type Platform } from './routing.ts';

export type RiotErrorKind = 'not_found' | 'unauthorized' | 'rate_limited' | 'unavailable' | 'invalid_response';

export class RiotApiError extends Error {
  override readonly name = 'RiotApiError';
  readonly kind: RiotErrorKind;
  readonly status: number | null;

  constructor(kind: RiotErrorKind, message: string, status: number | null = null) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export const isRiotError = (error: unknown, kind?: RiotErrorKind): error is RiotApiError => error instanceof RiotApiError && (!kind || error.kind === kind);

export type RiotAccountDto = { puuid: string; gameName: string; tagLine: string };
export type SummonerDto = { puuid: string; profileIconId: number; summonerLevel: number };
/** Maestría con un campeón. `championId` es la clave numérica de Data Dragon. */
export type Mastery = { championId: number; level: number; points: number };
export type RankEntry = { queue: string; tier: string; division: string; lp: number; wins: number; losses: number };

const accountSchema = z.object({ puuid: z.string().min(1), gameName: z.string().optional(), tagLine: z.string().optional() });
const accountRegionSchema = z.object({ region: z.string() });
const summonerSchema = z.object({ puuid: z.string().min(1), profileIconId: z.number().int(), summonerLevel: z.number() });
const leagueEntriesSchema = z.array(
  z.object({
    queueType: z.string(),
    tier: z.string().optional(),
    rank: z.string().optional(),
    leaguePoints: z.number().default(0),
    wins: z.number().default(0),
    losses: z.number().default(0),
  }),
);

const masteriesSchema = z.array(z.object({ championId: z.number().int(), championLevel: z.number().int(), championPoints: z.number() }));

type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

export type RiotClientOptions = {
  apiKey: string;
  fetch?: FetchLike;
  clock?: Clock;
  windows?: readonly RateWindow[];
  timeoutMs?: number;
  /** Espera máxima que se acepta de un Retry-After antes de rendirse. */
  maxRetryAfterMs?: number;
  /** Aviso de cada fallo que no sea un simple «no existe»: clave caducada, límites, Riot caído. */
  onFailure?: (error: RiotApiError, endpoint: string) => void;
};

const MAX_ATTEMPTS = 3;

export class RiotClient {
  private readonly apiKey: string;
  private readonly fetch: FetchLike;
  private readonly clock: Clock;
  private readonly windows: readonly RateWindow[] | undefined;
  private readonly timeoutMs: number;
  private readonly maxRetryAfterMs: number;
  private readonly onFailure: RiotClientOptions['onFailure'];
  private readonly limiters = new Map<string, RateLimiter>();

  constructor(options: RiotClientOptions) {
    this.apiKey = options.apiKey;
    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.clock = options.clock ?? systemClock;
    this.windows = options.windows;
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? 10_000;
    this.onFailure = options.onFailure;
  }

  /** Riot ID → cuenta (PUUID). Lanza `not_found` si ese Riot ID no existe. */
  async getAccountByRiotId(gameName: string, tagLine: string, region: AccountRegion): Promise<RiotAccountDto> {
    const dto = await this.request(region, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`, accountSchema);
    return { puuid: dto.puuid, gameName: dto.gameName ?? gameName, tagLine: dto.tagLine ?? tagLine };
  }

  /** En qué plataforma juega a LoL esa cuenta, o null si Riot no lo sabe. */
  async getLolPlatform(puuid: string, region: AccountRegion): Promise<Platform | null> {
    try {
      const dto = await this.request(region, `/riot/account/v1/region/by-game/lol/by-puuid/${encodeURIComponent(puuid)}`, accountRegionSchema);
      const platform = dto.region.toLowerCase();
      return isPlatform(platform) ? platform : null;
    } catch (error) {
      if (isRiotError(error, 'not_found')) return null;
      throw error;
    }
  }

  /** Icono y nivel. Lanza `not_found` si la cuenta no tiene invocador en esa plataforma. */
  async getSummoner(puuid: string, platform: Platform): Promise<SummonerDto> {
    return this.request(platform, `/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(puuid)}`, summonerSchema);
  }

  /** Clasificatorias de la cuenta. Sin clasificar = lista vacía. */
  async getRanks(puuid: string, platform: Platform): Promise<RankEntry[]> {
    const entries = await this.request(platform, `/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`, leagueEntriesSchema);
    return entries.flatMap((e) => (e.tier && e.rank ? [{ queue: e.queueType, tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses }] : []));
  }

  /** Los campeones con más maestría de la cuenta, del primero al último. Sin partidas = lista vacía. */
  async getTopMasteries(puuid: string, platform: Platform, count = 3): Promise<Mastery[]> {
    const entries = await this.request(platform, `/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/top?count=${Math.min(Math.max(Math.trunc(count), 1), 10)}`, masteriesSchema);
    return entries.map((e) => ({ championId: e.championId, level: e.championLevel, points: e.championPoints }));
  }

  private limiterFor(host: string): RateLimiter {
    let limiter = this.limiters.get(host);
    if (!limiter) {
      limiter = new RateLimiter(this.windows, this.clock);
      this.limiters.set(host, limiter);
    }
    return limiter;
  }

  private async request<T>(host: string, path: string, schema: z.ZodType<T>): Promise<T> {
    // Solo el nombre del servicio: nunca se apunta la ruta completa, que lleva Riot ID o PUUID.
    const endpoint = path.split('/').slice(1, 4).join('/');
    try {
      return await this.send(host, path, endpoint, schema);
    } catch (error) {
      if (isRiotError(error) && error.kind !== 'not_found') this.onFailure?.(error, endpoint);
      throw error;
    }
  }

  private async send<T>(host: string, path: string, endpoint: string, schema: z.ZodType<T>): Promise<T> {
    const limiter = this.limiterFor(host);
    const url = `https://${host}.api.riotgames.com${path}`;

    for (let attempt = 1; ; attempt++) {
      await limiter.acquire();
      const last = attempt >= MAX_ATTEMPTS;

      let response: Awaited<ReturnType<FetchLike>>;
      try {
        response = await this.fetch(url, { headers: { 'X-Riot-Token': this.apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs) });
      } catch {
        if (last) throw new RiotApiError('unavailable', `Riot no responde (${endpoint}).`);
        await this.clock.sleep(500 * attempt);
        continue;
      }

      const { status } = response;
      if (status === 200) {
        const parsed = schema.safeParse(await response.json().catch(() => null));
        if (!parsed.success) throw new RiotApiError('invalid_response', `Respuesta inesperada de Riot (${endpoint}).`, status);
        return parsed.data;
      }
      if (status === 404) throw new RiotApiError('not_found', `Riot no encuentra ese dato (${endpoint}).`, status);
      if (status === 401 || status === 403) throw new RiotApiError('unauthorized', 'La clave de la API de Riot no es válida o ha caducado.', status);
      if (status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        const waitMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : 1_000;
        limiter.penalize(waitMs);
        if (last || waitMs > this.maxRetryAfterMs) throw new RiotApiError('rate_limited', 'Riot ha limitado las peticiones. Prueba dentro de un momento.', status);
        continue;
      }
      if (status >= 500 && !last) {
        await this.clock.sleep(500 * attempt);
        continue;
      }
      throw new RiotApiError('unavailable', `Riot ha respondido ${status} (${endpoint}).`, status);
    }
  }
}
