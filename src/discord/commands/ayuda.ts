// /ayuda: lista de comandos y el aviso legal que exige Riot.

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { inviteUrl } from '../invite.ts';
import { botAvatar } from '../avatars.ts';
import type { Command } from '../types.ts';
import { helpView } from '../views/profile-views.ts';

export const ayuda: Command = {
  data: new SlashCommandBuilder().setName('ayuda').setDescription('Qué hace el bot y qué comandos tiene'),

  async execute(interaction, ctx) {
    await interaction.reply({ ...helpView(ctx.config.botName, ctx.commandList, inviteUrl(ctx.config.discord.clientId), botAvatar(interaction)), flags: MessageFlags.Ephemeral });
  },
};
