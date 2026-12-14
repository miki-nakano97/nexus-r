// Aviso a los servidores de que la lista de comandos ha cambiado.
//
// Discord publica los comandos globales al momento, pero cada Discord abierto guarda la lista
// de cada servidor y no la vuelve a pedir hasta que se reinicia: quien ya tenía el servidor
// abierto no ve los comandos nuevos. En cambio, cuando cambian los comandos *propios* de un
// servidor, Discord avisa a quienes lo tienen abierto y estos piden la lista entera otra vez,
// con los globales nuevos incluidos.
//
// Así que el aviso es eso: crear un comando propio en cada servidor y borrarlo a los pocos
// segundos. No queda nada publicado de más. Comprobado en un servidor real el 14/12/2026 (los
// comandos nuevos aparecieron sin reiniciar Discord); este efecto no está en la documentación
// de Discord, así que si un día deja de servir, lo seguro sigue siendo reiniciar Discord.

import { Routes, type REST } from 'discord.js';

type Rest = Pick<REST, 'get' | 'post' | 'delete'>;

/** El comando que se crea y se borra. Si alguien llega a usarlo, el bot responde «Comando desconocido». */
export const REFRESH_COMMAND = { name: 'actualizando', description: 'El bot está actualizando su lista de comandos', type: 1 } as const;
/** Cuánto vive el comando temporal: lo que se probó en real. */
export const REFRESH_HOLD_MS = 4000;
const GUILD_PAGE = 200;

export type RefreshResult = { total: number; refreshed: number; failed: string[] };
export type RefreshOptions = { holdMs?: number; concurrency?: number; sleep?: (ms: number) => Promise<void>; onGuild?: (guildId: string, ok: boolean) => void };

/** Todos los servidores donde está el bot (Discord los da de 200 en 200). */
export async function listGuildIds(rest: Pick<REST, 'get'>): Promise<string[]> {
  const ids: string[] = [];
  for (;;) {
    const query = new URLSearchParams({ limit: String(GUILD_PAGE) });
    const last = ids.at(-1);
    if (last) query.set('after', last);
    const page = (await rest.get(Routes.userGuilds(), { query })) as { id: string }[];
    ids.push(...page.map((guild) => guild.id));
    if (page.length < GUILD_PAGE) return ids;
  }
}

/** Avisa a un servidor. Solo toca su propio comando temporal: los demás comandos del servidor no se tocan. */
export async function refreshGuild(rest: Rest, clientId: string, guildId: string, options: Pick<RefreshOptions, 'holdMs' | 'sleep'> = {}): Promise<void> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const created = (await rest.post(Routes.applicationGuildCommands(clientId, guildId), { body: REFRESH_COMMAND })) as { id: string };
  try {
    await sleep(options.holdMs ?? REFRESH_HOLD_MS);
  } finally {
    // Pase lo que pase, el comando temporal no se queda.
    await rest.delete(Routes.applicationGuildCommand(clientId, guildId, created.id));
  }
}

/**
 * Avisa a todos los servidores, unos cuantos a la vez. Un servidor que falla (por ejemplo, uno
 * donde el bot se añadió sin permiso para comandos) se apunta y se sigue con los demás.
 */
export async function refreshGuilds(rest: Rest, clientId: string, options: RefreshOptions = {}): Promise<RefreshResult> {
  const guilds = await listGuildIds(rest);
  const failed: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < guilds.length) {
      const guildId = guilds[next++]!;
      try {
        await refreshGuild(rest, clientId, guildId, options);
        options.onGuild?.(guildId, true);
      } catch {
        failed.push(guildId);
        options.onGuild?.(guildId, false);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 5, guilds.length)) }, worker));
  return { total: guilds.length, refreshed: guilds.length - failed.length, failed };
}
