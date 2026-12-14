// Mensajes de /perfil y /ayuda.

import { EmbedBuilder } from 'discord.js';
import type { RiotAccount } from '../../domain/players/player-repository.ts';
import type { PlayerStats } from '../../domain/stats/stats-service.ts';
import { PLATFORM_INFO } from '../../riot/routing.ts';
import { COLORS, formatRanks, legalNotice, view, type View } from '../ui.ts';
import { communityStatsText } from './stats-views.ts';

export type ProfileData = { displayName: string; avatarUrl: string | null; account: RiotAccount | null; stats: PlayerStats | null; isSelf: boolean };

/**
 * El perfil separa dos bloques que nunca se mezclan:
 *  - League of Legends: lo que dice Riot (cuenta y clasificación).
 *  - Comunidad: solo las partidas organizadas con este bot.
 */
export function profileView(data: ProfileData): View {
  const lol = data.account
    ? [`**Riot ID:** ${data.account.gameName}#${data.account.tagLine}`, `**Región:** ${PLATFORM_INFO[data.account.platform].label}`, formatRanks(data.account.ranks)].join('\n')
    : data.isSelf
      ? 'Sin cuenta vinculada. Usa `/vincular` para añadir la tuya.'
      : 'Sin cuenta vinculada.';

  const embed = new EmbedBuilder()
    .setColor(COLORS.brand)
    .setTitle(`Perfil de ${data.displayName}`)
    .addFields({ name: 'League of Legends', value: lol }, { name: 'Comunidad', value: communityStatsText(data.stats) })
    .setFooter({ text: 'La clasificación es la de League of Legends. Las estadísticas de la comunidad solo cuentan partidas organizadas con este bot.' });
  if (data.avatarUrl) embed.setThumbnail(data.avatarUrl);
  return view(embed);
}

export function helpView(botName: string, commands: { name: string; description: string }[]): View {
  const list = commands.map((c) => `\`/${c.name}\` · ${c.description}`).join('\n');
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(botName)
      .setDescription(`Organiza partidas de League of Legends entre los miembros del servidor y lleva la cuenta de victorias y derrotas.\n\n**Comandos**\n${list}`)
      .setFooter({ text: legalNotice(botName) }),
  );
}
