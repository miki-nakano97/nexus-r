# 7. Data, backups and secrets

**English** · [Español](../07-datos-copias-y-secretos.md)

The rule: **this repository holds code and documentation. Data and keys live only on the PC.**

## What is never uploaded

| Piece | What | Where it is on the PC | Why it is not uploaded |
|---|---|---|---|
| Web app | Database and files (games, anime, stories, photos) | `nexus-r\.wrangler\state` | It is your data |
| Web app | Key used to encrypt the Steam key | `nexus-r\.dev.vars` | It is a secret |
| Web app | Launcher state, paired phones, logs | `nexus-r\.sites-runtime` | It belongs to this machine |
| Web app | The desktop program: `NEXUS-R.exe`, its window profile and its log | `Documents\NEXUS-R-programa` | It is compiled on install and the rest belongs to this machine |
| Web app | Routine («Rutina»): times, screenshots and summaries, all encrypted | `Documents\NEXUS-R-programa\rutina` | It is your data, and the most private |
| Bot | Discord token and Riot key | `bot-discord\.env` | They are secrets |
| Bot | Database and its backups | `bot-discord\data` | It is the communities' data |
| Bunker | Configuration, state, logs and photos | `%LOCALAPPDATA%\BunkerDiario` | It is your data |
| Bunker | `BunkerDiario.exe` | Next to the code | It is compiled on install |
| All | `node_modules`, `dist` | In each folder | They are regenerated |

Each project has its own `.gitignore` that guarantees this, and `sincronizar.ps1` checks it again before uploading anything.

## What was checked before the first upload (14 December 2026)

- In the **entire history** of the web app and the bot (not just the latest version) the search covered Riot keys, Discord tokens, GitHub tokens and private keys: none found.
- The `.env`, `.dev.vars`, `.wrangler` and `data` files do not appear in any commit.
- Bunker Diario's code carries no names, paths or emails.

The check for keys and forbidden files repeats itself on every upload (`sincronizar.ps1`). On the 20 December 2026 upload it found nothing in 654 files.

## Personal data that is in the history

The history of `nexus-r/` was born as a private single-person project and it shows in a few files: folder paths with the Windows user name, a PlayStation identifier, the identifier of a private hosting project and dated internal notes.

None of that is a key or gives access to anything. With the repository **private** it does not matter. Before making it **public** a decision has to be made about what to do with that history; it is explained in [Going public](08-going-public.md).

## Backups

### NEXUS-R

- **What it copies:** the database and the files, the encryption key and the Bunker Diario data.
- **When:** when NEXUS opens if the last backup is more than 20 hours old, and, with the server on, 10 minutes after it starts and then every hour.
- **Where:** `Documentos\NEXUS-copias\automaticas\<date>`. The last 8 are kept. The folder is changed in *Your data* («Tus datos»).
- **By hand:** `npm run copia`, or «Hacer una copia ahora» ("Make a backup now") in *Your data*.
- **Restore:** `scripts\restaurar-copia.ps1`. It lists the backups, asks for confirmation, sets aside what is current (it does not delete it) and puts the chosen one in place.
- **The Moments videos** (Stories) are in these backups, because they copy the entire data folder. They are not in the single-file "full backup" that is downloaded from *Your data*: that one leaves them out and lists them.
- **The single-file "full backup"** carries the entries of every world, the favourite games and game collections, the anime, the play history, what was written in The Forge and the files they use (covers, PDFs, images). It does not carry the Steam key, the Moments videos or your profile name, and it cannot yet be restored from the web app: it is for keeping a readable copy off the PC.
- **What Routine records is not in any backup.** It is encrypted with a key tied to your Windows user, so a backup would be of no use on another PC or with another user.

The home page (Archive, «Archivo») warns you if the last backup failed or is more than 3 days old.

### Bot

- **When:** one backup a day and another before every schema change.
- **Where:** `bot-discord\data\copias`, the last 14 (`BACKUP_DIR` and `BACKUP_KEEP` in `.env`).
- **Restore:** in [DESPLIEGUE](../../bot-discord/docs/DESPLIEGUE.md#copias-de-seguridad).

### Bunker Diario

It has no backups of its own: it is included in NEXUS-R's. It does not restore itself; the folder has to be copied back by hand.

### What a local backup does not cover

All of those backups are on the same PC. If the disk dies, they die with it. To protect yourself against that, the backup folder must be on another drive or synchronised elsewhere. This repository does **not** replace those backups: it stores the code, not the data.

## If you lose something

| You lose | Consequence | Fix |
|---|---|---|
| `.dev.vars` | The stored Steam key can no longer be read | Paste your Steam key again in Connections («Conexiones») |
| `.wrangler\state` | All of the web app's data | Restore a backup |
| The `rutina` folder or your Windows user | Everything Routine recorded | It cannot be recovered: it is encrypted for that user and there is no backup |
| The bot's `.env` | The bot does not start | Generate another token in Discord and put the Riot key back |
| `data\bot.sqlite` | Games, ranking and links | Restore a backup |
| The code | Nothing serious | Clone this repository again |

## If a key leaks

1. **Discord token:** developer portal → your application → *Bot* → *Reset Token*. The old one stops working instantly.
2. **Riot key:** regenerate it in Riot's developer portal.
3. **Steam key:** revoke it on the Steam API keys page and create another.
4. Change the value in the local file and restart.

Deleting the key from the code is not enough: it is still in the git history. That is why the first step is always to invalidate it.
