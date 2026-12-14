// Mensajes de /admin: confirmaciones y registro de cambios.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';
import type { AuditRecord } from '../../audit/audit-log.ts';
import type { MatchDetails } from '../../domain/matches/match-repository.ts';
import type { TeamSide } from '../../domain/teams/strategy.ts';
import { PENDING_MINUTES, type PendingAction } from '../pending-actions.ts';
import { COLORS, errorEmbed, infoEmbed, successEmbed, view, type View } from '../ui.ts';
import { matchTag, TEAM_ICON, TEAM_NAME } from './match-views.ts';

export const ADMIN_SCOPE = 'admin';

const team = (side: TeamSide) => `${TEAM_ICON[side]} ${TEAM_NAME[side]}`;
const buttons = (token: string, yes: string) =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${ADMIN_SCOPE}:ok:${token}`).setLabel(yes).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`${ADMIN_SCOPE}:no:${token}`).setLabel('No, dejarlo como está').setStyle(ButtonStyle.Secondary),
  );

export const notAdminView = (): View => view(errorEmbed('Solo para administradores', 'Hace falta el permiso «Gestionar servidor» para usar `/admin`.'));
export const expiredView = (): View => view(infoEmbed('Confirmación caducada', `Han pasado más de ${PENDING_MINUTES} minutos o el bot se ha reiniciado. No se ha cambiado nada: repite el comando.`));
export const keptView = (): View => view(infoEmbed('Sin cambios', 'No se ha cambiado nada.'));

/** Pregunta antes de aplicar una acción de administración. */
export function adminConfirmView(match: MatchDetails, action: PendingAction, token: string): View {
  const tag = matchTag(match.number);
  const reason = `**Motivo:** ${escapeMarkdown(action.reason)}`;
  if (action.kind === 'annul') {
    const counted = match.status === 'finished' ? 'Dejará de contar en las estadísticas de sus jugadores.' : 'No llegará a contar en las estadísticas.';
    return view(
      new EmbedBuilder().setColor(COLORS.warning).setTitle(`¿Anular la partida ${tag}?`).setDescription(`${counted} No se puede deshacer.\n${reason}`),
      buttons(token, 'Sí, anular la partida'),
    );
  }
  const change =
    match.status === 'finished' && match.winner
      ? `Ahora consta que ganó el ${team(match.winner)}. Pasará a **${team(action.winner)}** y las estadísticas de sus jugadores cambiarán.`
      : `Quedará terminada con victoria del **${team(action.winner)}**, sin esperar a que lo confirmen los jugadores.`;
  return view(
    new EmbedBuilder()
      .setColor(COLORS.warning)
      .setTitle(match.status === 'finished' ? `¿Corregir el resultado de la partida ${tag}?` : `¿Fijar el resultado de la partida ${tag}?`)
      .setDescription(`${change}\n${reason}`),
    buttons(token, match.status === 'finished' ? 'Sí, corregir el resultado' : 'Sí, fijar el resultado'),
  );
}

export function adminDoneView(match: MatchDetails, action: PendingAction): View {
  const tag = matchTag(match.number);
  if (action.kind === 'annul') return view(successEmbed('Partida anulada', `La partida ${tag} queda anulada y no cuenta en las estadísticas. El cambio está en el registro.`));
  return view(successEmbed('Resultado guardado', `Partida ${tag}: ganó el ${team(action.winner)}. El cambio está en el registro.`));
}

const ACTIONS: Record<string, string> = {
  'match.cancel': 'canceló la partida',
  'match.annul': 'anuló la partida',
  'match.result.set': 'fijó el resultado',
  'match.result.correct': 'corrigió el resultado',
};

const winnerOf = (value: unknown): TeamSide | null => {
  const winner = value && typeof value === 'object' ? (value as { winner?: unknown }).winner : null;
  return winner === 'blue' || winner === 'red' ? winner : null;
};

function auditLine(entry: AuditRecord): string {
  const before = winnerOf(entry.before);
  const after = winnerOf(entry.after);
  const change = after ? ` · ${before ? `${TEAM_NAME[before]} → ` : ''}${TEAM_NAME[after]}` : '';
  const reason = entry.reason ? `\n> ${escapeMarkdown(entry.reason)}` : '';
  return `<t:${Math.floor(Date.parse(entry.createdAt) / 1000)}:f> · <@${entry.actorId}> ${ACTIONS[entry.action] ?? entry.action}${change}${reason}`;
}

/** Cambios hechos a mano en una partida, del más antiguo al más reciente. */
export function auditView(match: MatchDetails, entries: AuditRecord[]): View {
  const title = `Registro de la partida ${matchTag(match.number)}`;
  if (!entries.length) return view(infoEmbed(title, 'Nadie ha cambiado nada a mano en esta partida.'));
  // Un embed admite 4096 caracteres: si hubiera muchísimos cambios, se enseñan los últimos.
  const lines = entries.map(auditLine);
  while (lines.join('\n').length > 3900) lines.shift();
  const hidden = entries.length - lines.length;
  return view(new EmbedBuilder().setColor(COLORS.neutral).setTitle(title).setDescription(lines.join('\n')).setFooter({ text: hidden ? `Se muestran los últimos ${lines.length} de ${entries.length} cambios.` : `${entries.length} ${entries.length === 1 ? 'cambio' : 'cambios'}.` }));
}
