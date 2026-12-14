// `npm run comandos`: publica los comandos slash para todos los servidores (bot público).
// `npm run comandos:servidor`: solo en el servidor de pruebas (DISCORD_GUILD_ID), al instante.
// `npm run comandos:avisar`: publica y avisa a los servidores aunque nada haya cambiado.
// Hay que repetirlo solo cuando cambia la definición de algún comando.
//
// Si la publicación para todos cambia algo, se avisa a cada servidor para que los Discord que
// ya están abiertos recarguen la lista sin tener que reiniciarse (refresh-guilds.ts).

import { REST } from 'discord.js';
import { ConfigError, loadConfig } from '../config/env.ts';
import { PublishError, publishCommands } from './publish-commands.ts';
import { refreshGuilds } from './refresh-guilds.ts';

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

    if (result.changed || process.argv.includes('--avisar')) {
      console.log(result.changed ? 'Los comandos han cambiado: aviso a los servidores para que recarguen la lista…' : 'Aviso a los servidores para que recarguen la lista…');
      try {
        const refresh = await refreshGuilds(rest, config.discord.clientId);
        console.log(`Servidores avisados: ${refresh.refreshed} de ${refresh.total}.`);
        if (refresh.failed.length) console.log(`No se pudo avisar a ${refresh.failed.length} (${refresh.failed.join(', ')}): allí verán los comandos nuevos al reiniciar Discord.`);
      } catch (error) {
        // Los comandos ya están publicados: que el aviso falle no es un fallo de la publicación.
        console.log(`No se ha podido avisar a los servidores (${error instanceof Error ? error.message : 'error desconocido'}). Los comandos están publicados; se verán al reiniciar Discord.`);
      }
    } else {
      console.log('Nada ha cambiado desde la última publicación: no hace falta avisar a los servidores. Para avisar igualmente: npm run comandos:avisar');
    }
  }
} catch (error) {
  if (error instanceof ConfigError || error instanceof PublishError) console.error(error.message);
  else if (error instanceof Error && 'status' in error && error.status === 401) console.error('Discord rechaza el token del bot. Revisa DISCORD_TOKEN en el archivo .env.');
  else if (error instanceof Error && 'status' in error && (error.status === 403 || error.status === 404)) console.error('Discord no deja publicar los comandos. Revisa DISCORD_CLIENT_ID y DISCORD_GUILD_ID, y que el bot esté invitado a ese servidor con el permiso "applications.commands".');
  else console.error(error);
  process.exitCode = 1;
}
