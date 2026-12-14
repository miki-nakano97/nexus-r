// Montaje de la aplicación: une configuración, base de datos, Riot y dominio en un contexto.
// Separado de `index.ts` para poder montarla en las pruebas sin conectarse a Discord.

import { dirname, join } from 'node:path';
import type { Config } from './config/env.ts';
import { createBackup } from './db/backup.ts';
import { openDatabase, type Db } from './db/database.ts';
import { migrate, migrationStatus } from './db/migrate.ts';
import { buildRegistry, commandList } from './discord/commands/index.ts';
import { noLobbyMessenger, type LobbyMessenger } from './discord/lobby-messenger.ts';
import type { AppContext, Registry } from './discord/types.ts';
import { MatchService } from './domain/matches/match-service.ts';
import { ResultService } from './domain/matches/result-service.ts';
import { StatsService } from './domain/stats/stats-service.ts';
import { PendingActions } from './discord/pending-actions.ts';
import { LinkingService, type RiotGateway } from './domain/players/linking-service.ts';
import type { Rng } from './domain/teams/strategy.ts';
import { describeError, type Logger } from './logger.ts';
import { RiotClient } from './riot/client.ts';
import { DataDragon } from './riot/ddragon.ts';

export type App = {
  ctx: AppContext;
  registry: Registry;
  db: Db;
  migrationsApplied: string[];
  /** Dónde van las copias de seguridad; null si la base de datos no es un archivo (pruebas). */
  backupDir: string | null;
};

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
  const backupDir = overrides.db || config.databasePath === ':memory:' ? null : (config.backup.dir ?? join(dirname(config.databasePath), 'copias'));

  // Antes de cambiar el esquema de una base de datos con datos, una copia. Si la copia falla,
  // no se migra: mejor no arrancar que cambiar el esquema sin red.
  const status = migrationStatus(db);
  if (backupDir && status.applied > 0 && status.pending.length) {
    const copy = createBackup(db, backupDir);
    logger.info('Copia de seguridad antes de migrar', { copia: copy, migraciones: status.pending });
  }
  const { applied } = migrate(db);

  const riot = overrides.riot !== undefined ? overrides.riot : config.riot.apiKey ? new RiotClient({ apiKey: config.riot.apiKey, onFailure: riotFailureLogger(logger) }) : null;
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
  return { ctx, registry, db, migrationsApplied: applied, backupDir };
}

/**
 * Apunta los fallos de Riot para quien administra el bot. La clave caducada es el fallo más
 * probable (la de desarrollo dura 24 horas) y se repite en cada petición: se avisa una vez
 * cada diez minutos, no en cada intento.
 */
export function riotFailureLogger(logger: Logger, now: () => number = Date.now): (error: Error & { kind: string; status: number | null }, endpoint: string) => void {
  let lastUnauthorized = -Infinity;
  return (error, endpoint) => {
    if (error.kind === 'unauthorized') {
      if (now() - lastUnauthorized < 600_000) return;
      lastUnauthorized = now();
      logger.error('Riot rechaza la clave de la API: ha caducado o no es válida. Renueva RIOT_API_KEY en .env y reinicia el bot.', { endpoint, status: error.status });
      return;
    }
    logger.warn('Fallo al consultar a Riot', { endpoint, kind: error.kind, status: error.status, ...describeError(error), stack: undefined, name: undefined });
  };
}
