// /invitar: el enlace para añadir el bot a otro servidor.

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { inviteUrl } from '../invite.ts';
import { botAvatar } from '../avatars.ts';
import type { Command } from '../types.ts';
import { inviteView } from '../views/profile-views.ts';

export const invitar: Command = {
  data: new SlashCommandBuilder().setName('invitar').setDescription('Enlace para añadir el bot a otro servidor'),

  async execute(interaction, ctx) {
    await interaction.reply({ ...inviteView(ctx.config.botName, inviteUrl(ctx.config.discord.clientId), botAvatar(interaction)), flags: MessageFlags.Ephemeral });
  },
};
