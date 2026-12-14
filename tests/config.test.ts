import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, loadConfig, loadDatabasePath } from '../src/config/env.ts';

const base = { DISCORD_TOKEN: 'token-de-prueba', DISCORD_CLIENT_ID: '123456789012345678' };

test('configuración mínima: valores por defecto', () => {
  const config = loadConfig(base);
  assert.equal(config.discord.guildId, null);
  assert.equal(config.riot.apiKey, null);
  assert.equal(config.riot.defaultPlatform, 'euw1');
  assert.equal(config.databasePath, 'data/bot.sqlite');
  assert.equal(config.logLevel, 'info');
});

test('una variable vacía cuenta como no definida', () => {
  const config = loadConfig({ ...base, RIOT_API_KEY: '', DISCORD_GUILD_ID: '   ', BOT_NAME: '' });
  assert.equal(config.riot.apiKey, null);
  assert.equal(config.discord.guildId, null);
  assert.equal(config.botName, 'Nexus-R');
});

test('sin token: error claro que nombra la variable y no arranca', () => {
  assert.throws(
    () => loadConfig({ DISCORD_CLIENT_ID: base.DISCORD_CLIENT_ID }),
    (error: unknown) => error instanceof ConfigError && /DISCORD_TOKEN/.test(error.message) && /\.env/.test(error.message),
  );
});

test('valores con formato incorrecto se rechazan', () => {
  assert.throws(() => loadConfig({ ...base, DISCORD_CLIENT_ID: 'abc' }), /DISCORD_CLIENT_ID/);
  assert.throws(() => loadConfig({ ...base, RIOT_API_KEY: 'no-es-una-clave' }), /RIOT_API_KEY/);
  assert.throws(() => loadConfig({ ...base, RIOT_DEFAULT_PLATFORM: 'euw' }), /RIOT_DEFAULT_PLATFORM/);
});

test('el error de configuración nunca repite el valor del token', () => {
  try {
    loadConfig({ DISCORD_TOKEN: 'secreto-123', DISCORD_CLIENT_ID: 'mal' });
    assert.fail('debía fallar');
  } catch (error) {
    assert.ok(!(error as Error).message.includes('secreto-123'));
  }
});

test('los scripts de base de datos no necesitan el token', () => {
  assert.equal(loadDatabasePath({}), 'data/bot.sqlite');
  assert.equal(loadDatabasePath({ DATABASE_PATH: 'otra.sqlite' }), 'otra.sqlite');
});
