// Mensajes de /perfil, /ayuda e /invitar.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import type { RiotAccount } from '../../domain/players/player-repository.ts';
import type { PlayerProfile } from '../../domain/stats/stats-service.ts';
import { championSplashUrl, rankEmblemUrl } from '../../riot/assets.ts';
import type { ChampionInfo } from '../../riot/ddragon.ts';
import { PLATFORM_INFO } from '../../riot/routing.ts';
import { bestRank, COLORS, formatRanks, legalNotice, thousands, tierColor, view, type View } from '../ui.ts';
import { communityStatsText, relationsText, sidesText } from './stats-views.ts';

export type ProfileData = {
  displayName: string;
  avatarUrl: string | null;
  account: RiotAccount | null;
  profile: PlayerProfile | null;
  isSelf: boolean;
  /** Cada campeón por su clave numérica (Data Dragon). Sin él se enseña «Campeón 103» y no hay ilustración. */
  champions?: Map<number, ChampionInfo>;
  /** Imagen del icono de invocador de la cuenta. */
  riotIconUrl?: string | null;
};

/** Los campeones con más maestría, uno por línea. Vacío si Riot no ha dado ninguno. */
export function masteryText(account: RiotAccount | null, champions: Map<number, ChampionInfo> = new Map()): string {
  return (account?.profile.masteries ?? []).map((m, index) => `${index + 1}. **${champions.get(m.championId)?.name ?? `Campeón ${m.championId}`}** · nivel ${m.level} · ${thousands(m.points)} puntos`).join('\n');
}

/**
 * El perfil separa dos bloques que nunca se mezclan:
 *  - League of Legends: lo que dice Riot (cuenta, nivel, clasificación y maestría).
 *  - Comunidad: solo las partidas organizadas con este bot en este servidor.
 *
 * Imágenes (todas de adorno): el borde toma el color del mejor rango, arriba a la derecha va su
 * emblema (o el avatar de Discord si no tiene rango), junto al Riot ID el icono de invocador y
 * abajo la ilustración del campeón con más maestría.
 */
export function profileView(data: ProfileData): View {
  const account = data.account;
  const level = account?.profile.level ? ` · **Nivel:** ${account.profile.level}` : '';
  const lol = account
    ? [`**Riot ID:** ${account.gameName}#${account.tagLine}`, `**Región:** ${PLATFORM_INFO[account.platform].label}${level}`, formatRanks(account.ranks)].join('\n')
    : data.isSelf
      ? 'Sin cuenta vinculada. Usa `/vincular` para añadir la tuya.'
      : 'Sin cuenta vinculada.';

  const rank = account ? bestRank(account.ranks) : null;
  const embed = new EmbedBuilder().setColor(account ? tierColor(rank) : COLORS.brand).setTitle(`Perfil de ${data.displayName}`).addFields({ name: 'League of Legends', value: lol });
  const mastery = masteryText(account, data.champions);
  if (mastery) embed.addFields({ name: 'Maestría', value: mastery });
  embed.addFields({ name: 'Comunidad · este servidor', value: communityStatsText(data.profile) });
  const sides = sidesText(data.profile);
  const relations = relationsText(data.profile);
  if (sides) embed.addFields({ name: 'Lados y formatos', value: sides, inline: true });
  if (relations) embed.addFields({ name: 'Compañeros y rivales', value: relations, inline: true });
  const note = 'La clasificación, el nivel y la maestría son de League of Legends. Las estadísticas de la comunidad solo cuentan partidas organizadas con este bot.';

  if (account && data.riotIconUrl) embed.setAuthor({ name: `${account.gameName}#${account.tagLine}`, iconURL: data.riotIconUrl });
  // Con rango, el emblema ocupa el sitio grande y el avatar de Discord baja al pie.
  const emblem = rank ? rankEmblemUrl(rank.tier) : null;
  if (emblem) embed.setThumbnail(emblem);
  else if (data.avatarUrl) embed.setThumbnail(data.avatarUrl);
  embed.setFooter(emblem && data.avatarUrl ? { text: note, iconURL: data.avatarUrl } : { text: note });

  const main = account?.profile.masteries[0];
  const splash = main ? championSplashUrl(data.champions?.get(main.championId)?.id ?? '') : null;
  if (splash) embed.setImage(splash);
  return view(embed);
}

const inviteRow = (botName: string, url: string) => new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(`Añadir ${botName} a un servidor`).setURL(url));

export function inviteView(botName: string, url: string, avatarUrl: string | null = null): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`Lleva ${botName} a otro servidor`)
      .setThumbnail(avatarUrl)
      .setDescription(
        [
          'Pulsa el botón, elige el servidor y acepta. Necesitas el permiso **Gestionar servidor** en ese servidor.',
          '',
          '• Cada servidor tiene sus propias partidas, su ranking y su historial.',
          '• Tu cuenta de Riot vinculada te sirve en todos.',
          '• El bot solo pide ver canales, enviar mensajes e insertar enlaces. No lee los mensajes del servidor.',
          '',
          `Enlace para compartir: <${url}>`,
        ].join('\n'),
      ),
    inviteRow(botName, url),
  );
}

export function helpView(botName: string, commands: { name: string; description: string }[], invite?: string, avatarUrl: string | null = null): View {
  const list = commands.map((c) => `\`/${c.name}\` · ${c.description}`).join('\n');
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(botName)
      .setThumbnail(avatarUrl)
      .setDescription(`Organiza partidas de League of Legends entre los miembros del servidor y lleva la cuenta de victorias y derrotas.\n\n**Comandos**\n${list}`)
      .setFooter({ text: legalNotice(botName) }),
    ...(invite ? [inviteRow(botName, invite)] : []),
  );
}
