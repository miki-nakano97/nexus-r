# NEXUS-R

**English** · [Español](README.es.md)

Three programs that work together, built for personal use and designed so they can be shared:

| Folder | What it is | Where it runs | Built with |
|---|---|---|---|
| [`nexus-r/`](nexus-r/) | **NEXUS-R, the web app.** A personal archive of what you play, watch, write and keep up with: Gaming, LoL Roulette, Anime, Movies, Stories, Discipline, Routine, Chronicle and Report. It opens as a desktop program (`NEXUS-R.exe`). | On your PC (`http://127.0.0.1:5173`) and, optionally, on your phone | Next 16 on Vinext/Vite, React 19, Cloudflare Workers emulated locally, D1 and R2. The program window is C# with WebView2 |
| [`bot-discord/`](bot-discord/) | **Nexus-R, the Discord bot.** Organises League of Legends games in a server: sign-up with buttons, random teams, confirmed result, ranking, history and statistics. | On a PC or server that stays on | Node 24+, discord.js, SQLite, the official Riot API |
| [`bunker-diario/`](bunker-diario/) | **Bunker Diario.** Locks the PC at a set time every day until you have done your habits. | Windows | A single C# file (WinForms), no dependencies |

The web app is the centre: it reads the bot's status and the bunker's data and shows them next to everything else. None of the three needs the others to work.

The interface of all three is in Spanish. So are the code comments and the internal notes; this README and the documents in `docs/en/` are the English way in.

```mermaid
flowchart LR
  subgraph PC["Your PC"]
    N["NEXUS-R (web app)<br/>127.0.0.1:5173"]
    B["Bunker Diario<br/>local API 127.0.0.1:47913"]
    D["Nexus-R (bot)<br/>local API 127.0.0.1:47914"]
    O["Routine (the observer, inside NEXUS-R.exe)<br/>local API 127.0.0.1:47915"]
    IA["Ollama (local AI)"]
    N -- "reads the summary (read-only)" --> B
    N -- "reads the summary (read-only)" --> D
    N -- "reads and adjusts, with a key" --> O
    O -- "screenshots, never leaving the PC" --> IA
  end
  D <--> Discord["Discord"]
  D --> Riot["Official Riot API"]
  N --> Sources["Steam · Kitsu · Wikidata · Data Dragon"]
  M["Your phone"] -- "Tailscale + paired" --> N
```

## Where to start

If this is the first time you see this, read in this order. Each document is written to be understood without having read the code, and all of them exist in English (`docs/en/`) and in Spanish (`docs/`).

| No. | Document | What for |
|---|---|---|
| 1 | [Overview](docs/en/01-overview.md) | What each thing is, who it is for and what state it is in |
| 2 | [NEXUS-R, the web app](docs/en/02-nexus-r-the-web-app.md) | Its sections one by one, how it is built and how it is tested |
| 3 | [Nexus-R, the bot](docs/en/03-nexus-r-the-bot.md) | Commands, how a game works, data and Riot's limits |
| 4 | [Bunker Diario](docs/en/04-bunker-diario.md) | What it locks, task types, how to install it and where it keeps everything |
| 5 | [How they talk to each other](docs/en/05-how-they-talk-to-each-other.md) | Ports, routes and rules between the pieces |
| 6 | [Install from scratch](docs/en/06-install-from-scratch.md) | Step by step on a new PC |
| 7 | [Data, backups and secrets](docs/en/07-data-backups-and-secrets.md) | What is in this repository, what is not, and where the rest lives |
| 8 | [Going public](docs/en/08-going-public.md) | What is missing and what has to be decided first |
| 9 | [Maintaining this repository](docs/en/09-maintaining-this-repository.md) | How it is updated with new work |
| 10 | [Glossary](docs/en/10-glossary.md) | The odd words, explained |

## Status on 20 December 2026

| Piece | Status |
|---|---|
| NEXUS-R (web app) | In daily use locally, as an always-on desktop program. **Private by its author's decision** since 14 December 2026. Phone access is ready (Tailscale). The internet version (Cloudflare) is written and tested locally, **never deployed**. |
| Nexus-R (bot) | Finished and running. It is public: anyone can add it to their server. It uses a personal Riot key; for a public bot Riot requires a production key. |
| Bunker Diario | Version 2.3, in use. |

## The other repositories

The same author's games live in separate repositories, also private. Each has its `README.md` in English and its `README.es.md` in Spanish.

| Repository | What it is | Built with |
|---|---|---|
| [`dear-conchi`](https://github.com/miki-nakano97/dear-conchi) | **Dear Conchi: The Last Chance.** A 2D narrative game, with its Unity version in the `unity/` folder. | Godot 4 (and Unity) |
| [`dear-conchi-hordas`](https://github.com/miki-nakano97/dear-conchi-hordas) | **Dear Conchi: Hordas.** An incremental horde game. | Unity 6 |

## What is not here

This repository holds **code and documentation**, never data or keys:

- NEXUS-R's database and files (`.wrangler/state`) and its encryption key (`.dev.vars`);
- what Routine records (times, screenshots and summaries), which lives encrypted in the program's folder;
- the bot's Discord token and Riot key (`.env`) and its database (`data/`);
- Bunker Diario's data (`%LOCALAPPDATA%\BunkerDiario`) and its `.exe`, which is compiled on install.

The details, and how this is checked before every upload, are in [Data, backups and secrets](docs/en/07-data-backups-and-secrets.md).

## How the repository is put together

`nexus-r/` and `bot-discord/` carry **their whole change history**: they were brought in from their local repositories with `git subtree`. `bunker-diario/` had no history and comes in as a copy of the code. Day-to-day work still happens in the usual folders on the PC; this repository is brought up to date with [`sincronizar.ps1`](sincronizar.ps1).

## Notices

- Nexus-R and the LoL Roulette are not endorsed by Riot Games and do not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
- NEXUS-R uses public data from Steam, Kitsu, Wikidata/Wikipedia, Data Dragon and Meraki Analytics. It is not affiliated with any of them.
- No licence for now: the code belongs to its author and no permission to reuse it is granted. Choosing a licence is one of the decisions in [Going public](docs/en/08-going-public.md).
