// /partida y los botones del mensaje de la partida.
//
// El mensaje público de la partida se redibuja entero en cada cambio:
//  - si el cambio viene de un botón de ese mensaje, con `interaction.update`;
//  - si viene de un comando o de una confirmación privada, con `ctx.lobby.refresh`.

import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type SlashCommandIntegerOption } from 'discord.js';
import { ACTIVE, type MatchDetails } from '../../domain/matches/match-repository.ts';
import { DEFAULT_TEAM_SIZE, TEAM_SIZES, type Actor, type MatchResult } from '../../domain/matches/match-service.ts';
import { describeError } from '../../logger.ts';
import { displayNameOf } from '../interaction-utils.ts';
import type { AppContext, ButtonHandler, Command } from '../types.ts';
import { cancelConfirmView, closeConfirmView, doneView, formatLabel, lobbyView, MATCH_SCOPE, matchErrorView, matchListView, matchTag, noMatchView, unchangedView } from '../views/match-views.ts';

type AnyInteraction = ChatInputCommandInteraction | ButtonInteraction;

const ephemeral = { flags: MessageFlags.Ephemeral } as const;

const actorOf = (interaction: AnyInteraction): Actor => ({ id: interaction.user.id, isAdmin: interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false });
const playerOf = (interaction: AnyInteraction) => ({ id: interaction.user.id, displayName: displayNameOf(interaction) });

const numberOption = (description: string) => (o: SlashCommandIntegerOption) => o.setName('numero').setDescription(description).setMinValue(1);

export const partida: Command = {
  data: new SlashCommandBuilder()
    .setName('partida')
    .setDescription('Organiza partidas entre los miembros del servidor')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) =>
      s
        .setName('crear')
        .setDescription('Crea una partida y abre las inscripciones')
        .addIntegerOption((o) =>
          o
            .setName('formato')
            .setDescription('Jugadores por equipo (por defecto, 5 vs 5)')
            .addChoices(...TEAM_SIZES.map((size) => ({ name: formatLabel(size), value: size }))),
        ),
    )
    .addSubcommand((s) => s.setName('apuntarse').setDescription('Apúntate a una partida abierta').addIntegerOption(numberOption('Número de la partida (si solo hay una abierta, no hace falta)')))
    .addSubcommand((s) => s.setName('abandonar').setDescription('Sal de una partida antes de que empiece').addIntegerOption(numberOption('Número de la partida (si solo estás en una, no hace falta)')))
    .addSubcommand((s) => s.setName('ver').setDescription('Muestra una partida: en marcha con sus botones, o una ya terminada').addIntegerOption(numberOption('Número de la partida (si solo hay una en marcha, no hace falta)')))
    .addSubcommand((s) => s.setName('lista').setDescription('Partidas en marcha en este servidor')),

  async execute(interaction, ctx) {
    const guildId = interaction.guildId;
    if (!guildId) {
      await interaction.reply({ ...noMatchView('Solo en servidores', 'Las partidas se organizan dentro de un servidor.'), ...ephemeral });
      return;
    }
    switch (interaction.options.getSubcommand()) {
      case 'crear':
        return create(interaction, ctx, guildId);
      case 'apuntarse':
        return joinByCommand(interaction, ctx, guildId);
      case 'abandonar':
        return leaveByCommand(interaction, ctx, guildId);
      case 'ver':
        return show(interaction, ctx, guildId);
      case 'lista':
        await interaction.reply({ ...matchListView(ctx.matches.listActive(guildId)), ...ephemeral });
    }
  },
};

async function create(interaction: ChatInputCommandInteraction, ctx: AppContext, guildId: string): Promise<void> {
  const match = ctx.matches.create({
    guildId,
    guildName: interaction.guild?.name ?? '',
    creator: playerOf(interaction),
    teamSize: interaction.options.getInteger('formato') ?? DEFAULT_TEAM_SIZE,
  });
  ctx.logger.info('Partida creada', { guild: guildId, number: match.number, format: match.teamSize, by: interaction.user.id });
  await postLobby(interaction, ctx, match);
}

/** Publica el mensaje de la partida y lo deja apuntado como «el» mensaje de esa partida. */
async function postLobby(interaction: ChatInputCommandInteraction, ctx: AppContext, match: MatchDetails): Promise<void> {
  await interaction.reply(lobbyView(match));
  const message = await interaction.fetchReply();
  ctx.matches.attachMessage(match.id, message.channelId, message.id);
}

/** Resuelve a qué partida se refiere un comando sin número: vale si solo hay una candidata. */
function pick(interaction: ChatInputCommandInteraction, ctx: AppContext, guildId: string, candidates: () => { id: number; number: number }[], none: string): MatchDetails | { problem: ReturnType<typeof noMatchView> } {
  const number = interaction.options.getInteger('numero');
  if (number !== null) {
    const match = ctx.matches.getByNumber(guildId, number);
    return match ?? { problem: noMatchView('Partida no encontrada', `No existe la partida ${matchTag(number)} en este servidor. Mira las que hay con \`/partida lista\`.`) };
  }
  const list = candidates();
  if (list.length === 1) return ctx.matches.get(list[0]!.id)!;
  if (!list.length) return { problem: noMatchView('No hay ninguna partida', none) };
  return { problem: noMatchView('Hay varias partidas', `Indica cuál con la opción \`numero\`: ${list.slice(0, 20).map((m) => matchTag(m.number)).join(', ')}${list.length > 20 ? '…' : ''}.`) };
}

async function joinByCommand(interaction: ChatInputCommandInteraction, ctx: AppContext, guildId: string): Promise<void> {
  const target = pick(interaction, ctx, guildId, () => ctx.matches.listOpen(guildId), 'No hay ninguna partida con inscripciones abiertas. Crea una con `/partida crear`.');
  if ('problem' in target) {
    await interaction.reply({ ...target.problem, ...ephemeral });
    return;
  }
  const result = ctx.matches.join(target.id, playerOf(interaction));
  await answerAndRefresh(interaction, ctx, result, (m) => doneView('Apuntado', `Estás dentro de la partida ${matchTag(m.number)}.`));
}

async function leaveByCommand(interaction: ChatInputCommandInteraction, ctx: AppContext, guildId: string): Promise<void> {
  const mine = () => ctx.matches.listActive(guildId).filter((m) => m.status !== 'in_progress' && m.status !== 'awaiting_result' && m.participants.some((p) => p.discordId === interaction.user.id));
  const target = pick(interaction, ctx, guildId, mine, 'No estás apuntado a ninguna partida que aún no haya empezado.');
  if ('problem' in target) {
    await interaction.reply({ ...target.problem, ...ephemeral });
    return;
  }
  const wasClosed = target.status !== 'open';
  const result = ctx.matches.leave(target.id, interaction.user.id);
  await answerAndRefresh(interaction, ctx, result, (m) => doneView('Has salido', `Ya no estás en la partida ${matchTag(m.number)}.${wasClosed ? ' Como las inscripciones estaban cerradas, se han vuelto a abrir para buscar a otro jugador.' : ''}`));
}

/** Responde en privado a quien usó el comando y redibuja el mensaje público de la partida. */
async function answerAndRefresh(interaction: ChatInputCommandInteraction, ctx: AppContext, result: MatchResult, success: (match: MatchDetails) => ReturnType<typeof doneView>): Promise<void> {
  await interaction.reply({ ...(result.ok ? success(result.match) : matchErrorView(result)), ...ephemeral });
  if (result.ok) await ctx.lobby.refresh(result.match);
}

async function show(interaction: ChatInputCommandInteraction, ctx: AppContext, guildId: string): Promise<void> {
  const target = pick(interaction, ctx, guildId, () => ctx.matches.listActive(guildId), 'No hay ninguna partida en marcha. Crea una con `/partida crear`.');
  if ('problem' in target) {
    await interaction.reply({ ...target.problem, ...ephemeral });
    return;
  }
  // Una partida terminada o cancelada solo se consulta: no se mueve su mensaje ni se publica de nuevo.
  if (!ACTIVE.includes(target.status)) {
    await interaction.reply({ ...lobbyView(target), ...ephemeral });
    return;
  }
  const previous = { channelId: target.channelId, messageId: target.messageId };
  await postLobby(interaction, ctx, target);
  // El mensaje anterior se queda sin botones, para que no haya dos copias que se contradigan.
  const current = ctx.matches.get(target.id);
  if (current && previous.channelId && previous.messageId && previous.messageId !== current.messageId) await ctx.lobby.retire(previous.channelId, previous.messageId, current);
}

export const partidaButtons: ButtonHandler = {
  scope: MATCH_SCOPE,

  async execute(interaction, action, ctx, args) {
    const matchId = Number(args[0]);
    const actor = actorOf(interaction);

    switch (action) {
      case 'apuntarse':
        return onLobby(interaction, ctx, ctx.matches.join(matchId, playerOf(interaction)));
      case 'salir':
        return onLobby(interaction, ctx, ctx.matches.leave(matchId, interaction.user.id));
      case 'reabrir':
        return onLobby(interaction, ctx, ctx.matches.reopen(matchId, actor));
      case 'sortear':
        return onLobby(interaction, ctx, ctx.matches.drawTeams(matchId, actor));
      case 'empezar':
        return onLobby(interaction, ctx, ctx.matches.start(matchId, actor));

      // Resultado: lo indica un jugador y lo confirma el otro equipo.
      case 'gana': {
        const winner = args[1];
        if (winner !== 'blue' && winner !== 'red') return onLobby(interaction, ctx, { ok: false, error: 'not_found', match: null });
        return onLobby(interaction, ctx, ctx.results.propose(matchId, actor, winner));
      }
      case 'confirmar': {
        const result = ctx.results.confirm(matchId, actor);
        if (result.ok && result.match.status === 'finished') ctx.logger.info('Resultado registrado', { guild: result.match.guildId, number: result.match.number, winner: result.match.winner, source: result.match.resultSource });
        return onLobby(interaction, ctx, result);
      }
      case 'rechazar':
        return onLobby(interaction, ctx, ctx.results.reject(matchId, actor));

      case 'cerrar': {
        const result = ctx.matches.close(matchId, actor);
        // Faltan jugadores: se pregunta en privado antes de cerrar con un formato menor.
        if (!result.ok && result.error === 'needs_confirmation' && result.match) {
          await interaction.reply({ ...closeConfirmView(result.match, result.count ?? result.match.participants.length), ...ephemeral });
          return;
        }
        return onLobby(interaction, ctx, result);
      }

      case 'cancelar': {
        const match = ctx.matches.get(matchId);
        if (!match) return onLobby(interaction, ctx, { ok: false, error: 'not_found', match: null });
        if (!ctx.matches.canManage(match, actor)) return onLobby(interaction, ctx, { ok: false, error: 'forbidden', match });
        await interaction.reply({ ...cancelConfirmView(match), ...ephemeral });
        return;
      }

      // Botones de las confirmaciones privadas: el mensaje público se actualiza aparte.
      case 'cerrar-ok':
        return onConfirmation(interaction, ctx, ctx.matches.close(matchId, actor, true), (m) => doneView('Inscripciones cerradas', `La partida ${matchTag(m.number)} se jugará como ${formatLabel(m.teamSize)}. Ya puedes sortear los equipos.`));
      case 'cancelar-ok': {
        const result = ctx.matches.cancel(matchId, actor);
        if (result.ok) ctx.logger.info('Partida cancelada', { guild: result.match.guildId, number: result.match.number, by: actor.id });
        return onConfirmation(interaction, ctx, result, (m) => doneView('Partida cancelada', `La partida ${matchTag(m.number)} queda cancelada.`));
      }
      default:
        await interaction.update(unchangedView());
    }
  },
};

/** Botón pulsado en el mensaje de la partida: se redibuja ese mensaje y, si algo falló, se explica en privado. */
async function onLobby(interaction: ButtonInteraction, ctx: AppContext, result: MatchResult): Promise<void> {
  if (!result.match) {
    await interaction.reply({ ...matchErrorView(result as Exclude<MatchResult, { ok: true }>), ...ephemeral });
    return;
  }
  try {
    await interaction.update(lobbyView(result.match));
  } catch (error) {
    // El cambio ya está guardado. Si Discord no aceptó la respuesta (interacción caducada, corte de
    // red), el mensaje de la partida se redibuja por la otra vía para que no enseñe un estado viejo.
    ctx.logger.warn('No se pudo responder al botón de la partida; se actualiza su mensaje aparte', { ...describeError(error), stack: undefined });
    await ctx.lobby.refresh(result.match);
    return;
  }
  if (!result.ok) await interaction.followUp({ ...matchErrorView(result), ...ephemeral });
  else if (result.match.messageId && interaction.message.id !== result.match.messageId) await ctx.lobby.refresh(result.match);
}

async function onConfirmation(interaction: ButtonInteraction, ctx: AppContext, result: MatchResult, success: (match: MatchDetails) => ReturnType<typeof doneView>): Promise<void> {
  await interaction.update(result.ok ? success(result.match) : matchErrorView(result));
  if (result.match) await ctx.lobby.refresh(result.match);
}
