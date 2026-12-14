// Montaje de la aplicación: une configuración, base de datos, Riot y dominio en un contexto.
// Separado de `index.ts` para poder montarla en las pruebas sin conectarse a Discord.

import type { Config } from './config/env.ts';
import { openDatabase, type Db } from './db/database.ts';
import { migrate } from './db/migrate.ts';
import { buildRegistry, commandList } from './discord/commands/index.ts';
import { noLobbyMessenger, type LobbyMessenger } from './discord/lobby-messenger.ts';
import type { AppContext, Registry } from './discord/types.ts';
import { MatchService } from './domain/matches/match-service.ts';
import { ResultService } from './domain/matches/result-service.ts';
import { StatsService } from './domain/stats/stats-service.ts';
import { PendingActions } from './discord/pending-actions.ts';
import { LinkingService, type RiotGateway } from './domain/players/linking-service.ts';
import type { Rng } from './domain/teams/strategy.ts';
import type { Logger } from './logger.ts';
import { RiotClient } from './riot/client.ts';
import { DataDragon } from './riot/ddragon.ts';

export type App = { ctx: AppContext; registry: Registry; db: Db; migrationsApplied: string[] };

export type AppOverrides = {
  db?: Db;
  riot?: RiotGateway | null;
  ddragon?: DataDragon;
  sleep?: (ms: number) => Promise<void>;
  rng?: Rng;
  lobby?: LobbyMessenger;
};

export function buildApp(config: Config, logger: Logger, overrides: AppOverrides = {}): App {
  const db = overrides.db ?? openDatabase(config.databasePath);
  const { applied } = migrate(db);

  const riot = overrides.riot !== undefined ? overrides.riot : config.riot.apiKey ? new RiotClient({ apiKey: config.riot.apiKey }) : null;
  const linking = new LinkingService({ db, riot, defaultPlatform: config.riot.defaultPlatform, sleep: overrides.sleep });
  const matches = new MatchService({ db, rng: overrides.rng });

  const registry = buildRegistry();
  const ctx: AppContext = {
    config,
    db,
    logger,
    linking,
    matches,
    results: new ResultService({ db }),
    stats: new StatsService({ db }),
    pending: new PendingActions(),
    lobby: overrides.lobby ?? noLobbyMessenger,
    ddragon: overrides.ddragon ?? new DataDragon(),
    commandList: commandList(registry),
  };
  return { ctx, registry, db, migrationsApplied: applied };
}
