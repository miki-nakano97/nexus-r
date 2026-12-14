// Registro de comandos y botones. Para añadir uno: créalo en su archivo y apúntalo aquí.

import type { ButtonHandler, Command, Registry } from '../types.ts';
import { ayuda } from './ayuda.ts';
import { desvincular, desvincularButtons } from './desvincular.ts';
import { perfil } from './perfil.ts';
import { vincular, vincularButtons } from './vincular.ts';

export const COMMANDS: readonly Command[] = [vincular, desvincular, perfil, ayuda];
export const BUTTONS: readonly ButtonHandler[] = [vincularButtons, desvincularButtons];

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

export const commandList = (registry: Registry) => [...registry.commands.values()].map((c) => ({ name: c.data.name, description: c.data.description }));
