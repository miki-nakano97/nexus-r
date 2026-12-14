// Montaje de la aplicación: une configuración, base de datos, Riot y dominio en un contexto.
// Separado de `index.ts` para poder montarla en las pruebas sin conectarse a Discord.

import type { Config } from './config/env.ts';
import { openDatabase, type Db } from './db/database.ts';
import { migrate } from './db/migrate.ts';
import { buildRegistry, commandList } from './discord/commands/index.ts';
import type { AppContext, Registry } from './discord/types.ts';
import { LinkingService, type RiotGateway } from './domain/players/linking-service.ts';
import type { Logger } from './logger.ts';
import { RiotClient } from './riot/client.ts';
import { DataDragon } from './riot/ddragon.ts';

export type App = { ctx: AppContext; registry: Registry; db: Db; migrationsApplied: string[] };

export type AppOverrides = { db?: Db; riot?: RiotGateway | null; ddragon?: DataDragon; sleep?: (ms: number) => Promise<void> };

export function buildApp(config: Config, logger: Logger, overrides: AppOverrides = {}): App {
  const db = overrides.db ?? openDatabase(config.databasePath);
  const { applied } = migrate(db);

  const riot = overrides.riot !== undefined ? overrides.riot : config.riot.apiKey ? new RiotClient({ apiKey: config.riot.apiKey }) : null;
  const linking = new LinkingService({ db, riot, defaultPlatform: config.riot.defaultPlatform, sleep: overrides.sleep });

  const registry = buildRegistry();
  const ctx: AppContext = { config, db, logger, linking, ddragon: overrides.ddragon ?? new DataDragon(), commandList: commandList(registry) };
  return { ctx, registry, db, migrationsApplied: applied };
}
