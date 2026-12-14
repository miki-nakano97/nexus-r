// Mensajes de /perfil, /ayuda e /invitar.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import type { RiotAccount } from '../../domain/players/player-repository.ts';
import type { PlayerProfile } from '../../domain/stats/stats-service.ts';
import { PLATFORM_INFO } from '../../riot/routing.ts';
import { COLORS, formatRanks, legalNotice, thousands, view, type View } from '../ui.ts';
import { communityStatsText, relationsText, sidesText } from './stats-views.ts';

export type ProfileData = {
  displayName: string;
  avatarUrl: string | null;
  account: RiotAccount | null;
  profile: PlayerProfile | null;
  isSelf: boolean;
  /** Nombre de cada campeón por su clave numérica (Data Dragon). Sin él se enseña «Campeón 103». */
  champions?: Map<number, string>;
  /** Imagen del icono de invocador de la cuenta. */
  riotIconUrl?: string | null;
};

/** Los campeones con más maestría, uno por línea. Vacío si Riot no ha dado ninguno. */
export function masteryText(account: RiotAccount | null, champions: Map<number, string> = new Map()): string {
  return (account?.profile.masteries ?? []).map((m, index) => `${index + 1}. **${champions.get(m.championId) ?? `Campeón ${m.championId}`}** · nivel ${m.level} · ${thousands(m.points)} puntos`).join('\n');
}

/**
 * El perfil separa dos bloques que nunca se mezclan:
 *  - League of Legends: lo que dice Riot (cuenta, nivel, clasificación y maestría).
 *  - Comunidad: solo las partidas organizadas con este bot en este servidor.
 */
export function profileView(data: ProfileData): View {
  const account = data.account;
  const level = account?.profile.level ? ` · **Nivel:** ${account.profile.level}` : '';
  const lol = account
    ? [`**Riot ID:** ${account.gameName}#${account.tagLine}`, `**Región:** ${PLATFORM_INFO[account.platform].label}${level}`, formatRanks(account.ranks)].join('\n')
    : data.isSelf
      ? 'Sin cuenta vinculada. Usa `/vincular` para añadir la tuya.'
      : 'Sin cuenta vinculada.';

  const embed = new EmbedBuilder().setColor(COLORS.brand).setTitle(`Perfil de ${data.displayName}`).addFields({ name: 'League of Legends', value: lol });
  const mastery = masteryText(account, data.champions);
  if (mastery) embed.addFields({ name: 'Maestría', value: mastery });
  embed.addFields({ name: 'Comunidad · este servidor', value: communityStatsText(data.profile) });
  const sides = sidesText(data.profile);
  const relations = relationsText(data.profile);
  if (sides) embed.addFields({ name: 'Lados y formatos', value: sides, inline: true });
  if (relations) embed.addFields({ name: 'Compañeros y rivales', value: relations, inline: true });
  embed.setFooter({ text: 'La clasificación, el nivel y la maestría son de League of Legends. Las estadísticas de la comunidad solo cuentan partidas organizadas con este bot.' });

  if (account && data.riotIconUrl) embed.setAuthor({ name: `${account.gameName}#${account.tagLine}`, iconURL: data.riotIconUrl });
  if (data.avatarUrl) embed.setThumbnail(data.avatarUrl);
  return view(embed);
}

const inviteRow = (botName: string, url: string) => new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(`Añadir ${botName} a un servidor`).setURL(url));

export function inviteView(botName: string, url: string): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`Lleva ${botName} a otro servidor`)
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

export function helpView(botName: string, commands: { name: string; description: string }[], invite?: string): View {
  const list = commands.map((c) => `\`/${c.name}\` · ${c.description}`).join('\n');
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(botName)
      .setDescription(`Organiza partidas de League of Legends entre los miembros del servidor y lleva la cuenta de victorias y derrotas.\n\n**Comandos**\n${list}`)
      .setFooter({ text: legalNotice(botName) }),
    ...(invite ? [inviteRow(botName, invite)] : []),
  );
}
