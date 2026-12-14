// /admin: fijar o corregir un resultado, anular una partida y ver qué se ha cambiado a mano.
// Solo con el permiso «Gestionar servidor». Cada cambio pide confirmación y queda en el registro.

import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import type { MatchDetails } from '../../domain/matches/match-repository.ts';
import type { MatchError } from '../../domain/matches/match-service.ts';
import { checkAnnul, checkSetResult } from '../../domain/matches/result-service.ts';
import type { PendingAction } from '../pending-actions.ts';
import type { AppContext, ButtonHandler, Command } from '../types.ts';
import { ADMIN_SCOPE, adminConfirmView, adminDoneView, auditView, expiredView, keptView, notAdminView } from '../views/admin-views.ts';
import { matchErrorView, matchTag, noMatchView } from '../views/match-views.ts';

const ephemeral = { flags: MessageFlags.Ephemeral } as const;
const REASON_MAX = 200;

const isAdmin = (interaction: { memberPermissions: { has(permission: bigint): boolean } | null }) => interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;

export const admin: Command = {
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Administración de partidas (permiso «Gestionar servidor»)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('resultado')
        .setDescription('Administradores: fija o corrige el resultado de una partida')
        .addIntegerOption((o) => o.setName('numero').setDescription('Número de la partida').setMinValue(1).setRequired(true))
        .addStringOption((o) => o.setName('ganador').setDescription('Equipo que ganó').setRequired(true).addChoices({ name: 'Equipo Azul', value: 'blue' }, { name: 'Equipo Rojo', value: 'red' }))
        .addStringOption((o) => o.setName('motivo').setDescription('Por qué se cambia (queda en el registro)').setRequired(true).setMaxLength(REASON_MAX)),
    )
    .addSubcommand((s) =>
      s
        .setName('anular')
        .setDescription('Administradores: anula una partida; deja de contar en las estadísticas')
        .addIntegerOption((o) => o.setName('numero').setDescription('Número de la partida').setMinValue(1).setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Por qué se anula (queda en el registro)').setRequired(true).setMaxLength(REASON_MAX)),
    )
    .addSubcommand((s) =>
      s
        .setName('registro')
        .setDescription('Administradores: cambios hechos a mano en una partida')
        .addIntegerOption((o) => o.setName('numero').setDescription('Número de la partida').setMinValue(1).setRequired(true)),
    ),

  async execute(interaction, ctx) {
    // Discord ya esconde el comando a quien no tiene el permiso, pero un servidor puede cambiarlo: se comprueba siempre.
    if (!isAdmin(interaction)) {
      await interaction.reply({ ...notAdminView(), ...ephemeral });
      return;
    }
    const number = interaction.options.getInteger('numero') ?? 0;
    const match = ctx.matches.getByNumber(interaction.guildId ?? '', number);
    if (!match) {
      await interaction.reply({ ...noMatchView('Partida no encontrada', `No existe la partida ${matchTag(number)} en este servidor.`), ...ephemeral });
      return;
    }

    switch (interaction.options.getSubcommand()) {
      case 'registro':
        await interaction.reply({ ...auditView(match, ctx.results.auditTrail(match.id)), ...ephemeral });
        return;
      case 'resultado': {
        const winner = interaction.options.getString('ganador');
        if (winner !== 'blue' && winner !== 'red') return;
        return ask(interaction, ctx, match, { kind: 'set_result', winner, ...common(interaction, match) }, checkSetResult(match, winner));
      }
      case 'anular':
        return ask(interaction, ctx, match, { kind: 'annul', ...common(interaction, match) }, checkAnnul(match));
    }
  },
};

const common = (interaction: ChatInputCommandInteraction, match: MatchDetails) => ({
  actorId: interaction.user.id,
  matchId: match.id,
  reason: (interaction.options.getString('motivo') ?? '').trim().slice(0, REASON_MAX) || 'Sin motivo',
});

/** Si la acción se puede hacer, la guarda y pregunta; si no, explica por qué. Todavía no cambia nada. */
async function ask(interaction: ChatInputCommandInteraction, ctx: AppContext, match: MatchDetails, action: PendingAction, problem: MatchError | null): Promise<void> {
  if (problem) {
    await interaction.reply({ ...matchErrorView({ ok: false, error: problem, match }), ...ephemeral });
    return;
  }
  await interaction.reply({ ...adminConfirmView(match, action, ctx.pending.put(action)), ...ephemeral });
}

export const adminButtons: ButtonHandler = {
  scope: ADMIN_SCOPE,

  async execute(interaction, choice, ctx, args) {
    const action = ctx.pending.take(args[0] ?? '');
    if (!action || action.actorId !== interaction.user.id) {
      await interaction.update(expiredView());
      return;
    }
    if (choice !== 'ok') {
      await interaction.update(keptView());
      return;
    }
    // El permiso se vuelve a mirar al confirmar: pudo cambiar entre la pregunta y la respuesta.
    const actor = { id: interaction.user.id, isAdmin: isAdmin(interaction) };
    const result = action.kind === 'annul' ? ctx.results.annul(action.matchId, actor, action.reason) : ctx.results.setResult(action.matchId, actor, action.winner, action.reason);
    if (!result.ok) {
      await interaction.update(matchErrorView(result));
      return;
    }
    ctx.logger.info('Cambio de administración', { guild: result.match.guildId, number: result.match.number, action: action.kind, by: actor.id });
    await interaction.update(adminDoneView(result.match, action));
    await ctx.lobby.refresh(result.match);
  },
};
