// El resumen que el bot enseña a NEXUS (`GET /v1/resumen`). Las claves van en español, como
// en la API local de Bunker Diario, que NEXUS lee igual.
//
// No lleva ningún dato de jugadores (ni IDs ni nombres): solo el estado del bot, recuentos,
// los servidores donde está y las últimas partidas con su número y su resultado. El bloque
// `detalle` (lados, formatos, duración y actividad por día) también son solo recuentos.
// Lo que se añade es siempre opcional para quien lo lee: la versión no cambia por sumar campos.

import type { Config } from '../config/env.ts';
import { inviteUrl } from '../discord/invite.ts';
import type { Overview } from '../domain/stats/overview.ts';

export const SUMMARY_VERSION = 1;
export const MAX_SERVERS = 60;

/** Lo que solo sabe la conexión con Discord. */
export type LiveState = {
  connected: boolean;
  user: string | null;
  avatar: string | null;
  startedAt: string;
  guilds: { id: string; name: string; members: number | null; icon: string | null }[];
};

export type Summary = {
  version: number;
  generado: string;
  bot: { nombre: string; usuario: string | null; avatar: string | null; clientId: string; invitacion: string; conectado: boolean; encendidoDesde: string; riot: boolean };
  totales: { servidores: number; jugadores: number; cuentasVinculadas: number; partidas: number; terminadas: number; enMarcha: number; canceladas: number };
  detalle: {
    victoriasAzul: number;
    victoriasRojo: number;
    formatos: { formato: number; partidas: number }[];
    /** Minutos, del inicio al resultado confirmado; null si no se sabe. */
    duracionMedia: number | null;
    /** Partidas terminadas por día (UTC), de hace 13 días a hoy. */
    actividad: { dia: string; partidas: number }[];
    /** Jugadores distintos apuntados a alguna partida en los últimos 30 días (solo el número). */
    jugadoresActivos: number;
  };
  servidores: { id: string; nombre: string; icono: string | null; miembros: number | null; presente: boolean; partidas: number; terminadas: number; enMarcha: number; canceladas: number; jugadores: number; victoriasAzul: number; victoriasRojo: number; ultima: string | null }[];
  recientes: { servidor: string; numero: number; formato: number; estado: string; ganador: string | null; fecha: string; jugadores: number; minutos: number | null }[];
  comandos: { nombre: string; descripcion: string }[];
};

export function buildSummary(input: { config: Config; overview: Overview; live: LiveState; commands: { name: string; description: string }[]; now?: Date }): Summary {
  const { config, overview, live } = input;
  const stored = new Map(overview.guilds.map((guild) => [guild.guildId, guild]));
  const liveIds = new Set(live.guilds.map((guild) => guild.id));
  const row = (id: string, nombre: string, icono: string | null, miembros: number | null, presente: boolean) => {
    const data = stored.get(id);
    return { id, nombre, icono, miembros, presente, partidas: data?.matches ?? 0, terminadas: data?.finished ?? 0, enMarcha: data?.active ?? 0, canceladas: data?.cancelled ?? 0, jugadores: data?.players ?? 0, victoriasAzul: data?.blueWins ?? 0, victoriasRojo: data?.redWins ?? 0, ultima: data?.lastActivity ?? null };
  };
  // Los servidores donde está ahora, más los que tienen partidas guardadas aunque el bot ya
  // no esté (o todavía no se haya conectado a Discord).
  const servidores = [
    ...live.guilds.map((guild) => row(guild.id, guild.name, guild.icon, guild.members, true)),
    ...overview.guilds.filter((guild) => !liveIds.has(guild.guildId) && guild.matches > 0).map((guild) => row(guild.guildId, guild.name || 'Servidor', null, null, false)),
  ].sort((a, b) => Number(b.presente) - Number(a.presente) || b.partidas - a.partidas || a.nombre.localeCompare(b.nombre, 'es'));
  const names = new Map(servidores.map((server) => [server.id, server.nombre]));

  return {
    version: SUMMARY_VERSION,
    generado: (input.now ?? new Date()).toISOString(),
    bot: {
      nombre: config.botName,
      usuario: live.user,
      avatar: live.avatar,
      clientId: config.discord.clientId,
      invitacion: inviteUrl(config.discord.clientId),
      conectado: live.connected,
      encendidoDesde: live.startedAt,
      riot: config.riot.apiKey !== null,
    },
    totales: {
      servidores: live.connected ? live.guilds.length : servidores.length,
      jugadores: overview.players,
      cuentasVinculadas: overview.linkedAccounts,
      partidas: overview.matches,
      terminadas: overview.finished,
      enMarcha: overview.active,
      canceladas: overview.cancelled,
    },
    detalle: {
      victoriasAzul: overview.detail.blueWins,
      victoriasRojo: overview.detail.redWins,
      formatos: overview.detail.formats.map((format) => ({ formato: format.teamSize, partidas: format.matches })),
      duracionMedia: overview.detail.averageMinutes,
      actividad: overview.detail.daily.map((day) => ({ dia: day.day, partidas: day.matches })),
      jugadoresActivos: overview.detail.activePlayers,
    },
    servidores: servidores.slice(0, MAX_SERVERS),
    recientes: overview.recent.map((match) => ({ servidor: names.get(match.guildId) ?? (match.guildName || 'Servidor'), numero: match.number, formato: match.teamSize, estado: match.status, ganador: match.winner, fecha: match.at, jugadores: match.players, minutos: match.minutes })),
    comandos: input.commands.map((command) => ({ nombre: command.name, descripcion: command.description })),
  };
}
