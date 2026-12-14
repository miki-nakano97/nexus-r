// /ranking: clasificación de la comunidad con las partidas organizadas con el bot.

import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { RANKING_ORDERS, type RankingOrder } from '../../domain/stats/stats-service.ts';
import { avatarById } from '../avatars.ts';
import type { Command } from '../types.ts';
import { rankingView } from '../views/stats-views.ts';

const ORDER_LABEL: Record<RankingOrder, string> = { wins: 'Victorias', winrate: 'Porcentaje de victorias', played: 'Partidas jugadas', streak: 'Mejor racha de victorias' };
const isOrder = (value: string | null): value is RankingOrder => (RANKING_ORDERS as readonly string[]).includes(value ?? '');

export const ranking: Command = {
  data: new SlashCommandBuilder()
    .setName('ranking')
    .setDescription('Clasificación de la comunidad (solo partidas organizadas con el bot)')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('orden')
        .setDescription('Cómo ordenar (por defecto, por victorias)')
        .addChoices(...RANKING_ORDERS.map((order) => ({ name: ORDER_LABEL[order], value: order }))),
    )
    .addIntegerOption((o) => o.setName('pagina').setDescription('Página (10 jugadores por página)').setMinValue(1)),

  async execute(interaction, ctx) {
    const chosen = interaction.options.getString('orden');
    const order: RankingOrder = isOrder(chosen) ? chosen : 'wins';
    const guildId = interaction.guildId ?? '';
    const page = ctx.stats.ranking(guildId, order, interaction.options.getInteger('pagina') ?? 1);
    // La cara de quien va primero, en la primera página.
    const leader = page.page === 1 ? page.entries[0] : undefined;
    const leaderAvatar = leader ? await avatarById(interaction, leader.discordId) : null;
    await interaction.reply(rankingView(page, order, ctx.stats.standing(guildId, interaction.user.id, order), leaderAvatar));
  },
};
