// Discord simulado para las pruebas: una interacción falsa que apunta todo lo que el bot
// «envía», y una aplicación montada con Riot, esperas y mensajes de partida de mentira.

import type { Interaction } from 'discord.js';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config/env.ts';
import type { LobbyMessenger } from '../src/discord/lobby-messenger.ts';
import type { MatchDetails } from '../src/domain/matches/match-repository.ts';
import { silentLogger } from '../src/logger.ts';
import { DataDragon } from '../src/riot/ddragon.ts';
import { fakeRiot, testDb, type FakeRiotAccount } from './helpers.ts';

export const MIKI: FakeRiotAccount = { puuid: 'puuid-miki', gameName: 'Miki', tagLine: 'EUW', platform: 'euw1', iconId: 5, ranks: [{ queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }] };

export type SentEmbed = { title?: string; description?: string; fields?: { name: string; value: string; inline?: boolean }[]; thumbnail?: { url: string }; footer?: { text: string } };
export type Sent = { method: string; embeds: SentEmbed[]; buttons: string[]; labels: string[]; ephemeral: boolean };

/** Generador determinista para los sorteos. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function setup(options: { withRiot?: boolean; accounts?: FakeRiotAccount[] } = {}) {
  const riot = fakeRiot(options.accounts ?? [{ ...MIKI }]);
  const config = loadConfig({ DISCORD_TOKEN: 't', DISCORD_CLIENT_ID: '123456789012345678', BOT_NAME: 'Bot de prueba' });
  // Las esperas del bot no duran nada en las pruebas; `waits.onSleep` permite simular lo que pasa mientras espera.
  const waits = { slept: [] as number[], onSleep: (_ms: number) => {} };
  const sleep = async (ms: number) => {
    waits.slept.push(ms);
    waits.onSleep(ms);
  };
  // Mensajes públicos de partida que el bot habría editado fuera de la interacción.
  const lobby = { refreshed: [] as MatchDetails[], retired: [] as { messageId: string; number: number }[] };
  const messenger: LobbyMessenger = {
    refresh: async (match) => void lobby.refreshed.push(match),
    retire: async (_channelId, messageId, match) => void lobby.retired.push({ messageId, number: match.number }),
  };
  const app = buildApp(config, silentLogger, {
    db: testDb(),
    riot: options.withRiot === false ? null : riot.gateway,
    ddragon: new DataDragon(async () => ['17.1.1']),
    sleep,
    rng: seeded(11),
    lobby: messenger,
  });
  return { ...app, riot, waits, lobby };
}

let messageCounter = 0;

export type FakeOptions = { userId?: string; admin?: boolean; messageId?: string; guildId?: string | null };

/** Interacción simulada: guarda todo lo que el bot «envía» para poder comprobarlo. */
export function fake(kind: 'command' | 'button', name: string, options: Record<string, unknown> = {}, who: string | FakeOptions = {}) {
  const extra: FakeOptions = typeof who === 'string' ? { userId: who } : who;
  const userId = extra.userId ?? '1';
  const sent: Sent[] = [];
  const record = (method: string) => async (payload: any = {}) => {
    if (method === 'deferReply' || method === 'deferUpdate') state.deferred = true;
    else if (method === 'reply' || method === 'update') state.replied = true;
    const components = (payload.components ?? []).flatMap((row: any) => row.toJSON().components);
    sent.push({
      method,
      embeds: (payload.embeds ?? []).map((e: any) => e.toJSON()),
      buttons: components.map((c: any) => c.custom_id),
      labels: components.map((c: any) => c.label),
      ephemeral: payload.flags === 64,
    });
  };
  const replyMessage = { id: `msg-${++messageCounter}`, channelId: 'canal-1' };
  const state = {
    deferred: false,
    replied: false,
    type: kind === 'command' ? 2 : 3,
    commandName: name,
    customId: name,
    guildId: extra.guildId === undefined ? 'g1' : extra.guildId,
    guild: { name: 'Servidor de prueba' },
    channelId: 'canal-1',
    member: null,
    memberPermissions: { has: () => extra.admin ?? false },
    message: { id: extra.messageId ?? 'mensaje-pulsado' },
    user: { id: userId, displayName: 'Jugador ' + userId, displayAvatarURL: () => 'https://cdn.discordapp.com/avatar.png' },
    isChatInputCommand: () => kind === 'command',
    isButton: () => kind === 'button',
    isRepliable: () => true,
    options: {
      getString: (key: string) => (options[key] as string | undefined) ?? null,
      getInteger: (key: string) => (options[key] as number | undefined) ?? null,
      getUser: (key: string) => (options[key] as object | undefined) ?? null,
      getSubcommand: () => String(options._sub ?? ''),
    },
    deferReply: record('deferReply'),
    deferUpdate: record('deferUpdate'),
    reply: record('reply'),
    editReply: record('editReply'),
    followUp: record('followUp'),
    update: record('update'),
    fetchReply: async () => replyMessage,
  };
  return { interaction: state as unknown as Interaction, sent, last: () => sent.at(-1)!, replyMessage };
}
