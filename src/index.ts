// Arranque del bot: `npm start`.

import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config/env.ts';
import { MigrationError } from './db/migrate.ts';
import { createBot } from './discord/bot.ts';
import { discordLobbyMessenger } from './discord/lobby-messenger.ts';
import { createLogger, describeError } from './logger.ts';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  const app = buildApp(config, logger);
  logger.info('Base de datos lista', { archivo: config.databasePath, migraciones: app.migrationsApplied });
  if (!config.riot.apiKey) logger.warn('Sin RIOT_API_KEY: el bot arranca, pero /vincular está desactivado.');

  const client = createBot(app.ctx, app.registry);
  app.ctx.lobby = discordLobbyMessenger(client, logger);

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info('Cerrando', { signal });
    void client.destroy().finally(() => {
      app.db.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error('Promesa rechazada sin atender', describeError(reason)));

  await client.login(config.discord.token);
}

main().catch((error: unknown) => {
  // Los errores de configuración y de migraciones ya explican qué hacer: sin traza.
  if (error instanceof ConfigError || error instanceof MigrationError) console.error(error.message);
  else if (error instanceof Error && 'code' in error && error.code === 'TokenInvalid') console.error('Discord rechaza el token del bot. Revisa DISCORD_TOKEN en el archivo .env (pestaña "Bot" del portal de desarrolladores).');
  else console.error(error);
  process.exit(1);
});
