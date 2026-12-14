// Persistencia de jugadores, cuentas de Riot y retos de vinculación.
// Es el único sitio con SQL sobre estas tablas.

import { z } from 'zod';
import type { Db, Row } from '../../db/database.ts';
import type { Mastery, RankEntry } from '../../riot/client.ts';
import { isPlatform, type Platform } from '../../riot/routing.ts';

export type Player = { discordId: string; displayName: string };

/** Lo que Riot dice de la cuenta además de la clasificación. `updatedAt` null = todavía no se ha pedido. */
export type RiotProfile = { level: number | null; iconId: number | null; masteries: Mastery[]; updatedAt: string | null };
export const EMPTY_PROFILE: RiotProfile = { level: null, iconId: null, masteries: [], updatedAt: null };

export type RiotAccount = {
  id: number;
  discordId: string;
  puuid: string;
  gameName: string;
  tagLine: string;
  platform: Platform;
  verification: string;
  verifiedAt: string;
  linkedAt: string;
  unlinkedAt: string | null;
  ranks: RankEntry[];
  ranksUpdatedAt: string | null;
  profile: RiotProfile;
};

export type LinkChallenge = {
  discordId: string;
  puuid: string;
  gameName: string;
  tagLine: string;
  platform: Platform;
  requiredIconId: number;
  createdAt: string;
  expiresAt: string;
};

export type NewAccount = Pick<RiotAccount, 'discordId' | 'puuid' | 'gameName' | 'tagLine' | 'platform' | 'verification' | 'ranks'> & { profile?: RiotProfile };

const ranksSchema = z.array(z.object({ queue: z.string(), tier: z.string(), division: z.string(), lp: z.number(), wins: z.number(), losses: z.number() }));

const profileSchema = z.object({
  level: z.number().nullable().default(null),
  iconId: z.number().nullable().default(null),
  masteries: z.array(z.object({ championId: z.number(), level: z.number(), points: z.number() })).default([]),
  updatedAt: z.string().nullable().default(null),
});

function parseProfile(value: unknown): RiotProfile {
  try {
    const parsed = profileSchema.safeParse(JSON.parse(String(value ?? '{}')));
    return parsed.success ? parsed.data : EMPTY_PROFILE;
  } catch {
    return EMPTY_PROFILE;
  }
}

function platformOf(value: unknown): Platform {
  if (!isPlatform(value)) throw new Error(`Plataforma desconocida en la base de datos: ${String(value)}`);
  return value;
}

function parseRanks(value: unknown): RankEntry[] {
  try {
    const parsed = ranksSchema.safeParse(JSON.parse(String(value)));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

const toAccount = (row: Row): RiotAccount => ({
  id: Number(row.id),
  discordId: String(row.discord_id),
  puuid: String(row.puuid),
  gameName: String(row.game_name),
  tagLine: String(row.tag_line),
  platform: platformOf(row.platform),
  verification: String(row.verification),
  verifiedAt: String(row.verified_at),
  linkedAt: String(row.linked_at),
  unlinkedAt: row.unlinked_at === null ? null : String(row.unlinked_at),
  ranks: parseRanks(row.ranks),
  ranksUpdatedAt: row.ranks_updated_at === null ? null : String(row.ranks_updated_at),
  profile: parseProfile(row.profile),
});

const toChallenge = (row: Row): LinkChallenge => ({
  discordId: String(row.discord_id),
  puuid: String(row.puuid),
  gameName: String(row.game_name),
  tagLine: String(row.tag_line),
  platform: platformOf(row.platform),
  requiredIconId: Number(row.required_icon_id),
  createdAt: String(row.created_at),
  expiresAt: String(row.expires_at),
});

export class PlayerRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  upsertPlayer(discordId: string, displayName: string, now: Date): void {
    const at = now.toISOString();
    this.db
      .prepare(
        `INSERT INTO players (discord_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(discord_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at`,
      )
      .run(discordId, displayName, at, at);
  }

  getPlayer(discordId: string): Player | null {
    const row = this.db.prepare('SELECT discord_id, display_name FROM players WHERE discord_id = ?').get(discordId);
    return row ? { discordId: String(row.discord_id), displayName: String(row.display_name) } : null;
  }

  getActiveAccount(discordId: string): RiotAccount | null {
    const row = this.db.prepare('SELECT * FROM riot_accounts WHERE discord_id = ? AND unlinked_at IS NULL').get(discordId);
    return row ? toAccount(row) : null;
  }

  getActiveAccountByPuuid(puuid: string): RiotAccount | null {
    const row = this.db.prepare('SELECT * FROM riot_accounts WHERE puuid = ? AND unlinked_at IS NULL').get(puuid);
    return row ? toAccount(row) : null;
  }

  /** Lanza un error de restricción UNIQUE si el usuario o la cuenta ya tienen un vínculo activo. */
  insertAccount(account: NewAccount, now: Date): RiotAccount {
    const at = now.toISOString();
    const row = this.db
      .prepare(
        `INSERT INTO riot_accounts (discord_id, puuid, game_name, tag_line, platform, verification, verified_at, linked_at, ranks, ranks_updated_at, profile)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .get(account.discordId, account.puuid, account.gameName, account.tagLine, account.platform, account.verification, at, at, JSON.stringify(account.ranks), at, JSON.stringify(account.profile ?? EMPTY_PROFILE));
    return toAccount(row!);
  }

  /** Devuelve false si la cuenta ya no estaba activa (por ejemplo, dos clics seguidos). */
  markUnlinked(accountId: number, now: Date): boolean {
    const result = this.db.prepare('UPDATE riot_accounts SET unlinked_at = ? WHERE id = ? AND unlinked_at IS NULL').run(now.toISOString(), accountId);
    return Number(result.changes) === 1;
  }

  /** Guarda lo último que ha dicho Riot de la cuenta (clasificación y perfil). */
  updateRiotData(accountId: number, data: { ranks: RankEntry[]; ranksUpdatedAt: string | null; profile: RiotProfile }): void {
    this.db.prepare('UPDATE riot_accounts SET ranks = ?, ranks_updated_at = ?, profile = ? WHERE id = ?').run(JSON.stringify(data.ranks), data.ranksUpdatedAt, JSON.stringify(data.profile), accountId);
  }

  saveChallenge(challenge: LinkChallenge): void {
    this.db
      .prepare(
        `INSERT INTO link_challenges (discord_id, puuid, game_name, tag_line, platform, required_icon_id, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(discord_id) DO UPDATE SET puuid = excluded.puuid, game_name = excluded.game_name, tag_line = excluded.tag_line,
           platform = excluded.platform, required_icon_id = excluded.required_icon_id, created_at = excluded.created_at, expires_at = excluded.expires_at`,
      )
      .run(challenge.discordId, challenge.puuid, challenge.gameName, challenge.tagLine, challenge.platform, challenge.requiredIconId, challenge.createdAt, challenge.expiresAt);
  }

  getChallenge(discordId: string): LinkChallenge | null {
    const row = this.db.prepare('SELECT * FROM link_challenges WHERE discord_id = ?').get(discordId);
    return row ? toChallenge(row) : null;
  }

  deleteChallenge(discordId: string): boolean {
    return Number(this.db.prepare('DELETE FROM link_challenges WHERE discord_id = ?').run(discordId).changes) === 1;
  }
}
