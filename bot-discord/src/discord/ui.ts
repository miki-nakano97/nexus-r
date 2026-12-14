// Piezas de presentación compartidas: colores, textos y formato. Sin lógica de negocio.

import { EmbedBuilder, type ActionRowBuilder, type ButtonBuilder } from 'discord.js';
import { RANK_TIERS, type RankTier } from '../riot/assets.ts';
import type { RankEntry, RiotErrorKind } from '../riot/client.ts';

export const COLORS = {
  brand: 0xc8aa6e,
  success: 0x2ecc71,
  warning: 0xf1c40f,
  error: 0xe74c3c,
  neutral: 0x5b6eae,
} as const;

/** Lo que devuelve una vista: se puede pasar tal cual a reply, editReply o update. */
export type View = { content?: string; embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] };

export const view = (embed: EmbedBuilder, ...components: ActionRowBuilder<ButtonBuilder>[]): View => ({ embeds: [embed], components });

export const errorEmbed = (title: string, description: string) => new EmbedBuilder().setColor(COLORS.error).setTitle(`❌ ${title}`).setDescription(description);
export const successEmbed = (title: string, description: string) => new EmbedBuilder().setColor(COLORS.success).setTitle(`✅ ${title}`).setDescription(description);
export const infoEmbed = (title: string, description: string) => new EmbedBuilder().setColor(COLORS.neutral).setTitle(title).setDescription(description);

const TIERS: Record<string, string> = {
  IRON: 'Hierro',
  BRONZE: 'Bronce',
  SILVER: 'Plata',
  GOLD: 'Oro',
  PLATINUM: 'Platino',
  EMERALD: 'Esmeralda',
  DIAMOND: 'Diamante',
  MASTER: 'Maestro',
  GRANDMASTER: 'Gran Maestro',
  CHALLENGER: 'Retador',
};
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);
const QUEUES: Record<string, string> = { RANKED_SOLO_5x5: 'Solo/Dúo', RANKED_FLEX_SR: 'Flexible' };
const QUEUE_ORDER = ['RANKED_SOLO_5x5', 'RANKED_FLEX_SR'];

/** Color del borde del mensaje para cada rango. */
export const TIER_COLORS: Record<RankTier, number> = {
  IRON: 0x6b5d5a,
  BRONZE: 0xa0623a,
  SILVER: 0x9fb0bd,
  GOLD: 0xe0b34c,
  PLATINUM: 0x3fb7a8,
  EMERALD: 0x1fa866,
  DIAMOND: 0x6c8cf5,
  MASTER: 0xb05fd8,
  GRANDMASTER: 0xdc4a4a,
  CHALLENGER: 0x4fc3f7,
};
const DIVISIONS = ['IV', 'III', 'II', 'I'];
const rankScore = (rank: RankEntry) => (RANK_TIERS as readonly string[]).indexOf(rank.tier) * 10_000 + DIVISIONS.indexOf(rank.division) * 1_000 + rank.lp;

/** La clasificación más alta entre Solo/Dúo y Flexible, o null si no tiene ninguna. */
export function bestRank(ranks: RankEntry[]): RankEntry | null {
  return ranks.filter((r) => r.queue in QUEUES && (RANK_TIERS as readonly string[]).includes(r.tier)).sort((a, b) => rankScore(b) - rankScore(a) || QUEUE_ORDER.indexOf(a.queue) - QUEUE_ORDER.indexOf(b.queue))[0] ?? null;
}
export const tierColor = (rank: RankEntry | null): number => (rank ? TIER_COLORS[rank.tier as RankTier] ?? COLORS.brand : COLORS.brand);

export function formatRank(rank: RankEntry): string {
  const tier = TIERS[rank.tier] ?? rank.tier;
  const division = APEX.has(rank.tier) ? '' : ` ${rank.division}`;
  const games = rank.wins + rank.losses;
  const record = games ? ` · ${rank.wins} V / ${rank.losses} D (${Math.round((rank.wins / games) * 100)} %)` : '';
  return `${tier}${division} · ${rank.lp} PL${record}`;
}

/** Una línea por cola conocida; «Sin clasificar» si no hay ninguna. */
export function formatRanks(ranks: RankEntry[]): string {
  const known = ranks.filter((r) => r.queue in QUEUES).sort((a, b) => QUEUE_ORDER.indexOf(a.queue) - QUEUE_ORDER.indexOf(b.queue));
  if (!known.length) return 'Sin clasificar';
  return known.map((r) => `**${QUEUES[r.queue]}:** ${formatRank(r)}`).join('\n');
}

export function riotErrorMessage(kind: RiotErrorKind): string {
  switch (kind) {
    case 'unauthorized':
      return 'La clave de la API de Riot ha caducado o no es válida. Avisa a quien administra el bot.';
    case 'rate_limited':
      return 'Riot está limitando las peticiones. Prueba otra vez dentro de un minuto.';
    default:
      return 'Riot no responde ahora mismo. Prueba otra vez en unos minutos.';
  }
}

/** Aviso que Riot exige mostrar en todo producto que use su API (texto oficial, en inglés). */
export const legalNotice = (botName: string) =>
  `${botName} isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.`;

/** 12345678 → «12 345 678» (con espacio fino, como pide el español). */
export const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

/** 95 → «1 h 35 min». */
export const minutesLabel = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60 ? `${minutes % 60} min` : ''}`.trim() : `${minutes} min`);

/** Marca de tiempo relativa de Discord: «dentro de 9 minutos». */
export const relativeTime = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:R>`;
