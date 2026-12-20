# 2. NEXUS-R, the web app

**English** · [Español](../02-nexus-r-la-web.md)

Folder: [`nexus-r/`](../../nexus-r/). The most complete internal documentation is [`nexus-r/CLAUDE.md`](../../nexus-r/CLAUDE.md): the map of the code, the decisions and the lessons learned, date by date (in Spanish). This document is the version to read in one sitting.

## What you see when you open it

A sidebar with the sections and, in each one, your data. The interface is black and red and is in Spanish.

| Section | Address | What is in it |
|---|---|---|
| Archive («Archivo») | `/` | The home page: figures that count upwards, «Ahora mismo» ("Right now": the latest from each world), showcase of 100 % games, recent activity, «Tal día como hoy» ("On this day") |
| Gaming | `/?s=game` | Steam library and manual entries, favourites and your own collections, hours per week, a yearly play calendar, achievements, the «¿A qué juego hoy?» ("Which game today?") roulette, cinema mode |
| LoL Roulette («Ruleta LoL») | `/?s=lol` | Draw of champion (with random skins), coherent build with its gold cost, and teams (5 vs 5, 4 vs 4, 3 vs 3, Rift or ARAM), with saved player groups and a duel-style presentation, and the **Nexus-R** tab for the bot |
| Anime | `/anime` | Series with seasons and episodes, Kitsu catalogue |
| Movies («Películas») | `/?s=movie` | Watched, to-watch and favourites, Wikidata catalogue |
| Stories («Historias») | `/stories` | PDFs with a reader; **The Forge** («La Forja», chapter workshop with autosave, relationships and timeline); the **Album** («Álbum», the entries of the story's world in nine sections, from main characters to settings) and **Moments** («Momentos», scene videos, each placed in its chapter) |
| Discipline («Disciplina») | `/?s=discipline` | Bunker Diario data: today, streaks, 26-week map, weight, measurements, photos |
| Routine («Rutina») | `/?s=routine` | What the observer records: the day in lanes, programs and websites, screenshots with the text read from them, the AI's summary and «Tu semana tipo» ("Your typical week"). Only visible on the PC |
| Chronicle («Crónica») | `/?s=chronicle` | Every Steam achievement with its real date and rarity: calendar, records, platinums, hunting guide |
| Report («Informe») | `/?s=report` | Summary of the year, NEXUS Level («Nivel NEXUS»), badges («insignias») |

On top of the sections there is a game layer calculated from the data you already have:

- **NEXUS Level**: experience from hours, achievements, episodes, words written, bunker days… with ranks from Novato (Novice) to Mito (Myth).
- **Badges**: twenty levels, from Bronce (Bronze) to NEXUS, spread over six eras.
- **Weekly missions** («misiones»): three each week, plus one for the bunker and one for movies if you use those worlds.
- **Your universe** («Tu universo»): the whole archive drawn as a galaxy in which every star is an entry.
- **Recap**: a story-style review with a card you can save as an image.
- **Command palette**: Ctrl/⌘+K to search for and go to anywhere.
- **Customise** («Personalizar»): accent colour, minimalist mode (on by default; it removes decoration and secondary text), a larger interface, fewer animations, and which cards the home page shows and in what order. It is saved on each device.
- **NEXUS AI**: seven ready-made questions about your archive (which games are close to 100 %, what you played this week, which anime you can finish soon…) and, on the PC, a free question. A local AI only decides which of the seven your question resembles: the numbers are calculated by NEXUS from your data, and the AI does not see them.

## Where the data comes from

| World | Source | Needs a key |
|---|---|---|
| Gaming (Steam) | Steam Web API | Yes, yours. It is stored encrypted |
| Gaming (PlayStation) | By hand | No |
| Anime | Kitsu | No |
| Movies | Wikidata and Wikipedia | No |
| LoL Roulette | Data Dragon (Riot) and Meraki Analytics | No |
| Stories | What you upload and write | No |
| Discipline | Bunker Diario, on your PC | No |
| Nexus-R | The bot, on your PC | No |
| Routine | The observer in `NEXUS-R.exe` and a local AI (Ollama) | No. Nothing leaves the PC |
| NEXUS AI | Your own data, already loaded; for the free question, a local AI (Ollama) | No. Nothing leaves the PC |

Achievements are written only by the server when it checks Steam: they cannot be edited by hand.

## Routine, in more detail

This is the most delicate part, so it is worth knowing exactly what it does:

- **What it records:** every few seconds, which window is in front of you and whether you are using the PC, watching something or away. From time to time it takes a screenshot, which an AI installed on your own computer (Ollama) describes and classifies.
- **What it never does:** it does not record keystrokes or what you type, it does not capture private windows (incognito, password managers, banks and those you add to the list: they are blacked out) and it sends nothing outside the PC.
- **Where it is stored:** encrypted, in the program's folder, with a key tied to your Windows user. It is not included in the backups and is not visible from a phone.
- **Who is in charge:** it is off until you turn it on, it is paused from the tray icon, and from the section itself you can delete a stretch of time, a day or everything.

## How it is built

- **Next 16 on Vinext and Vite**, with React 19. Vinext makes it possible to run a Next application as a Cloudflare Worker.
- **Locally, Cloudflare is emulated** (Miniflare): the database is D1 (SQLite) and the files go to R2, but everything is just folders inside `.wrangler/state` on your disk.
- **Zod 4 validation** of everything that comes in.
- **Hand-written CSS**, no Tailwind in the app's own screens.
- **Session**: locally there is a sign-in simulator with a fixed identity and no password. That is why the local server must **never** be opened to the network as is (see below).

Where everything is, in short:

| Path | What it contains |
|---|---|
| `app/nexus.tsx` | The main component with the sections and the modals |
| `app/lib/` | The pure logic: level, badges, missions, chronicle, galaxy, recap, roulette… |
| `app/api/` | The server routes: entries, files, Steam, achievements, chapters, catalogues |
| `app/anime/`, `app/stories/`, `app/movies/`, `app/lol/` | Each world with its model and its data provider |
| `build/` | Server pieces: the mobile-access gatekeeper («portero»), the authentication for the internet version, the backups |
| `drizzle/` | The database migrations (0000 to 0006). They are immutable: a schema change is a new migration |
| `programa/` | The desktop program, in C#: the window (`NexusR.cs`) and the Routine observer (`Observador.cs`) |
| `scripts/` | The launcher, the backups, the packager, the installer and the cloud deployment |
| `tests/` | The tests |

## Opening it

Since 14 December 2026 NEXUS-R is a **desktop program**: the NEXUS-R icon opens `NEXUS-R.exe`, a window of its own with no browser (`nexus-r/programa/NexusR.cs`, C# with WebView2, compiled on the PC itself with `scripts/instalar-programa.ps1`). Inside, it is the same web app served locally. When you close the window it stays in the tray (for the phone and the backups) and «Salir» ("Quit") shuts it down. With the "program-only" lock («solo el programa»), no browser or other application on the PC can open NEXUS: the server only answers whoever brings a key that changes on every start and that only that window supplies. Paired phones get in as usual.

It is also **always on**: a Windows task of the user's own («NEXUS-R siempre encendido», "NEXUS-R always on", `scripts/instalar-programa.ps1 -SiempreEncendido`) starts it in the tray when you sign in and checks every 5 minutes that it is still there. «Salir» turns it off until it is opened by hand or you sign in again; `-SinSiempreEncendido` removes the task.

The program starts NEXUS with the usual launcher («lanzador»). Behind it there is a launcher (`scripts/abrir-nexus.ps1`) that:

1. avoids starting twice;
2. checks that nothing is broken and repairs it by itself if it can (dependencies, build, a hung server, an old lock);
3. makes a backup if the last one is more than 20 hours old;
4. applies the migrations;
5. starts the server at `http://127.0.0.1:5173` and shows it in the program's window (or in the browser, if the program is not installed).

It never touches your data. If it cannot read them, it warns you and does not start.

By hand, without a browser:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\abrir-nexus.ps1 -NoBrowser
```

## From a phone

NEXUS-R still lives on the PC. The phone gets in through **Tailscale** (an encrypted private network between your devices) and only after pairing it with a single-use code shown as a QR. `scripts/activar-movil.ps1` turns it on. Nothing that comes from outside the PC reaches the application without passing through that gatekeeper.

## On the internet

A version has been written for Cloudflare Workers, with Cloudflare Access in front (you sign in with your email and a code; NEXUS stores no passwords) and a separate archive for each email. Since 14 December 2026 the decision is that NEXUS stays private, so that version is switched off. It is deployed with `npm run nube:desplegar` and the data is uploaded with `npm run nube:subir-datos`. It is tested locally and has **never been deployed**. See [Going public](08-going-public.md).

## Sharing it with another person

```powershell
npm run empaquetar
```

It produces a clean copy (no data, no keys, no history) with its installer and with Bunker Diario, and before creating the zip it checks file by file that no name, path or identifier of the owner is left. Whoever receives it runs `scripts/instalar-nexus.ps1`.

## Checking that everything works

```powershell
npx tsc --noEmit
```

```powershell
npm run build
```

Tests that do not need a server:

| Command | What it covers |
|---|---|
| `npm run test:regression` | The core: entries, files, Steam, achievements |
| `npm run test:gaming` · `test:anime` · `test:stories` · `test:movies` · `test:discipline` | Each world |
| `npm run test:evolution` | History, search, report, badges, missions, galaxy, Recap, chronicle and The Forge |
| `npm run test:lol` · `test:bot` | LoL Roulette and the bot tab |
| `npm run test:mobile` · `test:cloud` | The phone gatekeeper and the internet version |
| `npm run test:moments` | The Moments videos: which files are accepted, order, filters and backups |
| `npm run test:programa` · `test:routine` | The "program-only" lock and Routine (including that the observer does not read the keyboard) |
| `npm run test:backups` · `test:lanzador` | The backups and the launcher |

The tests that do use a server (`test:local`, `test:anime-local`, `test:stories-local`) act against the real database: they are run on a separate copy, never on the data in use.

## Rules that are never broken

- Every query filters by user and every write goes through the session and origin check.
- The local server is not opened to the network in any way other than the mobile-access gatekeeper.
- Migrations that have already been applied are not touched.
- NEXUS only reads from Bunker Diario and from the bot. It never writes to them.
- Routine never records keystrokes or what is typed, and nothing it sees leaves the PC.
- Since 14 December 2026 NEXUS is private and single-user: it is not deployed to the internet or opened to other people.
