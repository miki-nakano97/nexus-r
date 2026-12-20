# 6. Install from scratch

**English** · [Español](../06-instalar-desde-cero.md)

For a Windows 10 or 11 PC that has nothing on it. Each piece is installed separately and you can keep only the one you want.

## Before you start

| What | What for | Where from |
|---|---|---|
| Git | Downloading this repository | <https://git-scm.com> |
| Node.js 24 or later | The web app (22.13 is enough for it) and the bot (it needs 24) | <https://nodejs.org> |
| .NET Framework 4 | Compiling Bunker Diario | Already comes with Windows |

Download the repository:

```powershell
git clone https://github.com/miki-nakano97/nexus-r.git
```

> **Important:** do not work inside a folder synced with OneDrive, Dropbox or similar. The web app and the bot write to their database continuously and syncing can corrupt it or leave files "cloud-only".

## A. NEXUS-R, the web app

From the `nexus-r` folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\instalar-nexus.ps1
```

The installer checks Node, installs the dependencies, creates the **NEXUS-R** shortcut on the desktop and does the first start. From then on it opens with that shortcut.

The first time:

1. `http://127.0.0.1:5173` opens with the welcome screen. Enter your name.
2. The 10-step guide appears; it takes you to each section and tells you where to put your data. It can be reopened with "?".
3. For Steam: **«Conexiones»** ("Connections") → paste your Steam web API key. It is stored encrypted on your PC.

Your data ends up in `nexus-r\.wrangler\state` and the encryption key in `nexus-r\.dev.vars`. Those two things are the ones to look after; see [Data, backups and secrets](07-data-backups-and-secrets.md).

## B. Nexus-R, the bot

Only if you want your own bot. To **use** the Nexus-R that already exists you do not need to install anything: you invite it to a server from the *Ruleta LoL → Nexus-R* tab of the web app ("LoL Roulette → Nexus-R") or with `/invitar`.

From the `bot-discord` folder:

```powershell
npm ci
```

```powershell
Copy-Item .env.example .env
```

Fill in `.env` (each line of the file explains where its value comes from):

| Variable | What it is |
|---|---|
| `DISCORD_TOKEN` | Your Discord application's token (the *Bot* tab of the developer portal) |
| `DISCORD_CLIENT_ID` | The Application ID |
| `DISCORD_GUILD_ID` | Optional: your test server |
| `RIOT_API_KEY` | Your Riot API key. Left empty, the bot starts but `/vincular` ("link") is disabled |

Publish the commands and start it:

```powershell
npm run comandos
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
```

How to create the Discord application and request the Riot key, step by step: [the bot's README](../../bot-discord/README.md). To keep it on permanently: [DESPLIEGUE](../../bot-discord/docs/DESPLIEGUE.md).

## C. Bunker Diario

From the `bunker-diario` folder, double-click `instalar.bat`. It compiles the program, adds it to Windows startup and leaves it in the system tray. The first time it opens its Guide and asks you to create your emergency code.

> Start with few tasks and a comfortable time. Configuration changes take effect the next day, so you will not be able to loosen it on the spot.

## Checking that all three can see each other

With all three running on the same PC, open NEXUS-R:

- **Disciplina** ("Discipline") shows your bunker day.
- **Ruleta LoL → Nexus-R** shows the bot as «En línea» ("Online") with its figures.

If one does not appear, the web app keeps working: only that part is missing.

## Common problems

| Symptom | Probable cause | What to do |
|---|---|---|
| NEXUS-R does not open | Damaged dependencies or build | The shortcut repairs it on its own. If not, `scripts\abrir-nexus.ps1 -Repair` |
| "Another vinext dev server is already running" | Lock left by a previous start | The launcher clears it on its own |
| The bot starts but `/vincular` does not work | The Riot key is missing or has expired | Renew `RIOT_API_KEY` in `.env` and restart |
| New bot commands do not appear | The open Discord client keeps the old list | `npm run comandos:avisar`, or restart Discord (Ctrl+R) |
| Bunker Diario does not start | "Smart App Control" is on | `instalar.bat` detects it and explains how to turn it off |
