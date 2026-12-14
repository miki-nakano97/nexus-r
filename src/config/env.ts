// Configuración: todo sale de variables de entorno, validadas al arrancar.
// Ninguna clave vive en el código (ver .env.example).

import { z } from 'zod';
import { DEFAULT_LOCAL_API_PORT } from '../api/local-api.ts';
import { LOG_LEVELS } from '../logger.ts';
import { PLATFORMS } from '../riot/routing.ts';

const snowflake = z.string({ error: 'falta (es un ID numérico de Discord)' }).regex(/^\d{17,20}$/, 'debe ser un ID numérico de Discord');

const databaseSchema = z.object({
  DATABASE_PATH: z.string().min(1).default('data/bot.sqlite'),
});

const schema = databaseSchema.extend({
  DISCORD_TOKEN: z.string({ error: 'falta el token del bot' }).min(1),
  DISCORD_CLIENT_ID: snowflake,
  DISCORD_GUILD_ID: snowflake.optional(),
  RIOT_API_KEY: z.string().regex(/^RGAPI-[\w-]+$/, 'debe empezar por RGAPI-').optional(),
  RIOT_DEFAULT_PLATFORM: z.enum(PLATFORMS).default('euw1'),
  BOT_NAME: z.string().min(1).max(60).default('Nexus-R'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  BACKUP_DIR: z.string().min(1).optional(),
  BACKUP_KEEP: z.coerce.number({ error: 'debe ser un número' }).int().min(1, 'como mínimo 1').max(365).default(14),
  LOCAL_API_PORT: z.coerce.number({ error: 'debe ser un número de puerto' }).int().min(0).max(65535).default(DEFAULT_LOCAL_API_PORT),
});

export type Config = {
  discord: { token: string; clientId: string; guildId: string | null };
  riot: { apiKey: string | null; defaultPlatform: (typeof PLATFORMS)[number] };
  botName: string;
  databasePath: string;
  logLevel: (typeof LOG_LEVELS)[number];
  /** `dir` null = carpeta `copias` junto a la base de datos. */
  backup: { dir: string | null; keep: number };
  /** Puerto de la API local que lee NEXUS (solo 127.0.0.1). 0 = desactivada. */
  localApiPort: number;
};

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

type Env = Record<string, string | undefined>;

/** Una variable vacía (`CLAVE=`) cuenta como no definida. */
function clean(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    const trimmed = value?.trim();
    if (trimmed) out[key] = trimmed;
  }
  return out;
}

function parse<T>(type: z.ZodType<T>, env: Env): T {
  const result = type.safeParse(clean(env));
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.') || 'configuración'}: ${issue.message}`);
  throw new ConfigError(`Configuración incompleta o incorrecta. Revisa el archivo .env:\n${lines.join('\n')}`);
}

export function loadConfig(env: Env = process.env): Config {
  const v = parse(schema, env);
  return {
    discord: { token: v.DISCORD_TOKEN, clientId: v.DISCORD_CLIENT_ID, guildId: v.DISCORD_GUILD_ID ?? null },
    riot: { apiKey: v.RIOT_API_KEY ?? null, defaultPlatform: v.RIOT_DEFAULT_PLATFORM },
    botName: v.BOT_NAME,
    databasePath: v.DATABASE_PATH,
    logLevel: v.LOG_LEVEL,
    backup: { dir: v.BACKUP_DIR ?? null, keep: v.BACKUP_KEEP },
    localApiPort: v.LOCAL_API_PORT,
  };
}

/** Para los scripts que solo tocan la base de datos (no necesitan token). */
export function loadDatabasePath(env: Env = process.env): string {
  return parse(databaseSchema, env).DATABASE_PATH;
}
