// Avatares e iconos de Discord para adornar los mensajes. Nunca fallan: si algo no está (el
// usuario ya no existe, Discord no responde, el servidor no tiene icono), devuelven null y el
// mensaje sale sin esa imagen.

type WithAvatar = { displayAvatarURL?: (options?: { size?: number }) => string };
type Source = {
  guild?: { iconURL?: (options?: { size?: number }) => string | null } | null;
  client?: { user?: WithAvatar | null; users?: { fetch?: (id: string) => Promise<WithAvatar> } };
};

const SIZE = { size: 256 } as const;

export function avatarOf(user: WithAvatar | null | undefined): string | null {
  try {
    return user?.displayAvatarURL?.(SIZE) ?? null;
  } catch {
    return null;
  }
}

/** Avatar de un usuario del que solo se sabe el id. */
export async function avatarById(interaction: Source, discordId: string): Promise<string | null> {
  try {
    return avatarOf(await interaction.client?.users?.fetch?.(discordId));
  } catch {
    return null;
  }
}

export function guildIcon(interaction: Source): string | null {
  try {
    return interaction.guild?.iconURL?.(SIZE) ?? null;
  } catch {
    return null;
  }
}

export const botAvatar = (interaction: Source): string | null => avatarOf(interaction.client?.user);
