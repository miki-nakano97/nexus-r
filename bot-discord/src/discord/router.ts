// Punto de entrada de todas las interacciones: reparte cada una a su comando o botón y
// garantiza que un error nunca deja al usuario sin respuesta ni tumba el bot.

import { MessageFlags, type Interaction } from 'discord.js';
import { describeError } from '../logger.ts';
import type { AppContext, Registry } from './types.ts';
import { errorEmbed } from './ui.ts';

export async function handleInteraction(interaction: Interaction, ctx: AppContext, registry: Registry): Promise<void> {
  try {
    if (interaction.isChatInputCommand()) {
      const command = registry.commands.get(interaction.commandName);
      if (!command) {
        await interaction.reply({ embeds: [errorEmbed('Comando desconocido', 'Este comando ya no existe. Prueba con `/ayuda`.')], flags: MessageFlags.Ephemeral });
        return;
      }
      // Cada comando atendido queda apuntado (sin sus opciones): es la forma de saber, cuando
      // alguien dice «no me funciona», si el comando llegó al bot o se quedó en Discord.
      const started = Date.now();
      await command.execute(interaction, ctx);
      ctx.logger.info('Comando atendido', { command: interaction.commandName, guild: interaction.guildId, by: interaction.user.id, ms: Date.now() - started });
    } else if (interaction.isButton()) {
      const [scope = '', action = '', ...args] = interaction.customId.split(':');
      const handler = registry.buttons.get(scope);
      if (!handler) {
        await interaction.reply({ embeds: [errorEmbed('Botón caducado', 'Este botón ya no está disponible.')], flags: MessageFlags.Ephemeral });
        return;
      }
      ctx.logger.debug('Botón', { id: interaction.customId, user: interaction.user.id, guild: interaction.guildId });
      await handler.execute(interaction, action, ctx, args);
    }
  } catch (error) {
    const what = interaction.isChatInputCommand() ? { command: interaction.commandName } : interaction.isButton() ? { button: interaction.customId } : {};
    ctx.logger.error('Error al atender una interacción', { ...describeError(error), type: interaction.type, ...what, guild: interaction.guildId });
    await replyWithError(interaction, ctx);
  }
}

async function replyWithError(interaction: Interaction, ctx: AppContext): Promise<void> {
  if (!interaction.isRepliable()) return;
  const payload = { embeds: [errorEmbed('Algo ha fallado', 'No he podido completar la acción. No se ha guardado nada a medias; inténtalo de nuevo.')], flags: MessageFlags.Ephemeral } as const;
  try {
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
  } catch (error) {
    // La interacción pudo caducar (pasan más de 3 s o 15 min): solo queda apuntarlo.
    ctx.logger.warn('No se pudo avisar del error al usuario', describeError(error));
  }
}
