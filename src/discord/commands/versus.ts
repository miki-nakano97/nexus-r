// /versus: dos jugadores cara a cara en las partidas organizadas con el bot en este servidor.

import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { avatarOf } from '../avatars.ts';
import type { Command } from '../types.ts';
import { errorEmbed } from '../ui.ts';
import { versusView } from '../views/stats-views.ts';

export const versus: Command = {
  data: new SlashCommandBuilder()
    .setName('versus')
    .setDescription('Dos jugadores cara a cara: cuánto han jugado juntos y enfrentados')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('Con quién comparar').setRequired(true))
    .addUserOption((o) => o.setName('otro').setDescription('El segundo jugador (por defecto, tú)')),

  async execute(interaction, ctx) {
    const first = interaction.options.getUser('usuario', true);
    const second = interaction.options.getUser('otro') ?? interaction.user;
    if (first.id === second.id) {
      await interaction.reply({ embeds: [errorEmbed('Hacen falta dos jugadores', 'Elige a otro jugador para compararte con él, o indica dos distintos.')], flags: MessageFlags.Ephemeral });
      return;
    }
    // Quien pregunta (o el segundo jugador) va a la izquierda.
    const result = ctx.stats.versus(interaction.guildId ?? '', second.id, first.id);
    await interaction.reply(versusView({ id: second.id, name: second.displayName, avatar: avatarOf(second) }, { id: first.id, name: first.displayName, avatar: avatarOf(first) }, result));
  },
};
