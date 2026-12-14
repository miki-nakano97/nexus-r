// `npm run comandos`: publica los comandos slash para todos los servidores (bot público).
// `npm run comandos:servidor`: solo en el servidor de pruebas (DISCORD_GUILD_ID), al instante.
// Hay que repetirlo solo cuando cambia la definición de algún comando.

import { REST } from 'discord.js';
import { ConfigError, loadConfig } from '../config/env.ts';
import { PublishError, publishCommands } from './publish-commands.ts';

try {
  const config = loadConfig();
  const rest = new REST().setToken(config.discord.token);
  const result = await publishCommands(rest, config.discord, process.argv.includes('--servidor') ? 'guild' : 'global');
  const list = result.names.map((name) => '/' + name).join(', ');
  if (result.mode === 'guild') {
    console.log(`${result.names.length} comandos publicados solo en el servidor ${config.discord.guildId}: ${list}`);
    console.log('Los comandos globales no se han tocado: si existen, en ese servidor se verán dos veces hasta que publiques con "npm run comandos".');
  } else {
    console.log(`${result.names.length} comandos publicados para todos los servidores: ${list}`);
    if (result.clearedGuild) console.log(`Se han retirado los comandos propios del servidor de pruebas ${config.discord.guildId} para que no salgan duplicados.`);
  }
} catch (error) {
  if (error instanceof ConfigError || error instanceof PublishError) console.error(error.message);
  else if (error instanceof Error && 'status' in error && error.status === 401) console.error('Discord rechaza el token del bot. Revisa DISCORD_TOKEN en el archivo .env.');
  else if (error instanceof Error && 'status' in error && (error.status === 403 || error.status === 404)) console.error('Discord no deja publicar los comandos. Revisa DISCORD_CLIENT_ID y DISCORD_GUILD_ID, y que el bot esté invitado a ese servidor con el permiso "applications.commands".');
  else console.error(error);
  process.exitCode = 1;
}
