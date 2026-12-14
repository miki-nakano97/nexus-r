// Estadísticas de la comunidad: perfil, ranking, historial, cara a cara y cifras del servidor.
// Solo partidas organizadas con el bot.

import { EmbedBuilder } from 'discord.js';
import type { Partner, Tally } from '../../domain/stats/insights.ts';
import { MIN_GAMES_FOR_WIN_RATE, type GuildStats, type HistoryEntry, type Outcome, type Page, type PlayerProfile, type RankingOrder, type RankingRow, type VersusResult } from '../../domain/stats/stats-service.ts';
import type { TeamSide } from '../../domain/teams/strategy.ts';
import { COLORS, infoEmbed, minutesLabel, view, type View } from '../ui.ts';
import { formatLabel, matchTag, TEAM_ICON, TEAM_NAME } from './match-views.ts';

export const COMMUNITY_NOTE = 'Solo cuentan las partidas organizadas con este bot. No es una clasificación de League of Legends.';
export const DURATION_NOTE = 'La duración va del inicio de la partida al resultado confirmado.';

export const percent = (rate: number) => `${Math.round(rate * 100)} %`;
const OUTCOME_ICON: Record<Outcome, string> = { win: '✅', loss: '❌' };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const shortDate = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:d>`;
const longDate = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:D>`;
const pageNote = (page: Page<unknown>) => (page.pages > 1 ? `Página ${page.page} de ${page.pages} · ` : '');
const mention = (id: string) => `<@${id}>`;
const ordinal = (n: number) => `${n}.º`;
/** «4 V / 2 D (67 %)». */
const record = (tally: Tally) => `${tally.wins} V / ${tally.played - tally.wins} D${tally.played ? ` (${percent(tally.wins / tally.played)})` : ''}`;
/** Racha en curso: 🔥 si gana dos o más seguidas, 🧊 si las pierde. */
export const streakBadge = (streak: number) => (streak >= 2 ? ` · 🔥 ${streak}` : streak <= -2 ? ` · 🧊 ${-streak}` : '');

/** Barra de diez casillas repartida entre los dos lados. */
export function sideBar(blue: number, red: number): string {
  const total = blue + red;
  if (!total) return '';
  const blues = Math.round((blue / total) * 10);
  return '🟦'.repeat(blues) + '🟥'.repeat(10 - blues);
}

// ───────────────────────── Perfil ─────────────────────────

/** El bloque «Comunidad» de /perfil. */
export function communityStatsText(profile: PlayerProfile | null): string {
  const stats = profile?.stats;
  if (!profile || !stats || stats.played === 0) return 'Todavía no ha jugado ninguna partida organizada con el bot.';
  const lines: string[] = [];
  if (profile.standing) lines.push(`**Puesto:** ${ordinal(profile.standing.position)} de ${profile.standing.of} (por victorias)`);
  lines.push(`**Partidas:** ${stats.played} · **Victorias:** ${stats.wins} · **Derrotas:** ${stats.losses}`, `**Porcentaje de victorias:** ${percent(stats.winRate ?? 0)}`);
  if (stats.streak) {
    const current = stats.streak.kind === 'win' ? plural(stats.streak.length, 'victoria', 'victorias seguidas') : plural(stats.streak.length, 'derrota', 'derrotas seguidas');
    const worst = stats.worstLossStreak >= 2 ? ` · **Peor racha:** ${stats.worstLossStreak} derrotas` : '';
    lines.push(`**Racha:** ${current} · **Mejor racha:** ${plural(stats.bestWinStreak, 'victoria', 'victorias')}${worst}`);
  }
  lines.push(`**Últimas:** ${stats.recent.map((o) => OUTCOME_ICON[o]).join(' ')}`);
  if (stats.last30.played && stats.last30.played < stats.played) lines.push(`**Últimos 30 días:** ${plural(stats.last30.played, 'partida', 'partidas')} · ${record(stats.last30)}`);
  const since = stats.firstAt ? `**Juega desde:** ${longDate(stats.firstAt)}` : '';
  const average = stats.averageMinutes ? `**Duración media:** ${minutesLabel(stats.averageMinutes)}` : '';
  if (since || average) lines.push([since, average].filter(Boolean).join(' · '));
  return lines.join('\n');
}

/** Con qué lado y en qué formato juega. Vacío si no ha jugado. */
export function sidesText(profile: PlayerProfile | null): string {
  const stats = profile?.stats;
  if (!stats?.played) return '';
  const sides = (['blue', 'red'] as const).filter((side) => stats.sides[side].played).map((side) => `${TEAM_ICON[side]} **${side === 'blue' ? 'Azul' : 'Rojo'}:** ${record(stats.sides[side])}`);
  const formats = stats.formats.map((f) => `**${formatLabel(f.teamSize)}:** ${record(f)}`);
  return [...sides, ...formats].join('\n');
}

/** Compañeros y rivales. Vacío si todavía no hay con quién comparar. */
export function relationsText(profile: PlayerProfile | null): string {
  const r = profile?.relations;
  if (!r) return '';
  const line = (label: string, p: Partner | null, text: (p: Partner) => string) => (p ? [`**${label}:** ${mention(p.discordId)} · ${text(p)}`] : []);
  return [
    ...line('Mejor dúo', r.bestDuo, (p) => `${record(p)} juntos`),
    ...line('Con quien más juega', r.frequentDuo, (p) => `${plural(p.played, 'partida', 'partidas')} · ${record(p)}`),
    ...line('Bestia negra', r.nemesis, (p) => `${record(p)} contra él`),
    ...line('Víctima favorita', r.victim, (p) => `${record(p)} contra él`),
  ].join('\n');
}

// ───────────────────────── Ranking ─────────────────────────

const ORDER_TITLE: Record<RankingOrder, string> = { wins: 'por victorias', winrate: 'por porcentaje de victorias', played: 'por partidas jugadas', streak: 'por mejor racha de victorias' };
const MEDALS = ['🥇', '🥈', '🥉'];

function rankingLine(row: RankingRow, order: RankingOrder): string {
  const who = `${MEDALS[row.position - 1] ?? `**${row.position}.**`} ${mention(row.discordId)}`;
  if (order === 'streak') return `${who} · mejor racha **${row.bestWinStreak}** · ${row.wins} V · ${row.losses} D${streakBadge(row.streak)}`;
  if (order === 'played') return `${who} · **${row.played}** ${row.played === 1 ? 'partida' : 'partidas'} · ${row.wins} V · ${row.losses} D · ${percent(row.winRate)}${streakBadge(row.streak)}`;
  if (order === 'winrate') return `${who} · **${percent(row.winRate)}** · ${row.wins} V · ${row.losses} D${streakBadge(row.streak)}`;
  return `${who} · **${row.wins}** V · ${row.losses} D · ${percent(row.winRate)}${streakBadge(row.streak)}`;
}

/**
 * `own` es la fila de quien lo pide: si no sale en la página, se le dice en qué puesto va.
 * `leaderAvatar` es el avatar de quien va primero: se enseña en la primera página.
 */
export function rankingView(page: Page<RankingRow>, order: RankingOrder, own: RankingRow | null = null, leaderAvatar: string | null = null): View {
  if (!page.total) {
    const why = order === 'winrate' ? `Nadie ha jugado todavía ${MIN_GAMES_FOR_WIN_RATE} partidas, el mínimo para entrar en el ranking por porcentaje.` : 'Todavía no hay ninguna partida terminada. Cread una con `/partida crear`.';
    return view(infoEmbed('Ranking vacío', why));
  }
  const lines = page.entries.map((row) => rankingLine(row, order));
  if (own && !page.entries.some((row) => row.discordId === own.discordId)) lines.push('', `**Tu puesto:** ${ordinal(own.position)} de ${page.total} · ${own.wins} V · ${own.losses} D · ${percent(own.winRate)}`);
  const minimum = order === 'winrate' ? ` Mínimo ${MIN_GAMES_FOR_WIN_RATE} partidas.` : '';
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`Ranking de la comunidad · ${ORDER_TITLE[order]}`)
      .setThumbnail(page.page === 1 ? leaderAvatar : null)
      .setDescription(lines.join('\n'))
      .setFooter({ text: `${pageNote(page)}${plural(page.total, 'jugador', 'jugadores')}. 🔥 racha de victorias · 🧊 de derrotas.${minimum} ${COMMUNITY_NOTE}` }),
  );
}

// ───────────────────────── Historial ─────────────────────────

function historyLine(entry: HistoryEntry): string {
  const base = `**${matchTag(entry.number)}** · ${formatLabel(entry.teamSize)}`;
  const tail = `${entry.minutes ? ` · ${minutesLabel(entry.minutes)}` : ''} · ${shortDate(entry.finishedAt)}`;
  if (entry.outcome && entry.team) return `${OUTCOME_ICON[entry.outcome]} ${entry.outcome === 'win' ? 'Victoria' : 'Derrota'} · ${base} · ${TEAM_ICON[entry.team]} ${TEAM_NAME[entry.team]}${tail}`;
  return `${base} · 🏆 ${TEAM_ICON[entry.winner]} ${TEAM_NAME[entry.winner]}${tail}`;
}

/** Historial del servidor o, con `playerName`, el de ese jugador. `imageUrl`: el icono del servidor o el avatar del jugador. */
export function historyView(page: Page<HistoryEntry>, playerName: string | null, imageUrl: string | null = null): View {
  const title = playerName ? `Historial de ${playerName}` : 'Historial de partidas';
  if (!page.total) return view(infoEmbed(title, playerName ? 'Todavía no ha terminado ninguna partida organizada con el bot.' : 'Todavía no hay ninguna partida terminada.'));
  return view(
    new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(title)
      .setThumbnail(imageUrl)
      .setDescription(page.entries.map(historyLine).join('\n'))
      .setFooter({ text: `${pageNote(page)}${plural(page.total, 'partida', 'partidas')}. Para ver los equipos de una: /partida ver numero` }),
  );
}

// ───────────────────────── Cara a cara ─────────────────────────

export type VersusPlayer = { id: string; name: string; avatar?: string | null };

export function versusView(a: VersusPlayer, b: VersusPlayer, result: VersusResult): View {
  const title = `Cara a cara · ${a.name} y ${b.name}`;
  if (!result.together.played && !result.against.played) return view(infoEmbed(title, 'Todavía no han coincidido en ninguna partida terminada de este servidor.'));

  const { against, together } = result;
  const leader = against.aWins === against.bWins ? 'Van empatados.' : `Manda ${mention(against.aWins > against.bWins ? a.id : b.id)}.`;
  const faced = against.played ? [`${mention(a.id)} **${against.aWins}** – **${against.bWins}** ${mention(b.id)}`, sideBar(against.aWins, against.bWins), `${plural(against.played, 'partida', 'partidas')} en equipos contrarios. ${leader}`].join('\n') : 'Nunca se han enfrentado.';
  const same = together.played ? `${plural(together.played, 'partida', 'partidas')} en el mismo equipo · ${record(together)}` : 'Nunca han jugado en el mismo equipo.';
  const recent = result.recent.map((game) => {
    const what = game.together ? `juntos · ${game.aWon ? '✅ victoria' : '❌ derrota'}` : `enfrentados · ganó ${mention(game.aWon ? a.id : b.id)}`;
    return `**${matchTag(game.number)}** · ${formatLabel(game.teamSize)} · ${what} · ${shortDate(game.finishedAt)}`;
  });

  // Una cara a cada lado: el primero junto al título y el segundo en la esquina.
  const embed = new EmbedBuilder()
    .setColor(COLORS.brand)
    .setTitle(title)
    .setThumbnail(b.avatar ?? null)
    .addFields({ name: '⚔️ Enfrentados', value: faced }, { name: '🤝 Juntos', value: same }, { name: 'Últimas coincidencias', value: recent.join('\n') })
    .setFooter({ text: COMMUNITY_NOTE });
  if (a.avatar) embed.setAuthor({ name: a.name, iconURL: a.avatar });
  return view(embed);
}

// ───────────────────────── El servidor ─────────────────────────

const SIDE_SHORT: Record<TeamSide, string> = { blue: 'Azul', red: 'Rojo' };

export function guildStatsView(guildName: string, stats: GuildStats, iconUrl: string | null = null): View {
  const title = `Estadísticas de ${guildName || 'este servidor'}`;
  const { counts } = stats;
  if (!stats.finished) {
    const pending = counts.active ? ` Hay ${plural(counts.active, 'partida en marcha', 'partidas en marcha')}.` : '';
    return view(infoEmbed(title, `Todavía no hay ninguna partida terminada.${pending} Cread una con \`/partida crear\`.`));
  }

  const summary = [
    `**Partidas terminadas:** ${stats.finished} · **En marcha:** ${counts.active} · **Canceladas:** ${counts.cancelled}`,
    `**Jugadores:** ${stats.players} · **Últimos 7 días:** ${plural(stats.last7, 'partida', 'partidas')} · **Últimos 30:** ${stats.last30}`,
  ];
  const sides = [(['blue', 'red'] as const).map((side) => `${TEAM_ICON[side]} **${SIDE_SHORT[side]}:** ${stats.sideWins[side]} (${percent(stats.sideWins[side] / stats.finished)})`).join(' · '), sideBar(stats.sideWins.blue, stats.sideWins.red)];
  const formats = stats.formats.map((f) => `**${formatLabel(f.teamSize)}:** ${f.played}`).join(' · ');

  const r = stats.records;
  const records = [
    r.mostPlayed ? `🎮 **Más partidas:** ${mention(r.mostPlayed.discordId)} · ${r.mostPlayed.played}` : '',
    r.mostWins ? `🏆 **Más victorias:** ${mention(r.mostWins.discordId)} · ${r.mostWins.wins}` : '',
    r.bestRate ? `🎯 **Mejor porcentaje:** ${mention(r.bestRate.discordId)} · ${percent(r.bestRate.winRate)} en ${r.bestRate.played} (mínimo ${MIN_GAMES_FOR_WIN_RATE})` : '',
    r.bestStreak ? `🔥 **Mejor racha:** ${mention(r.bestStreak.discordId)} · ${r.bestStreak.bestWinStreak} victorias seguidas` : '',
    r.hottest ? `⚡ **En racha ahora:** ${mention(r.hottest.discordId)} · ${r.hottest.streak} seguidas` : '',
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor(COLORS.brand)
    .setTitle(title)
    .setThumbnail(iconUrl)
    .setDescription(summary.join('\n'))
    .addFields({ name: 'Victorias por lado', value: sides.join('\n') }, { name: 'Formatos', value: formats, inline: true });

  if (stats.averageMinutes) {
    const extremes = stats.longest && stats.shortest ? `\nMás larga: ${matchTag(stats.longest.number)} (${minutesLabel(stats.longest.minutes)})\nMás corta: ${matchTag(stats.shortest.number)} (${minutesLabel(stats.shortest.minutes)})` : '';
    embed.addFields({ name: 'Duración', value: `Media: **${minutesLabel(stats.averageMinutes)}**${extremes}`, inline: true });
  }
  if (records.length) embed.addFields({ name: 'Récords', value: records.join('\n') });

  const story = [stats.firstAt ? `**Primera partida:** ${longDate(stats.firstAt)}` : '', stats.lastAt && stats.finished > 1 ? `**Última:** ${longDate(stats.lastAt)}` : '', stats.busiestDay ? `**Día con más partidas:** ${longDate(`${stats.busiestDay.day}T12:00:00Z`)} (${stats.busiestDay.played})` : ''].filter(Boolean);
  if (story.length) embed.addFields({ name: 'Historia', value: story.join('\n') });

  return view(embed.setFooter({ text: `${stats.averageMinutes ? `${DURATION_NOTE} ` : ''}${COMMUNITY_NOTE}` }));
}
