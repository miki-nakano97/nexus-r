// /desvincular: separa tu Discord de tu cuenta de Riot, con confirmación.

import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { ButtonHandler, Command } from '../types.ts';
import { notLinkedView, UNLINK_SCOPE, unlinkConfirmView, unlinkedView, unlinkKeptView } from '../views/link-views.ts';

export const desvincular: Command = {
  data: new SlashCommandBuilder().setName('desvincular').setDescription('Desvincula tu cuenta de League of Legends').setContexts(InteractionContextType.Guild),

  async execute(interaction, ctx) {
    const account = ctx.linking.getAccount(interaction.user.id);
    await interaction.reply({ ...(account ? unlinkConfirmView(account) : notLinkedView()), flags: MessageFlags.Ephemeral });
  },
};

export const desvincularButtons: ButtonHandler = {
  scope: UNLINK_SCOPE,

  async execute(interaction, action, ctx) {
    if (action !== 'si') {
      await interaction.update(unlinkKeptView());
      return;
    }
    const result = ctx.linking.unlink(interaction.user.id);
    if (result.ok) ctx.logger.info('Cuenta desvinculada', { discordId: interaction.user.id });
    await interaction.update(result.ok ? unlinkedView(result.account) : notLinkedView());
  },
};
