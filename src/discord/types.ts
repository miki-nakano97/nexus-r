// Contratos de la capa de Discord. Un comando o un botón nuevos solo necesitan cumplir
// estos tipos y apuntarse en `commands/index.ts`.

import type { ButtonInteraction, ChatInputCommandInteraction, RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import type { Config } from '../config/env.ts';
import type { Db } from '../db/database.ts';
import type { LinkingService } from '../domain/players/linking-service.ts';
import type { Logger } from '../logger.ts';
import type { DataDragon } from '../riot/ddragon.ts';

/** Todo lo que un comando puede necesitar. Se construye una vez en `index.ts`. */
export type AppContext = {
  config: Config;
  db: Db;
  logger: Logger;
  linking: LinkingService;
  ddragon: DataDragon;
  /** Para /ayuda: se rellena con los comandos registrados. */
  commandList: { name: string; description: string }[];
};

export type Command = {
  data: { name: string; description: string; toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
  execute(interaction: ChatInputCommandInteraction, ctx: AppContext): Promise<void>;
};

/**
 * Los botones llevan un customId «ámbito:acción[:dato]». El ámbito decide qué manejador
 * lo atiende. El estado vive en la base de datos, no en el botón: tras reiniciar el bot,
 * un botón antiguo sigue funcionando o explica por qué ya no vale.
 */
export type ButtonHandler = {
  scope: string;
  execute(interaction: ButtonInteraction, action: string, ctx: AppContext): Promise<void>;
};

export type Registry = {
  commands: Map<string, Command>;
  buttons: Map<string, ButtonHandler>;
};
