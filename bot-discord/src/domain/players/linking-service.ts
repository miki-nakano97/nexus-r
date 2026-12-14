// Vinculación de una cuenta de Discord con una cuenta de Riot.
//
// Cómo se demuestra que la cuenta es tuya: Riot solo ofrece su inicio de sesión (RSO) a
// productos con clave de producción, así que se usa un reto con datos oficiales: el bot pide
// ponerse un icono de perfil concreto (de los básicos que tiene todo el mundo) y comprueba
// con summoner-v4 que el icono ha cambiado. Solo quien controla la cuenta puede hacerlo.
//
// Esta capa no sabe nada de Discord: devuelve resultados que la capa de Discord convierte
// en mensajes.

import { recordAudit } from '../../audit/audit-log.ts';
import { isUniqueViolation, transaction, type Db } from '../../db/database.ts';
import { isRiotError, type Mastery, type RankEntry, type RiotAccountDto, type RiotErrorKind, type SummonerDto } from '../../riot/client.ts';
import { accountRegionOf, parseRiotId, type AccountRegion, type Platform } from '../../riot/routing.ts';
import { PlayerRepository, type LinkChallenge, type RiotAccount, type RiotProfile } from './player-repository.ts';

/** Lo que esta capa necesita de Riot. `RiotClient` lo cumple; las pruebas usan uno falso. */
export type RiotGateway = {
  getAccountByRiotId(gameName: string, tagLine: string, region: AccountRegion): Promise<RiotAccountDto>;
  getLolPlatform(puuid: string, region: AccountRegion): Promise<Platform | null>;
  getSummoner(puuid: string, platform: Platform): Promise<SummonerDto>;
  getRanks(puuid: string, platform: Platform): Promise<RankEntry[]>;
  getTopMasteries(puuid: string, platform: Platform, count?: number): Promise<Mastery[]>;
};

/** Cuántos campeones con más maestría se guardan de cada cuenta. */
export const TOP_MASTERIES = 3;

/** Iconos básicos que tienen todas las cuentas (0–28). */
export const STARTER_ICONS: readonly number[] = Array.from({ length: 29 }, (_, i) => i);
export const CHALLENGE_MINUTES = 10;
export const RANKS_MAX_AGE_MS = 30 * 60 * 1_000;

/**
 * Riot tarda en reflejar un cambio de icono (medido el 14/12/2026: entre medio minuto y
 * minuto y medio). En vez de hacer que el jugador pulse una y otra vez, el bot vuelve a
 * mirar él solo con estas esperas: 10 consultas en 90 segundos como mucho.
 */
export const CONFIRM_WAIT_SCHEDULE_MS: readonly number[] = [3_000, 5_000, 7_000, 10_000, 10_000, 10_000, 15_000, 15_000, 15_000];

type RiotFailure = { ok: false; error: 'riot_error'; kind: RiotErrorKind };

export type StartLinkResult =
  | { ok: true; challenge: LinkChallenge }
  | { ok: false; error: 'riot_disabled' | 'invalid_riot_id' | 'riot_id_not_found' }
  | { ok: false; error: 'already_linked'; account: RiotAccount }
  | { ok: false; error: 'account_taken' }
  | { ok: false; error: 'no_lol_account'; platform: Platform }
  | RiotFailure;

export type ConfirmLinkResult =
  | { ok: true; account: RiotAccount }
  | { ok: false; error: 'riot_disabled' | 'no_challenge' | 'expired' | 'account_taken' }
  | { ok: false; error: 'already_linked'; account: RiotAccount }
  | { ok: false; error: 'icon_mismatch'; challenge: LinkChallenge; currentIconId: number }
  | RiotFailure;

export type WaitingConfirmResult = ConfirmLinkResult | { ok: false; error: 'already_checking' };

export type UnlinkResult ={ ok: true; account: RiotAccount } | { ok: false; error: 'not_linked' };

export type LinkingOptions = {
  db: Db;
  riot: RiotGateway | null;
  defaultPlatform: Platform;
  now?: () => Date;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export class LinkingService {
  private readonly db: Db;
  private readonly repo: PlayerRepository;
  private readonly riot: RiotGateway | null;
  private readonly defaultPlatform: Platform;
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  /** Jugadores con una comprobación en curso (solo en memoria: si el bot se reinicia, vuelven a pulsar). */
  private readonly checking = new Set<string>();

  constructor(options: LinkingOptions) {
    this.db = options.db;
    this.repo = new PlayerRepository(options.db);
    this.riot = options.riot;
    this.defaultPlatform = options.defaultPlatform;
    this.now = options.now ?? (() => new Date());
    this.random = options.random ?? Math.random;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get enabled(): boolean {
    return this.riot !== null;
  }

  getAccount(discordId: string): RiotAccount | null {
    return this.repo.getActiveAccount(discordId);
  }

  /** Paso 1: busca la cuenta en Riot y crea el reto del icono. No vincula nada todavía. */
  async startLink(input: { discordId: string; displayName: string; riotId: string; platform?: Platform | null }): Promise<StartLinkResult> {
    if (!this.riot) return { ok: false, error: 'riot_disabled' };
    const riotId = parseRiotId(input.riotId);
    if (!riotId) return { ok: false, error: 'invalid_riot_id' };

    const existing = this.repo.getActiveAccount(input.discordId);
    if (existing) return { ok: false, error: 'already_linked', account: existing };

    try {
      const region = accountRegionOf(input.platform ?? this.defaultPlatform);
      const account = await this.riot.getAccountByRiotId(riotId.gameName, riotId.tagLine, region).catch((error: unknown) => {
        if (isRiotError(error, 'not_found')) return null;
        throw error;
      });
      if (!account) return { ok: false, error: 'riot_id_not_found' };

      const owner = this.repo.getActiveAccountByPuuid(account.puuid);
      if (owner) return owner.discordId === input.discordId ? { ok: false, error: 'already_linked', account: owner } : { ok: false, error: 'account_taken' };

      const platform = input.platform ?? (await this.riot.getLolPlatform(account.puuid, region)) ?? this.defaultPlatform;
      const summoner = await this.riot.getSummoner(account.puuid, platform).catch((error: unknown) => {
        if (isRiotError(error, 'not_found')) return null;
        throw error;
      });
      if (!summoner) return { ok: false, error: 'no_lol_account', platform };

      const candidates = STARTER_ICONS.filter((icon) => icon !== summoner.profileIconId);
      const requiredIconId = candidates[Math.floor(this.random() * candidates.length)]!;
      const now = this.now();
      const challenge: LinkChallenge = {
        discordId: input.discordId,
        puuid: account.puuid,
        gameName: account.gameName,
        tagLine: account.tagLine,
        platform,
        requiredIconId,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + CHALLENGE_MINUTES * 60_000).toISOString(),
      };
      transaction(this.db, () => {
        this.repo.upsertPlayer(input.discordId, input.displayName, now);
        this.repo.saveChallenge(challenge);
      });
      return { ok: true, challenge };
    } catch (error) {
      if (isRiotError(error)) return { ok: false, error: 'riot_error', kind: error.kind };
      throw error;
    }
  }

  /** Paso 2: comprueba el icono y, si coincide, crea el vínculo. Pulsarlo dos veces no duplica nada. */
  async confirmLink(discordId: string): Promise<ConfirmLinkResult> {
    if (!this.riot) return { ok: false, error: 'riot_disabled' };

    const challenge = this.repo.getChallenge(discordId);
    if (!challenge) {
      const account = this.repo.getActiveAccount(discordId);
      return account ? { ok: false, error: 'already_linked', account } : { ok: false, error: 'no_challenge' };
    }
    if (Date.parse(challenge.expiresAt) <= this.now().getTime()) {
      this.repo.deleteChallenge(discordId);
      return { ok: false, error: 'expired' };
    }

    let ranks: RankEntry[];
    let profile: RiotProfile;
    try {
      const summoner = await this.riot.getSummoner(challenge.puuid, challenge.platform);
      if (summoner.profileIconId !== challenge.requiredIconId) return { ok: false, error: 'icon_mismatch', challenge, currentIconId: summoner.profileIconId };
      // El rango y la maestría son extras: si Riot falla aquí, la vinculación sigue adelante.
      const [ranked, masteries] = await Promise.all([this.riot.getRanks(challenge.puuid, challenge.platform).catch(() => []), this.riot.getTopMasteries(challenge.puuid, challenge.platform, TOP_MASTERIES).catch(() => [])]);
      ranks = ranked;
      profile = { level: summoner.summonerLevel, iconId: summoner.profileIconId, masteries, updatedAt: this.now().toISOString() };
    } catch (error) {
      if (isRiotError(error)) return { ok: false, error: 'riot_error', kind: error.kind };
      throw error;
    }

    // Tras los `await` todo pudo cambiar: se vuelve a comprobar dentro de la transacción.
    const now = this.now();
    try {
      return transaction(this.db, (): ConfirmLinkResult => {
        const mine = this.repo.getActiveAccount(discordId);
        if (mine) return { ok: false, error: 'already_linked', account: mine };
        if (!this.repo.deleteChallenge(discordId)) return { ok: false, error: 'no_challenge' };
        const account = this.repo.insertAccount({ discordId, puuid: challenge.puuid, gameName: challenge.gameName, tagLine: challenge.tagLine, platform: challenge.platform, verification: 'icon', ranks, profile }, now);
        recordAudit(this.db, { actorId: discordId, action: 'riot_account.link', entityType: 'riot_account', entityId: String(account.id), after: { puuid: account.puuid, riotId: `${account.gameName}#${account.tagLine}`, platform: account.platform }, at: now });
        return { ok: true, account };
      });
    } catch (error) {
      // Otro usuario verificó la misma cuenta de Riot justo antes: el índice único lo impide.
      if (isUniqueViolation(error)) return { ok: false, error: 'account_taken' };
      throw error;
    }
  }

  /**
   * Como `confirmLink`, pero si Riot aún enseña el icono anterior espera y vuelve a mirar
   * (ver CONFIRM_WAIT_SCHEDULE_MS). `onWaiting` se llama una vez, al empezar a esperar, para
   * que la interfaz pueda decir «comprobando». Una sola comprobación por jugador a la vez.
   */
  async confirmLinkWaiting(discordId: string, onWaiting?: (challenge: LinkChallenge) => Promise<void> | void, schedule: readonly number[] = CONFIRM_WAIT_SCHEDULE_MS): Promise<WaitingConfirmResult> {
    if (this.checking.has(discordId)) return { ok: false, error: 'already_checking' };
    this.checking.add(discordId);
    try {
      let result = await this.confirmLink(discordId);
      if (!result.ok && result.error === 'icon_mismatch') await onWaiting?.(result.challenge);
      for (const ms of schedule) {
        if (result.ok || result.error !== 'icon_mismatch') break;
        await this.sleep(ms);
        result = await this.confirmLink(discordId);
      }
      return result;
    } finally {
      this.checking.delete(discordId);
    }
  }

  cancelLink(discordId: string): boolean {
    return this.repo.deleteChallenge(discordId);
  }

  /** `actorId` es quien lo pide: el propio jugador o, más adelante, un administrador. */
  unlink(discordId: string, actorId: string = discordId, reason: string | null = null): UnlinkResult {
    const now = this.now();
    return transaction(this.db, (): UnlinkResult => {
      const account = this.repo.getActiveAccount(discordId);
      if (!account || !this.repo.markUnlinked(account.id, now)) return { ok: false, error: 'not_linked' };
      recordAudit(this.db, { actorId, action: 'riot_account.unlink', entityType: 'riot_account', entityId: String(account.id), before: { puuid: account.puuid, riotId: `${account.gameName}#${account.tagLine}`, platform: account.platform }, reason, at: now });
      return { ok: true, account: { ...account, unlinkedAt: now.toISOString() } };
    });
  }

  /** Cuenta con el rango al día (se vuelve a pedir a Riot si tiene más de 30 minutos). Si Riot falla, el guardado. */
  async getAccountWithFreshRanks(discordId: string): Promise<RiotAccount | null> {
    const account = this.repo.getActiveAccount(discordId);
    if (!account || !this.riot) return account;
    const age = (iso: string | null) => (iso ? this.now().getTime() - Date.parse(iso) : Infinity);
    if (age(account.ranksUpdatedAt) < RANKS_MAX_AGE_MS && age(account.profile.updatedAt) < RANKS_MAX_AGE_MS) return account;

    // Las tres consultas son independientes: lo que falle se queda con su valor anterior.
    const [ranks, summoner, masteries] = await Promise.allSettled([
      this.riot.getRanks(account.puuid, account.platform),
      this.riot.getSummoner(account.puuid, account.platform),
      this.riot.getTopMasteries(account.puuid, account.platform, TOP_MASTERIES),
    ]);
    for (const result of [ranks, summoner, masteries]) if (result.status === 'rejected' && !isRiotError(result.reason)) throw result.reason;
    if (ranks.status === 'rejected' && summoner.status === 'rejected' && masteries.status === 'rejected') return account;

    const at = this.now().toISOString();
    const fresh = {
      ranks: ranks.status === 'fulfilled' ? ranks.value : account.ranks,
      ranksUpdatedAt: ranks.status === 'fulfilled' ? at : account.ranksUpdatedAt,
      profile: {
        level: summoner.status === 'fulfilled' ? summoner.value.summonerLevel : account.profile.level,
        iconId: summoner.status === 'fulfilled' ? summoner.value.profileIconId : account.profile.iconId,
        masteries: masteries.status === 'fulfilled' ? masteries.value : account.profile.masteries,
        updatedAt: summoner.status === 'fulfilled' || masteries.status === 'fulfilled' ? at : account.profile.updatedAt,
      },
    };
    this.repo.updateRiotData(account.id, fresh);
    return { ...account, ...fresh };
  }
}
