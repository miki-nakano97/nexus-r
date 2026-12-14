import { z } from 'zod';

/**
 * Nexus-R, el bot de Discord de NEXUS (proyecto aparte: organiza partidas de League of Legends
 * en servidores de Discord). Es público: cualquiera puede añadirlo a su servidor con el enlace
 * de `inviteUrl()`, que solo necesita el ID de la aplicación (público por diseño: va en el enlace).
 *
 * En el PC donde vive el bot, NEXUS lee además su API local de solo lectura (127.0.0.1:47914,
 * a través de BOT_PROXY, build/mobile-access.ts): estado, recuentos y servidores. Nunca datos de
 * jugadores. NEXUS no escribe nada en el bot. Sin esa API (otro PC, NEXUS en internet, bot
 * apagado) queda la parte fija: qué hace, sus comandos y el botón de invitar.
 */
export const BOT_NAME = 'Nexus-R';
export const BOT_CLIENT_ID = '1581881251936080005';
export const BOT_PROXY = '/__nexus/bot';
export const BOT_CACHE = 'nexus-bot';
/** Ver canales + enviar mensajes + insertar enlaces. El bot no lee los mensajes del servidor. */
export const BOT_PERMISSIONS = '19456';

const AUTHORIZE = 'https://discord.com/oauth2/authorize';

export function inviteUrl(clientId: string = BOT_CLIENT_ID) {
  const params = new URLSearchParams({ client_id: clientId, scope: 'bot applications.commands', permissions: BOT_PERMISSIONS, integration_type: '0' });
  return `${AUTHORIZE}?${params}`;
}

const count = z.number().int().min(0);
/**
 * Detalle de las partidas terminadas (lados, formatos, duración, actividad por día). Lo añadió
 * el bot el 14/12/2026 y aquí es opcional en todas partes: un bot anterior sigue leyéndose.
 * Son solo recuentos: ningún dato de jugadores.
 */
const detailSchema = z.object({
  victoriasAzul: count,
  victoriasRojo: count,
  formatos: z.array(z.object({ formato: count, partidas: count })).max(10),
  duracionMedia: z.number().min(0).max(600).nullable(),
  actividad: z.array(z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), partidas: count })).max(62),
  jugadoresActivos: count,
});
export const botSchema = z.object({
  version: z.literal(1),
  generado: z.string(),
  bot: z.object({
    nombre: z.string().min(1).max(60),
    usuario: z.string().max(80).nullable(),
    avatar: z.string().max(500).nullable(),
    clientId: z.string().regex(/^\d{17,20}$/),
    invitacion: z.string().max(500),
    conectado: z.boolean(),
    encendidoDesde: z.string(),
    riot: z.boolean(),
  }),
  totales: z.object({ servidores: count, jugadores: count, cuentasVinculadas: count, partidas: count, terminadas: count, enMarcha: count, canceladas: count }),
  detalle: detailSchema.optional(),
  servidores: z.array(z.object({
    id: z.string().max(40), nombre: z.string().max(200), icono: z.string().max(500).nullable(), miembros: count.nullable(),
    presente: z.boolean(), partidas: count, terminadas: count, enMarcha: count, ultima: z.string().nullable(),
    canceladas: count.optional(), jugadores: count.optional(), victoriasAzul: count.optional(), victoriasRojo: count.optional(),
  })).max(200),
  recientes: z.array(z.object({ servidor: z.string().max(200), numero: count, formato: count, estado: z.string().max(40), ganador: z.string().max(10).nullable(), fecha: z.string(), jugadores: count.optional(), minutos: z.number().min(0).max(600).nullable().optional() })).max(50),
  comandos: z.array(z.object({ nombre: z.string().max(60), descripcion: z.string().max(200) })).max(60),
});
export type BotSummary = z.infer<typeof botSchema>;
export type BotDetail = z.infer<typeof detailSchema>;

/** Solo imágenes del CDN de Discord, por HTTPS. */
export function discordImage(url: string | null | undefined) {
  if (!url) return null;
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'cdn.discordapp.com' ? u.href : null; }
  catch { return null; }
}

/**
 * El resumen del bot ya validado, o null si no es lo que se espera. El enlace de invitación
 * nunca se toma tal cual: si no es el de autorización de Discord, se reconstruye.
 */
export function parseBot(value: unknown): BotSummary | null {
  const result = botSchema.safeParse(value);
  if (!result.success) return null;
  const data = result.data;
  let invitacion = inviteUrl(data.bot.clientId);
  try {
    const u = new URL(data.bot.invitacion);
    if (u.origin + u.pathname === AUTHORIZE && u.searchParams.get('client_id') === data.bot.clientId) invitacion = u.href;
  } catch { /* se queda el reconstruido */ }
  return {
    ...data,
    bot: { ...data.bot, invitacion, avatar: discordImage(data.bot.avatar) },
    servidores: data.servidores.map(s => ({ ...s, icono: discordImage(s.icono) })),
  };
}

/** Lo que el bot sabe hacer, para cuando no hay API local que lo diga. */
export const BOT_COMMANDS: { nombre: string; descripcion: string }[] = [
  { nombre: 'partida crear', descripcion: 'Crea una partida y abre las inscripciones' },
  { nombre: 'partida apuntarse', descripcion: 'Apúntate a una partida abierta' },
  { nombre: 'partida abandonar', descripcion: 'Sal de una partida antes de que empiece' },
  { nombre: 'partida ver', descripcion: 'Muestra una partida: en marcha con sus botones, o una ya terminada' },
  { nombre: 'partida lista', descripcion: 'Partidas en marcha en este servidor' },
  { nombre: 'perfil', descripcion: 'Muestra el perfil de un jugador' },
  { nombre: 'ranking', descripcion: 'Clasificación de la comunidad (solo partidas organizadas con el bot)' },
  { nombre: 'historial', descripcion: 'Partidas terminadas de la comunidad o de un jugador' },
  { nombre: 'versus', descripcion: 'Dos jugadores cara a cara: cuánto han jugado juntos y enfrentados' },
  { nombre: 'estadisticas', descripcion: 'Cifras y récords de la comunidad en este servidor' },
  { nombre: 'vincular', descripcion: 'Vincula tu cuenta de League of Legends con tu usuario de Discord' },
  { nombre: 'desvincular', descripcion: 'Desvincula tu cuenta de League of Legends' },
  { nombre: 'admin resultado', descripcion: 'Administradores: fija o corrige el resultado de una partida' },
  { nombre: 'admin anular', descripcion: 'Administradores: anula una partida; deja de contar en las estadísticas' },
  { nombre: 'admin registro', descripcion: 'Administradores: cambios hechos a mano en una partida' },
  { nombre: 'invitar', descripcion: 'Enlace para añadir el bot a otro servidor' },
  { nombre: 'ayuda', descripcion: 'Qué hace el bot y qué comandos tiene' },
];

const STATES: Record<string, string> = {
  open: 'Inscripciones abiertas', closed: 'Inscripciones cerradas', teams: 'Equipos hechos', in_progress: 'En juego',
  awaiting_result: 'Esperando confirmación', cancelled: 'Cancelada',
};
/** Estado de una partida en palabras. */
export function matchLabel(estado: string, ganador: string | null) {
  if (estado === 'finished') return ganador === 'blue' ? 'Ganó el Azul' : ganador === 'red' ? 'Ganó el Rojo' : 'Terminada';
  return STATES[estado] ?? 'En marcha';
}
export const formatLabel = (size: number) => `${size} vs ${size}`;
export const matchNumber = (n: number) => '#' + String(n).padStart(3, '0');
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;

/** «hace 5 min», «hace 2 h», «hace 3 días». Una fecha que no se entiende da cadena vacía. */
export function ago(iso: string | null | undefined, now: Date) {
  const then = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(then)) return '';
  const minutes = Math.max(0, Math.floor((now.getTime() - then) / 60_000));
  if (minutes < 1) return 'ahora mismo';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** 95 → «1 h 35 min». */
export function minutesLabel(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «2026-12-09» → «9 dic». Lo que no sea una fecha se devuelve tal cual. */
export function dayLabel(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month}` : day;
}

/** Reparto en porcentajes enteros que suman 100, o null si no hay nada que repartir. */
export function sideShare(azul: number, rojo: number): { azul: number; rojo: number } | null {
  const total = azul + rojo;
  if (!(total > 0)) return null;
  const share = Math.round((azul / total) * 100);
  return { azul: share, rojo: 100 - share };
}

export type BotState = 'online' | 'connecting' | 'silent' | 'unknown';
/**
 * Qué decir del bot:
 *  - online / connecting: su API local responde ahora mismo.
 *  - silent: no responde, pero este NEXUS ya lo ha leído alguna vez (es el PC donde vive: está apagado).
 *  - unknown: nunca se ha leído desde aquí (otro PC, o NEXUS en internet): no se sabe y no se afirma nada.
 */
export function botState(data: BotSummary | null, live: boolean): BotState {
  if (!data) return 'unknown';
  if (!live) return 'silent';
  return data.bot.conectado ? 'online' : 'connecting';
}
