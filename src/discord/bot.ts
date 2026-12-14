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
  // discord.js se reconecta solo; esto solo deja constancia de los cortes para poder diagnosticarlos.
  client.on(Events.ShardDisconnect, (event) => ctx.logger.warn('Desconectado de Discord', { code: event.code }));
  client.on(Events.ShardReconnecting, () => ctx.logger.info('Reconectando con Discord'));
  client.on(Events.ShardResume, () => ctx.logger.info('Conexión con Discord recuperada'));

  return client;
}
