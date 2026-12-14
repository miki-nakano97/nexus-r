// Publicación de los comandos slash en Discord (la usa `npm run comandos`).
//
//  - 'global': para todos los servidores donde esté el bot. Es el modo de un bot público.
//    Si hay un servidor de pruebas configurado (DISCORD_GUILD_ID), se vacían los comandos
//    propios de ese servidor: de lo contrario saldrían allí dos veces.
//  - 'guild': solo en el servidor de pruebas, al instante, sin tocar los globales. Sirve
//    para probar un cambio antes de publicarlo para todos.
//
// En el modo global se mira si la publicación ha cambiado algo (`changed`): es lo que decide si
// hay que avisar a los servidores para que recarguen la lista (refresh-guilds.ts).

import { Routes, type REST } from 'discord.js';
import { commandPayload } from './commands/index.ts';

export type PublishMode = 'global' | 'guild';
export type PublishResult = { mode: PublishMode; names: string[]; clearedGuild: boolean; changed: boolean };

type Published = { id?: string; version?: string };
/** Cada comando publicado tiene un id y una versión que Discord cambia cuando cambia su definición. */
const fingerprint = (commands: unknown): string | null =>
  Array.isArray(commands) && commands.every((c: Published) => typeof c?.id === 'string' && typeof c?.version === 'string')
    ? (commands as Required<Published>[]).map((c) => `${c.id}:${c.version}`).sort().join(',')
    : null;

/** ¿Ha cambiado algo entre lo que había publicado y lo que hay ahora? Ante la duda, sí. */
export function commandsChanged(before: unknown, after: unknown): boolean {
  const was = fingerprint(before);
  const is = fingerprint(after);
  return was === null || is === null || was !== is;
}

export class PublishError extends Error {
  override readonly name = 'PublishError';
}

export async function publishCommands(rest: Pick<REST, 'put'> & Partial<Pick<REST, 'get'>>, ids: { clientId: string; guildId: string | null }, mode: PublishMode, body = commandPayload()): Promise<PublishResult> {
  const names = body.map((command) => command.name);
  if (mode === 'guild') {
    if (!ids.guildId) throw new PublishError('Para publicar solo en un servidor hace falta DISCORD_GUILD_ID en el archivo .env.');
    await rest.put(Routes.applicationGuildCommands(ids.clientId, ids.guildId), { body });
    return { mode, names, clearedGuild: false, changed: true };
  }

  // Lo que había antes, para saber si esta publicación cambia algo. Si no se puede leer, se da por cambiado.
  const before = await rest.get?.(Routes.applicationCommands(ids.clientId)).catch(() => null);
  const after = await rest.put(Routes.applicationCommands(ids.clientId), { body });
  const changed = commandsChanged(before, after);
  let clearedGuild = false;
  if (ids.guildId) {
    try {
      await rest.put(Routes.applicationGuildCommands(ids.clientId, ids.guildId), { body: [] });
      clearedGuild = true;
    } catch (error) {
      // Si el bot ya no está en el servidor de pruebas no hay nada que vaciar: no es un fallo.
      const status = error instanceof Error && 'status' in error ? error.status : null;
      if (status !== 403 && status !== 404) throw error;
    }
  }
  return { mode, names, clearedGuild, changed };
}
