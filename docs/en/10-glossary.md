# 10. Glossary

**English** · [Español](../10-glosario.md)

The words that appear in the documentation, in plain language. Where the interface uses a Spanish word, it is given in bold with the English name in parentheses.

## From the web app

| Term | What it is |
|---|---|
| **Mundo** (World) | Each large content section: Gaming, Anime, Movies, Stories, Discipline |
| **Ficha** (Entry) | An item in the archive: a game, a movie, a story |
| **Archivo** (Archive) | NEXUS-R's home page, and also the set of all your entries |
| **Crónica** (Chronicle) | The Steam achievement history with its real date and rarity |
| **La Forja** (The Forge) | The writing part of Stories: chapters, characters, relationships, timeline |
| **Álbum** (Album) | In Stories, the entries of a story's world spread over nine sections: characters, allies, antagonists, creatures, objects, settings… |
| **Momentos** (Moments) | In Stories, the scene videos of a story, each placed in its chapter |
| **Rutina** (Routine) | The section that shows where your time goes in front of the PC, with what the observer records |
| **Observador** (Observer) | The part of `NEXUS-R.exe` that records which window is in front of you and takes screenshots, which a local AI reads. It never records keystrokes and nothing leaves the PC |
| **Colección** (Collection) | In Gaming, a list of games with whatever name you give it. Together with favourites, it is used to filter the library |
| **Modo minimalista** (Minimalist mode) | The way of viewing NEXUS with less decoration and less text. It is on by default and is changed in Customise («Personalizar») |
| **NEXUS AI** | The questions about your own archive. The answers are calculated by NEXUS; a local AI only understands the question |
| **Nivel NEXUS** (NEXUS Level) | Your level, calculated from the experience that hours, achievements, episodes, words, bunker days… give |
| **Programa** (Program) | `NEXUS-R.exe`: the window of its own in which the web app opens, without a browser. It stays in the tray and, with the "always on" task installed, starts with Windows |
| **Bloqueo «solo el programa»** ("program-only" lock) | With it, on the PC only the NEXUS-R window can open the web app; a browser gets a notice |
| **Lanzador** (Launcher) | The script that opens NEXUS-R and repairs anything it finds broken before starting |
| **Portero** (Gatekeeper) | The server piece that decides which requests from outside the PC get through (only phones paired through Tailscale) |
| **Emparejar** (Pair) | Authorise a phone with a single-use code, shown as a QR |
| **Migración** (Migration) | A file that changes the shape of the database. They are applied in order and are not modified once used |

## From the bot

| Term | What it is |
|---|---|
| **Vincular** (Link) | Join your Discord user to your Riot account, proving it is yours |
| **Reto del icono** (Icon challenge) | The way to prove it: set a specific profile icon, which the bot checks |
| **Formato** (Format) | How many per team: 5 vs 5, 4 vs 4, 3 vs 3, 2 vs 2, 1 vs 1 |
| **Lado** (Side) | Blue Team or Red Team |
| **Comando global** (Global command) | A command published to every server where the bot is |
| **Vigía** (Watchdog) | The script that keeps the bot running and restarts it if it goes down |
| **Riot ID** | Your Riot name with its tag: `Name#TAG` |
| **Maestría** (Mastery) | The score LoL gives for playing a champion a lot |

## From the bunker

| Term | What it is |
|---|---|
| **Búnker** (Bunker) | The lock screen, and by extension the program |
| **Comodín** (Joker) | A rest day that does not add to the streak but does not break it |
| **Código de emergencia** (Emergency code) | The code you create on the first day so you can skip a day when you really need to |
| **Clave de vínculo** (Link key) | The key that joins a Bunker Diario to a NEXUS-R deployed on the internet |

## Technical

| Term | What it is |
|---|---|
| **Loopback / 127.0.0.1** | The address a PC uses to talk to itself. What listens there cannot be seen from another machine |
| **Port** | A program's "door number" inside the PC: 5173 the web app, 47913 the bunker, 47914 the bot, 47915 the observer |
| **WebView2** | The Edge engine that Windows already includes. With it the NEXUS-R window shows the web app without opening a browser |
| **Ollama** | A program that runs AI models on your own PC. Routine uses it to read the screenshots without sending them anywhere |
| **DPAPI** | Windows encryption tied to your user. What is stored with it can only be opened by that user on that PC |
| **API** | The orderly way one program has of giving data to another |
| **Worker (Cloudflare)** | A small program that Cloudflare runs on its servers. The web app is built so that it can be one |
| **D1 / R2** | Cloudflare's database and file store. Locally they are folders on your disk |
| **Miniflare** | The emulator that stands in for Cloudflare inside your PC |
| **Cloudflare Access** | An entry control that asks for your email and a code before letting you reach a website |
| **Tailscale** | An encrypted private network between your own devices, without opening router ports |
| **SQLite** | A database that is a single file |
| **Data Dragon** | Riot's public store of LoL images and data |
| **Community Dragon** | A community project that publishes the LoL client's files |
| **Token** | A long key that identifies a program to a service. Whoever has it is that program |
| **`.env` / `.dev.vars`** | Local files where keys go. Git ignores them |
| **Commit** | A saved snapshot of the code at a moment in time, with a message saying what changed |
| **Subtree** | The way this repository carries the history of the other two inside it |
| **DNS rebinding** | An attack in which a website tries to talk to programs on your PC. It is stopped by rejecting requests whose `Host` is not local |
