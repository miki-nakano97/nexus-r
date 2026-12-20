# 4. Bunker Diario

**English** · [Español](../04-bunker-diario.md)

Folder: [`bunker-diario/`](../../bunker-diario/). It is three files: `BunkerDiario.cs` (the whole program, about 6000 lines), `instalar.bat` (install) and `desinstalar.bat` (uninstall).

## What it does

At a time you choose (08:00 by default), the PC locks with a screen that cannot be closed until you complete the day's tasks. The idea is that your habits come first in the day, not the computer.

### Task types

| Type | How it is completed |
|---|---|
| Simple | Mark it as done |
| Timer | Let the stated minutes pass, in real time |
| Photo | Take a photo with your phone or the PC camera |
| Text | Write a minimum number of words |
| Exercise routine | Match or beat your previous mark |
| Weekly weigh-in | Record your weight on the chosen day of the week, with a photo if you require one |

### What it keeps track of

- **Streaks**: consecutive days completed and your best streak.
- **Jokers** (called «comodines» in the program): rest days per week (one by default) that do not add to the streak but do not break it.
- **Weight, measurements and progress photos**, with a before-and-after comparer and a weekly summary.
- **Quotes**: 102 included plus your own, rotating without repeats.

Each day ends with one status: completed, joker, skipped with the emergency code, or failed.

### The program's pages

Inicio (Home), Tareas (Tasks), Ejercicio (Exercise), Progreso (Progress), Recordatorios (Reminders), Frases (Quotes), Ajustes (Settings), Historial (History) and Guía (Guide). The Guide is the one that opens the first time: it explains how it works, what to do on the first day and where the data is stored.

## Why it is hard to get around

A lock that comes off with two clicks is useless. So:

- **While it is active**, it hooks the keyboard and disables Task Manager.
- **A watchdog** reopens it if it is closed.
- **Configuration changes take effect the next day.** You cannot delete a task to get out of it today.
- **The state is signed** (HMAC-SHA256) and backed up in the Windows registry. If it is tampered with, the streak resets.
- **The clock is protected**: changing the PC's time does not fool the program.
- **Emergency code**: you create it on the first day. It is for skipping a day you genuinely need to; it is recorded as skipped.

## Photos from your phone

For photo tasks, the program shows a QR code. With it, the phone opens a page served by the PC itself on your home Wi-Fi and uploads the photo. The QR generator is hand-written inside the program (NEXUS-R uses an exact copy to pair phones).

## How it is built

- **A single C# 5 file** with WinForms and `System.Drawing`. The whole interface is drawn by hand.
- **No dependencies**: it is compiled with the .NET Framework 4 `csc.exe` that Windows already includes.

```powershell
csc /target:winexe /out:BunkerDiario.exe BunkerDiario.cs
```

You do not need to type it: `instalar.bat` does it.

## Installing

Double-click `instalar.bat`. What it does:

1. closes previous versions and compiles `BunkerDiario.cs`;
2. removes the "downloaded from the internet" mark so that SmartScreen does not warn;
3. warns if Windows' "Smart App Control" is on, because it blocks any program without a commercial signature and allows no exceptions;
4. asks for administrator permission **only once**, so it can disable Task Manager while the bunker is active and let phone photos through on your private network. Without that permission everything works except that block;
5. adds it to Windows startup and starts it. It stays in the system tray.

`desinstalar.bat` undoes it.

## Where everything is stored

In `%LOCALAPPDATA%\BunkerDiario`:

| File or folder | What it is |
|---|---|
| `config.ini` | The configuration: time, active days, tasks, jokers, measurements. It can be read and edited by hand |
| `estado.dat` | The signed state: days, streaks |
| `registros\` | History in readable CSV files |
| `registros\fotos\` | The photos |
| `errores.log` | Whatever has failed |

None of this is in this repository. NEXUS-R's automatic backups include this folder.

## Its relationship with NEXUS-R

Since version 2.2, Bunker Diario offers a read-only local address, `http://127.0.0.1:47913/v1/`, with a summary (today, streak, days, jokers, exercises, weight, measurements, quote) and the progress photos. NEXUS-R reads it and shows it in the Disciplina (Discipline) section.

Since 2.3 it can also send that summary to a NEXUS-R deployed on the internet, with a link key that is created in NEXUS (Conexiones → Bunker Diario; "Connections → Bunker Diario") and that the bunker stores protected with Windows DPAPI.

NEXUS-R never writes to the bunker or its files, and the lock exists only on the PC. Detail in [How they talk to each other](05-how-they-talk-to-each-other.md).
