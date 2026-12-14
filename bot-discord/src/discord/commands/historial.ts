// /historial: partidas terminadas del servidor, o las de un jugador con su resultado.

import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { avatarOf, guildIcon } from '../avatars.ts';
import type { Command } from '../types.ts';
import { historyView } from '../views/stats-views.ts';

export const historial: Command = {
  data: new SlashCommandBuilder()
    .setName('historial')
    .setDescription('Partidas terminadas de la comunidad o de un jugador')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Ver solo las partidas de este jugador'))
    .addIntegerOption((o) => o.setName('pagina').setDescription('Página (10 partidas por página)').setMinValue(1)),

  async execute(interaction, ctx) {
    const user = interaction.options.getUser('usuario');
    const page = ctx.stats.history(interaction.guildId ?? '', { discordId: user?.id, page: interaction.options.getInteger('pagina') ?? 1 });
    await interaction.reply(historyView(page, user ? user.displayName : null, user ? avatarOf(user) : guildIcon(interaction)));
  },
};
