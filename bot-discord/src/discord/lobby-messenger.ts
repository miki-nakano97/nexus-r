// Actualiza el mensaje público de una partida cuando el cambio no viene de pulsar un botón
// de ese mismo mensaje (un comando slash, o una confirmación en un mensaje privado).
// Si el mensaje ya no existe o el bot no ve el canal, solo se apunta: la partida sigue en
// la base de datos y `/partida ver` la vuelve a mostrar.

import type { Client } from 'discord.js';
import type { MatchDetails } from '../domain/matches/match-repository.ts';
import { describeError, type Logger } from '../logger.ts';
import type { View } from './ui.ts';
import { lobbyView, movedView } from './views/match-views.ts';

export type LobbyMessenger = {
  /** Redibuja el mensaje de la partida con su estado actual. */
  refresh(match: MatchDetails): Promise<void>;
  /** Deja sin botones un mensaje antiguo de la partida y apunta al nuevo. */
  retire(channelId: string, messageId: string, match: MatchDetails): Promise<void>;
};

export const noLobbyMessenger: LobbyMessenger = { refresh: async () => {}, retire: async () => {} };

export function discordLobbyMessenger(client: Client, logger: Logger): LobbyMessenger {
  const edit = async (channelId: string, messageId: string, content: View, what: string) => {
    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased()) return;
      await channel.messages.edit(messageId, content);
    } catch (error) {
      logger.warn(`No se pudo ${what} el mensaje de la partida`, { channelId, messageId, ...describeError(error), stack: undefined });
    }
  };
  return {
    async refresh(match) {
      if (match.channelId && match.messageId) await edit(match.channelId, match.messageId, lobbyView(match), 'actualizar');
    },
    async retire(channelId, messageId, match) {
      await edit(channelId, messageId, movedView(match), 'retirar');
    },
  };
}
