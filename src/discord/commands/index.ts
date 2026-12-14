// Registro de comandos y botones. Para añadir uno: créalo en su archivo y apúntalo aquí.

import { ApplicationIntegrationType, InteractionContextType } from 'discord.js';
import type { ButtonHandler, Command, Registry } from '../types.ts';
import { admin, adminButtons } from './admin.ts';
import { ayuda } from './ayuda.ts';
import { desvincular, desvincularButtons } from './desvincular.ts';
import { estadisticas } from './estadisticas.ts';
import { historial } from './historial.ts';
import { invitar } from './invitar.ts';
import { partida, partidaButtons } from './partida.ts';
import { perfil } from './perfil.ts';
import { ranking } from './ranking.ts';
import { versus } from './versus.ts';
import { vincular, vincularButtons } from './vincular.ts';

export const COMMANDS: readonly Command[] = [partida, perfil, ranking, historial, versus, estadisticas, vincular, desvincular, admin, invitar, ayuda];
export const BUTTONS: readonly ButtonHandler[] = [partidaButtons, vincularButtons, desvincularButtons, adminButtons];

export function buildRegistry(commands: readonly Command[] = COMMANDS, buttons: readonly ButtonHandler[] = BUTTONS): Registry {
  const registry: Registry = { commands: new Map(), buttons: new Map() };
  for (const command of commands) {
    if (registry.commands.has(command.data.name)) throw new Error(`Comando repetido: ${command.data.name}`);
    registry.commands.set(command.data.name, command);
  }
  for (const handler of buttons) {
    if (registry.buttons.has(handler.scope)) throw new Error(`Ámbito de botones repetido: ${handler.scope}`);
    registry.buttons.set(handler.scope, handler);
  }
  return registry;
}

/**
 * Lo que se envía a Discord al publicar. Todos los comandos son de servidor: el bot es
 * público y sus comandos son globales, pero nada de lo que hace tiene sentido en un mensaje
 * directo ni como aplicación personal (las partidas y el ranking son de un servidor).
 */
export function commandPayload(commands: readonly Command[] = COMMANDS) {
  return commands.map((command) => ({ ...command.data.toJSON(), contexts: [InteractionContextType.Guild], integration_types: [ApplicationIntegrationType.GuildInstall] }));
}

const SUBCOMMAND = 1;

/** Para /ayuda: un comando con subcomandos se lista como «partida crear», «partida ver»… */
export function commandList(registry: Registry): { name: string; description: string }[] {
  return [...registry.commands.values()].flatMap((command) => {
    const json = command.data.toJSON();
    const subcommands = (json.options ?? []).filter((option) => option.type === SUBCOMMAND);
    if (!subcommands.length) return [{ name: json.name, description: json.description }];
    return subcommands.map((sub) => ({ name: `${json.name} ${sub.name}`, description: sub.description }));
  });
}
