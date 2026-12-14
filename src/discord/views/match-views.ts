// Mensajes de las partidas. Funciones puras: estado de la partida → embed y botones.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';
import type { MatchDetails, MatchStatus, Participant } from '../../domain/matches/match-repository.ts';
import type { MatchResult } from '../../domain/matches/match-service.ts';
import { teamsPending } from '../../domain/matches/result-service.ts';
import { durationMinutes } from '../../domain/stats/insights.ts';
import type { TeamSide } from '../../domain/teams/strategy.ts';
import { mapIconUrl } from '../../riot/assets.ts';
import { COLORS, errorEmbed, infoEmbed, minutesLabel, relativeTime, successEmbed, view, type View } from '../ui.ts';

export const MATCH_SCOPE = 'partida';

export const matchTag = (number: number) => `#${String(number).padStart(3, '0')}`;
export const formatLabel = (teamSize: number) => `${teamSize} vs ${teamSize}`;

const STATUS_COLOR: Record<MatchStatus, number> = {
  open: COLORS.success,
  closed: COLORS.warning,
  teams: COLORS.brand,
  in_progress: COLORS.neutral,
  awaiting_result: COLORS.neutral,
  finished: COLORS.neutral,
  cancelled: COLORS.error,
};

const STATUS_SHORT: Record<MatchStatus, string> = {
  open: '🟢 Inscripciones abiertas',
  closed: '🔒 Inscripciones cerradas',
  teams: '⚔️ Equipos sorteados',
  in_progress: '🎮 En juego',
  awaiting_result: '⏳ Pendiente de resultado',
  finished: '🏁 Finalizada',
  cancelled: '❌ Cancelada',
};

export const TEAM_NAME: Record<TeamSide, string> = { blue: 'Equipo Azul', red: 'Equipo Rojo' };
export const TEAM_ICON: Record<TeamSide, string> = { blue: '🔵', red: '🔴' };

const line = (p: Participant, index: number) => `${index + 1}. <@${p.discordId}>${p.riotId ? ` · ${escapeMarkdown(p.riotId)}` : ''}`;
const playerList = (list: Participant[]) => (list.length ? list.map(line).join('\n') : 'Nadie todavía.');
const teamOf = (match: MatchDetails, side: 'blue' | 'red') => match.participants.filter((p) => p.team === side).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

/** Cuánto duró y cuándo terminó una partida ya cerrada. */
function finishedDetail(match: MatchDetails): string {
  if (!match.finishedAt) return '';
  const minutes = durationMinutes(match.startedAt, match.finishedAt);
  return `\n${minutes ? `⏱️ ${minutesLabel(minutes)} · ` : ''}Terminó ${relativeTime(match.finishedAt)}`;
}

function statusLine(match: MatchDetails): string {
  const capacity = match.teamSize * 2;
  const missing = capacity - match.participants.length;
  switch (match.status) {
    case 'open':
      return missing > 0 ? `${STATUS_SHORT.open} · ${missing === 1 ? 'falta **1** jugador' : `faltan **${missing}** jugadores`}` : '🟢 **¡Partida completa!** Ya se pueden cerrar las inscripciones.';
    case 'closed':
      return `${STATUS_SHORT.closed} · falta sortear los equipos`;
    case 'teams':
      return `${STATUS_SHORT.teams} · cuando estéis de acuerdo, empezad la partida`;
    case 'in_progress': {
      const rejected = match.rejection
        ? `\n⚠️ ${match.rejection.rejectedBy ? `<@${match.rejection.rejectedBy}>` : 'Alguien'} no está de acuerdo con que ganara el ${TEAM_NAME[match.rejection.winner]}. Poneos de acuerdo y volved a indicarlo; si no, un administrador puede fijarlo con \`/admin resultado\`.`
        : '';
      return `${STATUS_SHORT.in_progress} · al terminar, un jugador indica quién ha ganado${rejected}`;
    }
    case 'awaiting_result': {
      const proposal = match.proposal;
      if (!proposal) return STATUS_SHORT.awaiting_result;
      const pending = teamsPending(match).map((side) => TEAM_NAME[side]);
      const confirmed = proposal.confirmedBy.length ? `\nConfirmado por: ${proposal.confirmedBy.map((id) => `<@${id}>`).join(', ')}` : '';
      return `⏳ <@${proposal.proposedBy}> indica que **ganó el ${TEAM_NAME[proposal.winner]}**.\nFalta que lo confirme un jugador del ${pending.join(' y otro del ')}.${confirmed}`;
    }
    case 'finished':
      return match.winner ? `${STATUS_SHORT.finished} · 🏆 **Ganó el ${TEAM_NAME[match.winner]}**${match.resultSource === 'admin' ? ' · resultado fijado por un administrador' : ''}${finishedDetail(match)}` : STATUS_SHORT.finished;
    default:
      return STATUS_SHORT[match.status];
  }
}

const button = (matchId: number, action: string, label: string, style: ButtonStyle, extra = '') => new ButtonBuilder().setCustomId(`${MATCH_SCOPE}:${action}:${matchId}${extra && ':' + extra}`).setLabel(label).setStyle(style);

function lobbyButtons(match: MatchDetails): ActionRowBuilder<ButtonBuilder>[] {
  const b = (action: string, label: string, style: ButtonStyle) => button(match.id, action, label, style);
  const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
  switch (match.status) {
    case 'open':
      return [
        row(b('apuntarse', 'Apuntarse', ButtonStyle.Success), b('salir', 'Salir', ButtonStyle.Secondary)),
        row(b('cerrar', 'Cerrar inscripciones', ButtonStyle.Primary), b('cancelar', 'Cancelar partida', ButtonStyle.Danger)),
      ];
    case 'closed':
      return [row(b('sortear', 'Sortear equipos', ButtonStyle.Primary), b('reabrir', 'Reabrir inscripciones', ButtonStyle.Secondary), b('cancelar', 'Cancelar partida', ButtonStyle.Danger))];
    case 'teams':
      return [row(b('empezar', 'Empezar partida', ButtonStyle.Success), b('sortear', 'Volver a sortear', ButtonStyle.Secondary), b('reabrir', 'Reabrir inscripciones', ButtonStyle.Secondary), b('cancelar', 'Cancelar partida', ButtonStyle.Danger))];
    case 'in_progress':
      return [
        row(button(match.id, 'gana', '🔵 Ganó el Azul', ButtonStyle.Primary, 'blue'), button(match.id, 'gana', '🔴 Ganó el Rojo', ButtonStyle.Danger, 'red')),
        row(b('cancelar', 'Cancelar partida', ButtonStyle.Secondary)),
      ];
    case 'awaiting_result':
      return [row(b('confirmar', 'Confirmar resultado', ButtonStyle.Success), b('rechazar', 'No es correcto', ButtonStyle.Danger))];
    default:
      return [];
  }
}

function footerNote(status: MatchStatus): string {
  if (status === 'open' || status === 'closed' || status === 'teams') return ' · Solo quien la creó o un administrador puede cerrar, sortear, empezar o cancelar';
  if (status === 'in_progress' || status === 'awaiting_result') return ' · El resultado vale cuando lo confirma un jugador de cada equipo';
  return '';
}

/**
 * Adorno de la partida: el minimapa de la Grieta en un 5 vs 5 y el del Abismo de los Lamentos en
 * los formatos pequeños, que es donde suelen jugarse. El bot no sabe en qué mapa se juega de
 * verdad: es solo una imagen.
 */
export const matchArt = (teamSize: number): string => mapIconUrl(teamSize >= 5 ? 'rift' : 'abyss');

/** El mensaje público de la partida. Se vuelve a dibujar entero en cada cambio. */
export function lobbyView(match: MatchDetails): View {
  const embed = new EmbedBuilder()
    .setColor(STATUS_COLOR[match.status])
    .setTitle(`PARTIDA ${matchTag(match.number)} · ${formatLabel(match.teamSize)}`)
    .setDescription(statusLine(match))
    .setThumbnail(matchArt(match.teamSize));

  const hasTeams = match.participants.some((p) => p.team !== null);
  if (hasTeams) {
    const won = (side: TeamSide) => (match.status === 'finished' && match.winner === side ? ' 🏆' : '');
    embed.addFields(...(['blue', 'red'] as const).map((side) => ({ name: `${TEAM_ICON[side]} ${TEAM_NAME[side]}${won(side)}`, value: playerList(teamOf(match, side)), inline: true })));
  } else {
    const total = match.status === 'open' ? `${match.participants.length}/${match.teamSize * 2}` : String(match.participants.length);
    embed.addFields({ name: `Jugadores (${total})`, value: playerList(match.participants) });
  }

  embed.setFooter({ text: `Creada por ${match.creatorName || 'alguien'}${footerNote(match.status)}` });
  return view(embed, ...lobbyButtons(match));
}

/** Texto de cada error del dominio, para quien ha pulsado. */
export function matchErrorView(result: Exclude<MatchResult, { ok: true }>): View {
  const tag = result.match ? matchTag(result.match.number) : '';
  switch (result.error) {
    case 'not_found':
      return view(errorEmbed('Partida no encontrada', 'Esa partida ya no existe.'));
    case 'not_open':
      return view(errorEmbed('Inscripciones cerradas', `La partida ${tag} ya no admite inscripciones.`));
    case 'full':
      return view(errorEmbed('Partida completa', `La partida ${tag} ya tiene todas las plazas ocupadas.`));
    case 'already_joined':
      return view(infoEmbed('Ya estás apuntado', `Ya estabas en la partida ${tag}.`));
    case 'in_other_match':
      return view(errorEmbed('Ya estás en otra partida', `Estás apuntado a la partida ${matchTag(result.other ?? 0)}, que aún no ha empezado. Sal de esa primero con \`/partida abandonar\`.`));
    case 'not_joined':
      return view(infoEmbed('No estabas apuntado', `No estás en la partida ${tag}.`));
    case 'forbidden':
      return view(errorEmbed('No puedes hacer eso', 'Solo quien creó la partida o un administrador del servidor puede cerrar, sortear, empezar o cancelar.'));
    case 'too_few':
      return view(errorEmbed('Faltan jugadores', 'Hacen falta al menos 2 jugadores para cerrar las inscripciones.'));
    case 'odd_count':
      return view(errorEmbed('Número impar de jugadores', `Hay ${result.count} apuntados y no se pueden hacer dos equipos iguales. Hace falta que entre o salga uno.`));
    case 'not_participant':
      return view(errorEmbed('No juegas esta partida', 'El resultado solo lo pueden indicar y confirmar los jugadores de la partida, o un administrador.'));
    case 'already_voted':
      return view(infoEmbed('Ya lo habías confirmado', 'Tu confirmación ya cuenta. Falta que lo confirme un jugador del otro equipo.'));
    case 'same_result':
      return view(infoEmbed('Sin cambios', `La partida ${tag} ya tiene ese resultado.`));
    case 'needs_confirmation':
    case 'wrong_state':
      return view(errorEmbed('Ya no se puede', `La partida ${tag} ha cambiado mientras tanto (${result.match ? STATUS_SHORT[result.match.status].toLowerCase() : 'no disponible'}). Mira su mensaje actualizado.`));
  }
}

export function closeConfirmView(match: MatchDetails, count: number): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.warning)
      .setTitle(`¿Cerrar la partida ${matchTag(match.number)} con ${count} jugadores?`)
      .setDescription(`Hay **${count}** de ${match.teamSize * 2}. Si cierras ahora se jugará un **${formatLabel(count / 2)}**.\nPuedes reabrir las inscripciones después si llega más gente.`),
    new ActionRowBuilder<ButtonBuilder>().addComponents(button(match.id, 'cerrar-ok', `Sí, cerrar como ${formatLabel(count / 2)}`, ButtonStyle.Primary), button(match.id, 'nada', 'Seguir esperando', ButtonStyle.Secondary)),
  );
}

export function cancelConfirmView(match: MatchDetails): View {
  return view(
    new EmbedBuilder()
      .setColor(COLORS.warning)
      .setTitle(`¿Cancelar la partida ${matchTag(match.number)}?`)
      .setDescription(`Se cancela para los ${match.participants.length} jugadores apuntados y no contará en las estadísticas. No se puede deshacer.`),
    new ActionRowBuilder<ButtonBuilder>().addComponents(button(match.id, 'cancelar-ok', 'Sí, cancelar la partida', ButtonStyle.Danger), button(match.id, 'nada', 'No, dejarla', ButtonStyle.Secondary)),
  );
}

export const doneView = (title: string, description: string): View => view(successEmbed(title, description));
export const unchangedView = (): View => view(infoEmbed('Sin cambios', 'La partida sigue como estaba.'));

/** Enlace al mensaje de la partida, si se conoce. */
const jumpLink = (match: MatchDetails) => (match.channelId && match.messageId ? ` · [ir al mensaje](https://discord.com/channels/${match.guildId}/${match.channelId}/${match.messageId})` : '');

export const LIST_LIMIT = 15;

export function matchListView(matches: MatchDetails[]): View {
  if (!matches.length) return view(infoEmbed('No hay partidas en marcha', 'Crea una con `/partida crear`.'));
  // Un embed admite 4096 caracteres y cada línea lleva un enlace largo: se enseñan las primeras.
  const lines = matches.slice(0, LIST_LIMIT).map((m) => {
    const players = m.status === 'open' ? `${m.participants.length}/${m.teamSize * 2} jugadores` : `${m.participants.length} jugadores`;
    return `**${matchTag(m.number)}** · ${formatLabel(m.teamSize)} · ${STATUS_SHORT[m.status]} · ${players}${jumpLink(m)}`;
  });
  const embed = new EmbedBuilder().setColor(COLORS.brand).setTitle('Partidas en marcha').setDescription(lines.join('\n'));
  if (matches.length > LIST_LIMIT) embed.setFooter({ text: `Se muestran ${LIST_LIMIT} de ${matches.length}. Para ver otra: /partida ver numero` });
  return view(embed);
}

/** Lo que queda en un mensaje antiguo cuando la partida se vuelve a mostrar más abajo con /partida ver. */
export const movedView = (match: MatchDetails): View => view(infoEmbed(`Partida ${matchTag(match.number)}`, `Esta partida continúa en un mensaje más reciente${jumpLink(match)}.`));

export const noMatchView = (title: string, description: string): View => view(errorEmbed(title, description));
