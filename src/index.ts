// Arranque del bot: `npm start`.
//
// Códigos de salida, para quien lo mantiene encendido (scripts/mantener-encendido.ps1, systemd):
//   0  parada pedida (Ctrl+C, SIGTERM)
//   1  fallo inesperado: tiene sentido volver a arrancarlo
//   2  hay que arreglar algo antes (configuración, token, migraciones): reiniciar no sirve

import { startLocalApi } from './api/local-api.ts';
import { buildSummary } from './api/summary.ts';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config/env.ts';
import { backupIfStale } from './db/backup.ts';
import { acquireInstanceLock } from './db/instance-lock.ts';
import { MigrationError } from './db/migrate.ts';
import { createBot, liveState } from './discord/bot.ts';
import { discordLobbyMessenger } from './discord/lobby-messenger.ts';
import { readOverview } from './domain/stats/overview.ts';
import { createLogger, describeError } from './logger.ts';

const EXIT_NEEDS_FIX = 2;
const BACKUP_EVERY_HOURS = 24;

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  const instance = config.databasePath === ':memory:' ? null : acquireInstanceLock(config.databasePath);
  if (config.databasePath !== ':memory:' && !instance) {
    console.error(`Ya hay otro bot en marcha con la base de datos ${config.databasePath}. Dos a la vez responderían dos veces a cada comando: cierra el otro antes de arrancar este.`);
    process.exit(EXIT_NEEDS_FIX);
  }

  const app = buildApp(config, logger);
  logger.info('Base de datos lista', { archivo: config.databasePath, migraciones: app.migrationsApplied });
  if (!config.riot.apiKey) logger.warn('Sin RIOT_API_KEY: el bot arranca, pero /vincular está desactivado.');

  // Copia diaria. Un fallo al copiar se apunta, pero nunca para el bot.
  const backup = () => {
    if (!app.backupDir) return;
    try {
      const copy = backupIfStale(app.db, app.backupDir, { maxAgeHours: BACKUP_EVERY_HOURS, keep: config.backup.keep });
      if (copy) logger.info('Copia de seguridad hecha', { copia: copy, seConservan: config.backup.keep });
    } catch (error) {
      logger.error('No se pudo hacer la copia de seguridad', describeError(error));
    }
  };
  backup();
  const backupTimer = setInterval(backup, 3_600_000);
  backupTimer.unref();

  const client = createBot(app.ctx, app.registry);
  app.ctx.lobby = discordLobbyMessenger(client, logger);

  // API local de solo lectura para NEXUS (estado del bot y recuentos; sin datos de jugadores).
  const startedAt = new Date().toISOString();
  const api = config.localApiPort
    ? await startLocalApi({ port: config.localApiPort, logger, summary: () => buildSummary({ config, overview: readOverview(app.db), live: liveState(client, startedAt), commands: app.ctx.commandList }) })
    : null;
  if (api) logger.info('API local para NEXUS', { direccion: `http://127.0.0.1:${api.port}/v1/resumen` });

  let closing = false;
  const shutdown = (signal: string, code = 0) => {
    if (closing) return;
    closing = true;
    logger.info('Cerrando', { signal });
    clearInterval(backupTimer);
    void api?.close();
    // Si Discord no responde al cerrar, no se espera para siempre.
    const force = setTimeout(() => process.exit(code), 5_000);
    force.unref();
    void client
      .destroy()
      .catch(() => {})
      .finally(() => {
        try {
          app.db.close();
        } catch {
          // ya estaba cerrada
        }
        instance?.release();
        process.exit(code);
      });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error('Promesa rechazada sin atender', describeError(reason)));
  // Tras una excepción sin capturar el proceso puede haber quedado a medias: se cierra con orden
  // (la base de datos no pierde nada, cada cambio es una transacción) y quien lo vigila lo reinicia.
  process.on('uncaughtException', (error) => {
    logger.error('Error inesperado: el bot se cierra para reiniciarse limpio', describeError(error));
    shutdown('uncaughtException', 1);
  });

  await client.login(config.discord.token);
}

main().catch((error: unknown) => {
  // Los errores de configuración y de migraciones ya explican qué hacer: sin traza.
  if (error instanceof ConfigError || error instanceof MigrationError) {
    console.error(error.message);
    process.exit(EXIT_NEEDS_FIX);
  }
  if (error instanceof Error && 'code' in error && error.code === 'TokenInvalid') {
    console.error('Discord rechaza el token del bot. Revisa DISCORD_TOKEN en el archivo .env (pestaña "Bot" del portal de desarrolladores).');
    process.exit(EXIT_NEEDS_FIX);
  }
  console.error(error);
  process.exit(1);
});
