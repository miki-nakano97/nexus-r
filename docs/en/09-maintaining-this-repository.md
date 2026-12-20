# 9. Maintaining this repository

**English** · [Español](../09-mantener-este-repositorio.md)

## The idea

Work happens **in the usual folders on the PC**, each with its own git. This repository is the shared archive that gets pushed to GitHub, and it is brought up to date with a single script.

| Project | Where you work | Branch | Lives here in |
|---|---|---|---|
| Web app | The NEXUS folder on the PC | `master` | `nexus-r/` |
| Bot | The `bot-lol-discord` folder on the PC | `main` | `bot-discord/` |
| Bunker | The Bunker Diario folder (no git) | — | `bunker-diario/` |

Do not edit `nexus-r/`, `bot-discord/` or `bunker-diario/` directly here: the next sync could clash with those changes. What you do edit here are the two READMEs (`README.md` in English and `README.es.md` in Spanish), the `docs/` folder (in Spanish, with its English version in `docs/en/`) and the script itself. If you change a document, change its version in the other language too.

## Bringing it up to date

From this repository's folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File sincronizar.ps1
```

What it does, in order:

1. Checks that there are no half-finished changes here.
2. Pulls the new commits of the web app and the bot, with their history (`git subtree pull`). If any of those folders has changes not saved in a commit, it warns you: those do not come in.
3. Copies Bunker Diario's code if it has changed and saves it in a commit.
4. **Scans for secrets** in everything present: Riot keys, Discord and GitHub tokens, private keys, and files that should never be there (`.env`, `.dev.vars`, databases). If it finds anything, it stops and pushes nothing.
5. Pushes to GitHub.

Options:

| Parameter | What for |
|---|---|
| `-NoSubir` ("no push") | Does everything except push. For taking a look first |
| `-Nexus`, `-Bot`, `-Bunker` | The path of each project, if they are not in the default place |

If the folders are not where the script expects, it says so and explains which parameter to use.

## When to sync

When you finish something you want kept off the PC. It is not needed on every commit.

## If you change a document here

```powershell
git add -A
```

```powershell
git commit -m "Whatever you changed"
```

```powershell
git push
```

## The other two repositories

The games do not go through this script. Each one is an ordinary repository, with its own private GitHub repository, and is pushed from its own folder:

| Game | Where you work | Repository |
|---|---|---|
| Dear Conchi: The Last Chance | The `dear-conchi` folder on the PC | [`dear-conchi`](https://github.com/miki-nakano97/dear-conchi) |
| Dear Conchi: Hordas | The `dear-conchi-hordas` folder on the PC | [`dear-conchi-hordas`](https://github.com/miki-nakano97/dear-conchi-hordas) |

To save new work, from the game's folder:

```powershell
git add -A
```

```powershell
git commit -m "Whatever you changed"
```

```powershell
git push
```

Their `.gitignore` files leave out what Godot and Unity generate on their own and the exported games, so what goes up is the project, not the executables. GitHub rejects files larger than 100 MB: if a resource ever grows past that, leave it out or use Git LFS.

## If something goes wrong

| Message | What is happening | What to do |
|---|---|---|
| «Hay cambios sin guardar en este repositorio» ("There are unsaved changes in this repository") | You edited something here and did not commit | Commit or discard the changes |
| Conflict when pulling the web app or the bot | Its folder was edited directly here | `git merge --abort`, undo that change here and repeat |
| «Posible secreto» ("Possible secret") | The script saw something shaped like a key | Look at the file it names. If it is a real key: invalidate it first (see [Data, backups and secrets](07-data-backups-and-secrets.md)) and remove it in the source project |
| GitHub asks you to sign in | The saved session has expired | Sign in in the window that opens |

## How it was set up (in case it has to be redone)

```powershell
git init -b main
```

```powershell
git subtree add --prefix=nexus-r <NEXUS folder> master
```

```powershell
git subtree add --prefix=bot-discord <bot folder> main
```

`git subtree` brings the full history of another repository into a subfolder. Unlike submodules, whoever clones this repository receives everything at once, with no extra steps.
