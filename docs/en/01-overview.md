# 1. Overview

**English** · [Español](../01-vision-general.md)

## The idea in one sentence

NEXUS-R is a site of your own where what you do in your free time and with your discipline gets recorded and told like a game: levels, badges, missions and a summary of the year. Two more programs live around that web app, which it shows but does not control.

## The three pieces

### NEXUS-R, the web app (`nexus-r/`)

A web app that lives on your own PC and opens in its own window, like any other program (`NEXUS-R.exe`). Nothing has to be uploaded anywhere: the server starts on your machine and the data stays in a folder on your disk.

It has "worlds", each with its own section:

- **Gaming**: your Steam library (hours and achievements, fetched with your Steam key) and the PlayStation games you add by hand, with favourites, your own collections and a yearly calendar of what you played.
- **LoL Roulette** («Ruleta LoL»): draws a champion, a build and teams for League of Legends, and has the tab for the Nexus-R bot.
- **Anime**: series, seasons and episodes, with the Kitsu catalogue.
- **Movies** («Películas»): watched and to-watch, with the Wikidata catalogue.
- **Stories** («Historias»): what you write (PDF, chapters, relationships, timeline), the Album («Álbum») with the entries of its world, and Moments («Momentos»), which are videos of its scenes.
- **Discipline** («Disciplina»): your Bunker Diario days, weight, measurements and training.
- **Routine** («Rutina»): where your time goes in front of the PC. An observer that lives inside the program records it and an AI that runs on your own computer summarises it. It is off until you turn it on.

And sections that cut across everything: **Archive** («Archivo», the home page), **Chronicle** («Crónica», achievement history), **Report** («Informe», summary of the year, level, badges) and **Recap**.

### Nexus-R, the bot (`bot-discord/`)

A Discord bot so a community can organise internal League of Legends games. Someone creates a game, people sign up with a button, the bot draws the teams and, when it ends, one player from each team confirms who won. With that it keeps a ranking, history and statistics, per server.

It also links each Discord user to their Riot account (checking that it is theirs) to show their rank, level and most-mastered champions. It only uses Riot's official API.

### Bunker Diario (`bunker-diario/`)

A Windows program that, at the time you choose, locks the PC until you have completed the day's tasks: mark something as done, hold out a timer, take a photo, write a text, an exercise routine or the weekly weigh-in. It keeps streaks, weight and progress photos.

## How they fit together

NEXUS-R **only reads** from the other two, through a read-only local address that each one offers. It does not write to them or store their private data. If the bot or the bunker is off, the web app keeps working and shows the last thing it knew. The detail is in [How they talk to each other](05-how-they-talk-to-each-other.md).

## Who it is for

- **For one person on their PC**: this is the use it was born for and the one that is tested daily.
- **For handing to another person**: NEXUS-R comes with a packager (`npm run empaquetar`) that produces a copy without any of the owner's data, with its installer. Each person keeps their own data on their own PC.
- **For the public**: the bot is already public. The web app has a version written for the internet with one account per person, not deployed, and since 14 December 2026 its author has decided it stays private. What would be missing: [Going public](08-going-public.md).

## Principles repeated across all three

1. **Your data, on your machine.** None of them depends on a cloud service of its own.
2. **No shortcuts with anyone's accounts.** Only official or public sources (Riot API, Steam API with your key, Kitsu, Wikidata). No scraping and no methods that put an account at risk.
3. **Keys stay out of the code.** They go in local files that git ignores.
4. **Backups before changing anything.** The web app and the bot make automatic backups and an extra one before every schema change.
5. **If an outside piece fails, the rest carries on.** An image that does not load, Steam rate-limiting, the bot being off: you are told and it continues.
6. **The most private things never leave the PC.** Routine never records keystrokes, the AI that reads its screenshots is local, and its data is not visible even from a phone.

## What deliberately does not exist

- In the bot: internal Elo, seasons, tournaments, MVP or rank-based team balancing. The place for them was left prepared and they were not built.
- In the web app: PlayStation sync, a public profile and restoring backups from the web app itself.
