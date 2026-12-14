// `npm run comandos`: publica los comandos slash en Discord.
// Con DISCORD_GUILD_ID aparecen al instante en ese servidor y solo en él (se retiran los
// globales para que no salgan duplicados); sin él se publican como globales, para todos
// los servidores, y Discord puede tardar hasta una hora en mostrarlos.
// Hay que repetirlo solo cuando cambia la definición de algún comando.

import { REST, Routes } from 'discord.js';
import { ConfigError, loadConfig } from '../config/env.ts';
import { COMMANDS } from './commands/index.ts';

try {
  const config = loadConfig();
  const body = COMMANDS.map((command) => command.data.toJSON());
  const rest = new REST().setToken(config.discord.token);
  const { clientId, guildId } = config.discord;
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    // Si antes se publicaron como globales, en ese servidor saldrían dos veces: se vacían.
    await rest.put(Routes.applicationCommands(clientId), { body: [] });
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
  }
  console.log(`${body.length} comandos publicados ${guildId ? `en el servidor ${guildId}` : 'como globales (pueden tardar hasta 1 hora en aparecer)'}: ${body.map((c) => '/' + c.name).join(', ')}`);
} catch (error) {
  if (error instanceof ConfigError) console.error(error.message);
  else if (error instanceof Error && 'status' in error && error.status === 401) console.error('Discord rechaza el token del bot. Revisa DISCORD_TOKEN en el archivo .env.');
  else if (error instanceof Error && 'status' in error && (error.status === 403 || error.status === 404)) console.error('Discord no deja publicar los comandos. Revisa DISCORD_CLIENT_ID y DISCORD_GUILD_ID, y que el bot esté invitado a ese servidor con el permiso "applications.commands".');
  else console.error(error);
  process.exitCode = 1;
}
