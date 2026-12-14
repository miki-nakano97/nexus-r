// /estadisticas: las cifras del servidor entero (partidas, lados, formatos, duración y récords).

import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { Command } from '../types.ts';
import { guildStatsView } from '../views/stats-views.ts';

export const estadisticas: Command = {
  data: new SlashCommandBuilder().setName('estadisticas').setDescription('Cifras y récords de la comunidad en este servidor').setContexts(InteractionContextType.Guild),

  async execute(interaction, ctx) {
    await interaction.reply(guildStatsView(interaction.guild?.name ?? '', ctx.stats.guild(interaction.guildId ?? '')));
  },
};
