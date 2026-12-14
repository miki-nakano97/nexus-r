// Cliente de Discord. Solo pide el intent «Guilds»: los comandos slash y los botones no
// necesitan leer mensajes ni la lista de miembros (ningún intent privilegiado).

import { ActivityType, Client, Events, GatewayIntentBits, Status } from 'discord.js';
import type { LiveState } from '../api/summary.ts';
import { describeError } from '../logger.ts';
import { handleInteraction } from './router.ts';
import type { AppContext, Registry } from './types.ts';

export function createBot(ctx: AppContext, registry: Registry): Client {
  const client = new Client({ intents: [GatewayIntentBits.Guilds], presence: { activities: [{ name: '/ayuda · /partida crear', type: ActivityType.Listening }] } });

  client.once(Events.ClientReady, (ready) => {
    ctx.logger.info('Bot conectado', { usuario: ready.user.tag, servidores: ready.guilds.cache.size });
  });
  // El bot es público: cualquiera puede añadirlo a su servidor. Los comandos son globales, así
  // que un servidor nuevo no necesita nada más; solo se deja constancia.
  client.on(Events.GuildCreate, (guild) => ctx.logger.info('Nuevo servidor', { guild: guild.id, miembros: guild.memberCount, servidores: client.guilds.cache.size }));
  client.on(Events.GuildDelete, (guild) => {
    // Discord también avisa así cuando un servidor deja de estar disponible por una avería suya.
    if (guild.available) ctx.logger.info('El bot ha salido de un servidor', { guild: guild.id, servidores: client.guilds.cache.size });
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

/** Lo que solo sabe la conexión con Discord, para el resumen que lee NEXUS. */
export function liveState(client: Client, startedAt: string): LiveState {
  return {
    connected: client.isReady() && client.ws.status === Status.Ready,
    user: client.user?.tag ?? null,
    avatar: client.user?.displayAvatarURL({ size: 256 }) ?? null,
    startedAt,
    guilds: [...client.guilds.cache.values()].map((guild) => ({ id: guild.id, name: guild.name, members: guild.memberCount ?? null, icon: guild.iconURL({ size: 64 }) })),
  };
}
