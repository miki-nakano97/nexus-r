// Estadísticas de la comunidad, ranking e historial. Solo partidas organizadas con el bot.

import { EmbedBuilder } from 'discord.js';
import { MIN_GAMES_FOR_WIN_RATE, type HistoryEntry, type Outcome, type Page, type PlayerStats, type RankingOrder, type RankingRow } from '../../domain/stats/stats-service.ts';
import { COLORS, infoEmbed, view, type View } from '../ui.ts';
import { formatLabel, matchTag, TEAM_ICON, TEAM_NAME } from './match-views.ts';

export const COMMUNITY_NOTE = 'Solo cuentan las partidas organizadas con este bot. No es una clasificación de League of Legends.';

export const percent = (rate: number) => `${Math.round(rate * 100)} %`;
const OUTCOME_ICON: Record<Outcome, string> = { win: '✅', loss: '❌' };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const shortDate = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:d>`;
const pageNote = (page: Page<unknown>) => (page.pages > 1 ? `Página ${page.page} de ${page.pages} · ` : '');

/** El bloque «Comunidad» de /perfil. */
export function communityStatsText(stats: PlayerStats | null): string {
  if (!stats || stats.played === 0) return 'Todavía no ha jugado ninguna partida organizada con el bot.';
  const lines = [
    `**Partidas:** ${stats.played} · **Victorias:** ${stats.wins} · **Derrotas:** ${stats.losses}`,
    `**Porcentaje de victorias:** ${percent(stats.winRate ?? 0)}`,
  ];
  if (stats.streak) {
    const current = stats.streak.kind === 'win' ? plural(stats.streak.length, 'victoria', 'victorias seguidas') : plural(stats.streak.length, 'derrota', 'derrotas seguidas');
    lines.push(`**Racha:** ${current} · **Mejor racha:** ${plural(stats.bestWinStreak, 'victoria', 'victorias')}`);
  }
  lines.push(`**Últimas:** ${stats.recent.map((o) => OUTCOME_ICON[o]).join(' ')}`);
  return lines.join('\n');
}

const ORDER_TITLE: Record<RankingOrder, string> = { wins: 'por victorias', winrate: 'por porcentaje de victorias', played: 'por partidas jugadas' };
const MEDALS = ['🥇', '🥈', '🥉'];

export function rankingView(page: Page<RankingRow>, order: RankingOrder): View {
  if (!page.total) {
    const why = order === 'winrate' ? `Nadie ha jugado todavía ${MIN_GAMES_FOR_WIN_RATE} partidas, el mínimo para entrar en el ranking por porcentaje.` : 'Todavía no hay ninguna partida terminada. Cread una con `/partida crear`.';
    return view(infoEmbed('Ranking vacío', why));
  }
  const lines = page.entries.map((row) => `${MEDALS[row.position - 1] ?? `**${row.position}.**`} <@${row.discordId}> · **${row.wins}** V · ${row.losses} D · ${percent(row.winRate)}`);
  const minimum = order === 'winrate' ? ` Mínimo ${MIN_GAMES_FOR_WIN_RATE} partidas.` : '';
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`Ranking de la comunidad · ${ORDER_TITLE[order]}`)
      .setDescription(lines.join('\n'))
      .setFooter({ text: `${pageNote(page)}${plural(page.total, 'jugador', 'jugadores')}.${minimum} ${COMMUNITY_NOTE}` }),
  );
}

function historyLine(entry: HistoryEntry): string {
  const base = `**${matchTag(entry.number)}** · ${formatLabel(entry.teamSize)}`;
  if (entry.outcome && entry.team) return `${OUTCOME_ICON[entry.outcome]} ${entry.outcome === 'win' ? 'Victoria' : 'Derrota'} · ${base} · ${TEAM_ICON[entry.team]} ${TEAM_NAME[entry.team]} · ${shortDate(entry.finishedAt)}`;
  return `${base} · 🏆 ${TEAM_ICON[entry.winner]} ${TEAM_NAME[entry.winner]} · ${shortDate(entry.finishedAt)}`;
}

/** Historial del servidor o, con `playerName`, el de ese jugador. */
export function historyView(page: Page<HistoryEntry>, playerName: string | null): View {
  const title = playerName ? `Historial de ${playerName}` : 'Historial de partidas';
  if (!page.total) return view(infoEmbed(title, playerName ? 'Todavía no ha terminado ninguna partida organizada con el bot.' : 'Todavía no hay ninguna partida terminada.'));
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(title)
      .setDescription(page.entries.map(historyLine).join('\n'))
      .setFooter({ text: `${pageNote(page)}${plural(page.total, 'partida', 'partidas')}. Para ver los equipos de una: /partida ver numero` }),
  );
}
