// /perfil: cuenta de Riot de un jugador (nivel, clasificación y maestría) y, aparte, sus
// estadísticas en las partidas organizadas con el bot en este servidor.

import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { avatarOf } from '../avatars.ts';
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
    const profile = interaction.guildId ? ctx.stats.profile(interaction.guildId, target.id) : null;
    // Los nombres de los campeones y el icono salen de Data Dragon: si falla, el perfil sale igual.
    const champions = account?.profile.masteries.length ? await ctx.ddragon.champions() : undefined;
    const riotIconUrl = account && account.profile.iconId !== null ? await ctx.ddragon.profileIconUrl(account.profile.iconId) : null;
    await interaction.editReply(profileView({ displayName: target.displayName, avatarUrl: avatarOf(target), account, profile, champions, riotIconUrl, isSelf: target.id === interaction.user.id }));
  },
};
