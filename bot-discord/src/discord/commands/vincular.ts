// /vincular: une tu Discord con tu cuenta de Riot mediante el reto del icono.

import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { RiotAccount } from '../../domain/players/player-repository.ts';
import { championSplashUrl } from '../../riot/assets.ts';
import { isPlatform, PLATFORM_INFO, PLATFORMS } from '../../riot/routing.ts';
import { displayNameOf } from '../interaction-utils.ts';
import type { AppContext, ButtonHandler, Command } from '../types.ts';
import { alreadyCheckingView, cancelledView, challengeView, checkingView, confirmErrorView, ICON_MISMATCH_NOTE, LINK_SCOPE, linkedView, startErrorView } from '../views/link-views.ts';

/** Icono de invocador e ilustración del campeón con más maestría de la cuenta recién vinculada. Puro adorno: nunca falla. */
async function linkedArt(ctx: AppContext, account: RiotAccount): Promise<{ iconUrl: string | null; splashUrl: string | null }> {
  try {
    const iconUrl = account.profile.iconId === null ? null : await ctx.ddragon.profileIconUrl(account.profile.iconId);
    const main = account.profile.masteries[0];
    const champion = main ? (await ctx.ddragon.champions()).get(main.championId) : undefined;
    return { iconUrl, splashUrl: champion ? championSplashUrl(champion.id) : null };
  } catch {
    return { iconUrl: null, splashUrl: null };
  }
}

export const vincular: Command = {
  data: new SlashCommandBuilder()
    .setName('vincular')
    .setDescription('Vincula tu cuenta de League of Legends con tu usuario de Discord')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('riot_id').setDescription('Tu Riot ID con el tag, por ejemplo: Miki#EUW').setRequired(true).setMinLength(5).setMaxLength(30))
    .addStringOption((o) =>
      o
        .setName('region')
        .setDescription('Solo si el bot no detecta bien tu región')
        .addChoices(...PLATFORMS.map((p) => ({ name: PLATFORM_INFO[p].label, value: p }))),
    ),

  async execute(interaction, ctx) {
    // Riot puede tardar más de los 3 segundos que da Discord: se responde «pensando» primero.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const region = interaction.options.getString('region');
    const result = await ctx.linking.startLink({
      discordId: interaction.user.id,
      displayName: displayNameOf(interaction),
      riotId: interaction.options.getString('riot_id', true),
      platform: isPlatform(region) ? region : null,
    });
    if (!result.ok) {
      await interaction.editReply(startErrorView(result));
      return;
    }
    await interaction.editReply(challengeView(result.challenge, await ctx.ddragon.profileIconUrl(result.challenge.requiredIconId)));
  },
};

export const vincularButtons: ButtonHandler = {
  scope: LINK_SCOPE,

  async execute(interaction, action, ctx) {
    await interaction.deferUpdate();
    if (action === 'cancelar') {
      ctx.linking.cancelLink(interaction.user.id);
      await interaction.editReply(cancelledView());
      return;
    }
    // Riot tarda en reflejar el cambio de icono: el bot espera y vuelve a mirar él solo.
    // El token de la interacción vale 15 minutos, de sobra para los 90 segundos de espera.
    const iconUrl = (challenge: { requiredIconId: number }) => ctx.ddragon.profileIconUrl(challenge.requiredIconId);
    const result = await ctx.linking.confirmLinkWaiting(interaction.user.id, async (challenge) => {
      await interaction.editReply(checkingView(challenge, await iconUrl(challenge)));
    });
    if (result.ok) {
      ctx.logger.info('Cuenta vinculada', { discordId: interaction.user.id, platform: result.account.platform });
      await interaction.editReply(linkedView(result.account, await linkedArt(ctx, result.account)));
    } else if (result.error === 'icon_mismatch') {
      // El reto sigue vivo: se vuelve a enseñar con el aviso y los mismos botones.
      await interaction.editReply(challengeView(result.challenge, await iconUrl(result.challenge), ICON_MISMATCH_NOTE));
    } else if (result.error === 'already_checking') {
      await interaction.followUp({ ...alreadyCheckingView(), flags: MessageFlags.Ephemeral });
    } else if (result.error === 'riot_error') {
      await interaction.followUp({ ...confirmErrorView(result), flags: MessageFlags.Ephemeral });
    } else {
      await interaction.editReply(confirmErrorView(result));
    }
  },
};
