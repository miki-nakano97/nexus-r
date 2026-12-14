// /perfil: cuenta de Riot y clasificación de un jugador, y aparte sus estadísticas en las
// partidas organizadas con el bot en este servidor.

import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { Command } from '../types.ts';
import { profileView } from '../views/profile-views.ts';

export const perfil: Command = {
  data: new SlashCommandBuilder()
    .setName('perfil')
    .setDescription('Muestra el perfil de un jugador')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('De quién quieres ver el perfil (por defecto, el tuyo)')),

  async execute(interaction, ctx) {
    const target = interaction.options.getUser('usuario') ?? interaction.user;
    await interaction.deferReply();
    const account = await ctx.linking.getAccountWithFreshRanks(target.id);
    const stats = interaction.guildId ? ctx.stats.player(interaction.guildId, target.id) : null;
    await interaction.editReply(profileView({ displayName: target.displayName, avatarUrl: target.displayAvatarURL(), account, stats, isSelf: target.id === interaction.user.id }));
  },
};
