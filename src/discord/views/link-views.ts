// Mensajes de /vincular y /desvincular. Funciones puras: datos → embed y botones.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import type { ConfirmLinkResult, StartLinkResult } from '../../domain/players/linking-service.ts';
import type { LinkChallenge, RiotAccount } from '../../domain/players/player-repository.ts';
import { PLATFORM_INFO, platformShort } from '../../riot/routing.ts';
import { rankEmblemUrl } from '../../riot/assets.ts';
import { bestRank, COLORS, errorEmbed, formatRanks, infoEmbed, relativeTime, riotErrorMessage, successEmbed, view, type View } from '../ui.ts';

export const LINK_SCOPE = 'vincular';
export const UNLINK_SCOPE = 'desvincular';

const riotIdOf = (a: { gameName: string; tagLine: string }) => `${a.gameName}#${a.tagLine}`;

const challengeButtons = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${LINK_SCOPE}:confirmar`).setLabel('Ya lo he cambiado').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${LINK_SCOPE}:cancelar`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
  );

export function challengeView(challenge: LinkChallenge, iconUrl: string, note?: string): View {
  const embed = new EmbedBuilder()
    .setColor(note ? COLORS.warning : COLORS.brand)
    .setTitle(`Vincular ${riotIdOf(challenge)} (${platformShort(challenge.platform)})`)
    .setDescription(
      [
        note ? `⚠️ ${note}\n` : 'Para comprobar que la cuenta es tuya:\n',
        '**1.** Abre League of Legends y pulsa en tu icono de perfil.',
        '**2.** Ponte el icono que ves a la derecha (es de los básicos, lo tienes seguro).',
        '**3.** Vuelve aquí y pulsa **Ya lo he cambiado**. Riot tarda hasta un minuto en enterarse: yo me quedo mirando hasta que lo vea, no hace falta pulsar más veces.',
        '',
        `El reto caduca ${relativeTime(challenge.expiresAt)}. Después puedes volver a ponerte tu icono de siempre.`,
      ].join('\n'),
    )
    .setThumbnail(iconUrl);
  return view(embed, challengeButtons());
}

/** `art`: el icono de invocador y la ilustración de su campeón con más maestría, si se saben. */
export function linkedView(account: RiotAccount, art: { iconUrl?: string | null; splashUrl?: string | null } = {}): View {
  const level = account.profile.level ? ` Nivel ${account.profile.level}.` : '';
  return view(
    successEmbed('Cuenta vinculada', `Tu Discord queda unido a **${riotIdOf(account)}**.${level}\nMira cómo queda con \`/perfil\`.`)
      .setThumbnail(art.iconUrl ?? rankEmblemUrl(bestRank(account.ranks)?.tier ?? null))
      .setImage(art.splashUrl ?? null)
      .addFields(
      { name: 'Región', value: PLATFORM_INFO[account.platform].label, inline: true },
      { name: 'Clasificación', value: formatRanks(account.ranks), inline: true },
    ),
  );
}

const alreadyLinked = (account: RiotAccount) => infoEmbed('Ya tienes una cuenta vinculada', `Estás vinculado a **${riotIdOf(account)}** (${platformShort(account.platform)}).\nSi quieres cambiarla, usa primero \`/desvincular\`.`);

const NO_KEY = 'La vinculación con Riot todavía no está configurada en este bot (falta la clave de la API).';

/** Resultado de /vincular que no llega a crear el reto. */
export function startErrorView(result: Exclude<StartLinkResult, { ok: true }>): View {
  switch (result.error) {
    case 'riot_disabled':
      return view(errorEmbed('Vinculación desactivada', NO_KEY));
    case 'invalid_riot_id':
      return view(errorEmbed('Riot ID no válido', 'Escríbelo con el nombre y el tag, separados por una almohadilla. Por ejemplo: `Miki#EUW`.\nLo encuentras en el cliente de LoL, al pasar el ratón por tu nombre.'));
    case 'riot_id_not_found':
      return view(errorEmbed('No encuentro ese Riot ID', 'Riot dice que esa cuenta no existe. Revisa el nombre y el tag (lo de después de la almohadilla).'));
    case 'already_linked':
      return view(alreadyLinked(result.account));
    case 'account_taken':
      return view(errorEmbed('Cuenta ya vinculada', 'Esa cuenta de Riot ya está vinculada a otro usuario de Discord. Si es tuya, pide ayuda a un administrador.'));
    case 'no_lol_account':
      return view(errorEmbed('Sin League of Legends en esa región', `La cuenta existe, pero no tiene perfil de LoL en **${PLATFORM_INFO[result.platform].label}**.\nRepite \`/vincular\` eligiendo tu región en la opción \`region\`.`));
    case 'riot_error':
      return view(errorEmbed('Riot no está disponible', riotErrorMessage(result.kind)));
  }
}

/** Resultado de pulsar «Ya lo he cambiado» cuando no se vincula. Si el reto sigue vivo, devuelve null: se vuelve a enseñar. */
export function confirmErrorView(result: Exclude<ConfirmLinkResult, { ok: true } | { error: 'icon_mismatch' }>): View {
  switch (result.error) {
    case 'riot_disabled':
      return view(errorEmbed('Vinculación desactivada', NO_KEY));
    case 'no_challenge':
      return view(errorEmbed('No hay nada que confirmar', 'Este reto ya no existe. Empieza de nuevo con `/vincular`.'));
    case 'expired':
      return view(errorEmbed('El reto ha caducado', 'Han pasado más de 10 minutos. Empieza de nuevo con `/vincular`.'));
    case 'already_linked':
      return linkedView(result.account);
    case 'account_taken':
      return view(errorEmbed('Cuenta ya vinculada', 'Otro usuario ha vinculado esa cuenta de Riot mientras tanto.'));
    case 'riot_error':
      return view(errorEmbed('Riot no está disponible', `${riotErrorMessage(result.kind)}\nTu reto sigue en pie: vuelve a pulsar el botón cuando Riot responda.`));
  }
}

export const ICON_MISMATCH_NOTE = 'He esperado minuto y medio y Riot sigue enseñando otro icono en tu perfil. Comprueba en el cliente de LoL que el icono de la derecha ha quedado puesto y vuelve a pulsar.';

/** Mientras el bot espera a que Riot refleje el cambio. Sin botones: no hay nada que pulsar. */
export function checkingView(challenge: LinkChallenge, iconUrl: string): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.neutral)
      .setTitle(`⏳ Comprobando ${riotIdOf(challenge)}…`)
      .setDescription('Riot todavía enseña tu icono anterior. Suele tardar entre medio minuto y un minuto en actualizarlo.\n\nSigo mirando yo: **no hace falta que pulses nada**. Este mensaje cambiará solo en cuanto lo vea.')
      .setThumbnail(iconUrl),
  );
}

export const alreadyCheckingView = (): View => view(infoEmbed('Ya lo estoy comprobando', 'Sigo esperando a que Riot actualice tu icono. El mensaje del reto cambiará solo.'));

export const cancelledView = (): View => view(infoEmbed('Vinculación cancelada', 'No se ha vinculado ninguna cuenta.'));

export function unlinkConfirmView(account: RiotAccount): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.warning)
      .setTitle('¿Desvincular tu cuenta?')
      .setDescription(`Vas a separar tu Discord de **${riotIdOf(account)}**.\nTu historial de partidas de la comunidad se conserva: va con tu usuario de Discord, no con la cuenta de Riot.`),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`${UNLINK_SCOPE}:si`).setLabel('Sí, desvincular').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`${UNLINK_SCOPE}:no`).setLabel('No, dejarlo como está').setStyle(ButtonStyle.Secondary),
    ),
  );
}

export const unlinkedView = (account: RiotAccount): View => view(successEmbed('Cuenta desvinculada', `Ya no estás vinculado a **${riotIdOf(account)}**. Puedes vincular otra con \`/vincular\`.`));
export const notLinkedView = (): View => view(infoEmbed('No tienes ninguna cuenta vinculada', 'Usa `/vincular` para unir tu cuenta de League of Legends.'));
export const unlinkKeptView = (): View => view(infoEmbed('Sin cambios', 'Tu cuenta sigue vinculada.'));
