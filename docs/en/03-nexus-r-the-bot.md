# 3. Nexus-R, the Discord bot

**English** · [Español](../03-nexus-r-el-bot.md)

Folder: [`bot-discord/`](../../bot-discord/). Its own documents: [README](../../bot-discord/README.md) (getting started), [ARQUITECTURA](../../bot-discord/docs/ARQUITECTURA.md) (architecture: design, database, Riot limits) and [DESPLIEGUE](../../bot-discord/docs/DESPLIEGUE.md) (deployment: keeping it running, backups, what to do if it fails).

## What it does

It organises internal League of Legends games inside a Discord server.

### A game, step by step

1. Someone types `/partida crear` ("create game") and picks a format (5 vs 5 by default; also 4, 3, 2 and 1).
2. The bot posts a message with buttons. People sign up or leave.
3. Whoever created it closes sign-ups, draws the teams at random and starts the game.
4. When it ends, one player presses which team won and **someone from the opposing team confirms it**. Until then it does not count.
5. The result goes into that server's ranking, history and statistics.

If something is recorded wrongly, whoever has the "Manage Server" permission (shown in Discord in Spanish as «Gestionar servidor») fixes it with `/admin`, and every correction is logged with its reason.

### Commands

| Command | What it does |
|---|---|
| `/partida crear` · `apuntarse` · `abandonar` · `ver` · `lista` (create · sign up · leave · view · list) | Create and manage games |
| `/perfil [usuario]` ("profile") | From Riot: account, level, rank and top-mastery champions. From the community: position, streaks, sides, formats, teammates and opponents |
| `/ranking [orden]` | Leaderboard by wins, percentage, games played or best streak |
| `/historial [usuario]` ("history") | Finished games, with their duration |
| `/versus usuario [otro]` | Two players head to head |
| `/estadisticas` ("statistics") | The server's figures and records |
| `/vincular` · `/desvincular` (link · unlink) | Link your Discord to your Riot account |
| `/admin resultado` · `anular` · `registro` (result · void · log) | Corrections, only for whoever manages the server |
| `/invitar` · `/ayuda` (invite · help) | Link to add the bot to another server, and the list of commands |

### Linking your Riot account

To prove the account is yours, the bot asks you to set a specific profile icon in the LoL client and then checks it with the Riot API. It does not ask for passwords or log into your account.

## Whose data is whose

- **From League of Legends**: rank, level and mastery. Shown as they are, only on each person's own profile.
- **From the community**: wins, losses, streaks and everything else. Only games organised with the bot in that server count.

The bot does not calculate any skill rating of its own and does not rank anyone by their Riot data.

Each server has its own games, ranking and history, with its own numbering. The only thing that carries across all of them is each person's linked Riot account.

## Images

Messages carry LoL art: rank emblem and colour, illustration of the main champion, minimaps, avatars. The bot **only links** the images (from Riot's official CDN and, for the emblems, from Community Dragon): it does not download or store any, and if one fails to load the message still goes out.

## How it is built

- **Node 24 or later running TypeScript directly**: there is no build step.
- **discord.js** for Discord, **SQLite** (the one that ships with Node) for the data, **zod** for validation.
- In layers: `riot/` talks to Riot, `domain/` holds the rules (players, games, statistics), `discord/` translates into commands, buttons and messages. Views are pure functions: data → message.
- **A single process serves all servers.** Updating the bot means restarting it; there is nothing to install server by server.

### What it does on its own

- A daily backup, and another before every schema change (`data/copias/`, the 14 most recent).
- It respects the Riot API limits and retries calmly.
- It prevents two bots from starting on the same database.
- It stays on permanently with `scripts/arranque-automatico.ps1`: a Windows scheduled task launches the watchdog at logon and checks every 5 minutes that it is still alive; the watchdog restarts the bot if it goes down and does not let the PC suspend.
- It records every command served and every error in its log.

### Publishing commands

```powershell
npm run comandos
```

Publishes the commands for all servers. If anything has changed, it also notifies each server so that Discord clients that are already open reload the list without restarting. You only need to repeat it when the definition of some command changes.

## Getting it running

Summary (the detail is in its [README](../../bot-discord/README.md)):

1. Create the application in the Discord developer portal and copy the token and the Application ID.
2. Get a Riot API key.
3. `npm ci`, copy `.env.example` as `.env` and fill it in.
4. `npm run comandos` and start it with the watchdog.

## Checking

```powershell
npm run check
```

Types and tests. The tests need neither Discord, Riot nor `.env`: they use an in-memory database and fakes of Riot and Discord.

## Limits you need to know

- **Riot key.** The development key expires every 24 hours; the personal one is fine for a private community. To offer the bot to the public, Riot requires a **production key**, which has to be applied for.
- **The bot lives where it runs.** If the PC is switched off, the bot is switched off.
- **A game's duration is approximate**: it runs from the start to the confirmed result, and only counts between 1 and 180 minutes.
