// Cliente de Discord. Solo pide el intent «Guilds»: los comandos slash y los botones no
// necesitan leer mensajes ni la lista de miembros (ningún intent privilegiado).

import { Client, Events, GatewayIntentBits } from 'discord.js';
import { describeError } from '../logger.ts';
import { handleInteraction } from './router.ts';
import type { AppContext, Registry } from './types.ts';

export function createBot(ctx: AppContext, registry: Registry): Client {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, (ready) => {
    ctx.logger.info('Bot conectado', { usuario: ready.user.tag, servidores: ready.guilds.cache.size });
  });
  client.on(Events.InteractionCreate, (interaction) => void handleInteraction(interaction, ctx, registry));
  client.on(Events.Error, (error) => ctx.logger.error('Error del cliente de Discord', describeError(error)));
  client.on(Events.Warn, (message) => ctx.logger.warn('Aviso de Discord', { message }));

  return client;
}
