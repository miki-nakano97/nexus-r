import type { Interaction } from 'discord.js';

/** Nombre con el que se ve al usuario en el servidor (apodo si lo tiene). */
export function displayNameOf(interaction: Interaction): string {
  const member = interaction.member;
  if (member && 'displayName' in member && typeof member.displayName === 'string') return member.displayName;
  return interaction.user.displayName;
}
