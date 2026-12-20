# 5. How they talk to each other

**English** · [Español](../05-como-se-hablan.md)

The three pieces are independent programs. The link between them is minimal on purpose: **NEXUS-R reads; the other two only offer a summary**. There is a fourth voice, Routine («Rutina»), which is not a separate program: it lives inside `NEXUS-R.exe` and has its own, stricter, rules.

## The ports

| Port | Who listens | What for | Who can connect |
|---|---|---|---|
| 5173 | NEXUS-R | The web app | This PC. With mobile access turned on, also phones paired through Tailscale. With the "program-only" lock («solo el programa»), on the PC only the NEXUS-R window |
| 47913 | Bunker Diario | Discipline summary and photos | This PC only |
| 47914 | Nexus-R (bot) | Bot summary | This PC only |
| 47915 | Routine (the observer, inside `NEXUS-R.exe`) | What the observer records: times, screenshots and summaries | This PC only, and only with a key that changes on every start |
| 11434 and 11435 | Ollama | The local AI that reads Routine's screenshots and classifies the free question in NEXUS AI. The second is Routine's light mode, which does not use the graphics card | This PC only |

All of them listen on `127.0.0.1` (loopback): they cannot be seen from another machine.

## NEXUS-R ↔ Bunker Diario

```mermaid
sequenceDiagram
  participant W as Browser
  participant N as NEXUS-R (server)
  participant B as Bunker Diario
  W->>N: GET /__nexus/bunker/v1/resumen
  N->>B: GET http://127.0.0.1:47913/v1/resumen
  B-->>N: summary (JSON)
  N-->>W: validated summary
```

- The bunker offers `GET /v1/resumen` and `GET /v1/foto/<nombre>`.
- The browser does not call the bunker directly: the NEXUS server does, acting as a read-only intermediary. That way a paired phone also sees the Discipline section without the bunker being opened to the network.
- NEXUS validates what it receives and keeps the last good reading in the browser, so your level does not drop while the bunker is closed.
- It is queried on entering, every 60 seconds and when you return to the window.

**On the internet** (deployed version, optional) the direction is reversed: it is the bunker that sends its summary and photos to that person's NEXUS, with a link key («clave de vínculo»). That key decides whose data it is.

## NEXUS-R ↔ Nexus-R (bot)

- The bot offers `GET http://127.0.0.1:47914/v1/resumen`: whether it is connected, how many servers and games, wins per side, formats, activity per day and the latest games. **Counts only: never player data.**
- NEXUS reads it through `/__nexus/bot/v1/resumen`, with the same rules as the bunker, and shows it in *LoL Roulette → Nexus-R*.
- That tab always has the fixed part: what the bot does, the commands and the button to invite it to a server. The live status only appears on the PC where the bot runs.

What it shows depending on what it finds:

| Situation | What you see |
|---|---|
| The bot responds | Online, with its figures and its activity |
| It does not respond, but this NEXUS has read it before | Off: the last figures in grey and how to turn it on |
| It has never been read (another PC, NEXUS on the internet) | Only the fixed part, without asserting anything |

## NEXUS-R ↔ Routine (the observer)

Routine differs from the other two links. It is not provided by a separate program but by `NEXUS-R.exe` itself (`nexus-r/programa/Observador.cs`), and it is not read-only: from the web app you change its settings, pause it and delete what it has recorded.

- The observer offers its API at `http://127.0.0.1:47915`: the status, the chosen day, the summaries, the screenshots and the text read from them; and, for writing, the settings, pause, deletion and "read now" («leer ahora»).
- It requires a key (`Authorization: Bearer …`) that is new on every start. The program leaves it in a local file and it is the NEXUS server that adds it when forwarding through `/__nexus/rutina/v1/*`: the page never sees it.
- Only this PC gets in. A paired phone receives a 403: **Routine is only seen on the computer**. With the "program-only" lock, moreover, only in the NEXUS-R window.
- Writing requires NEXUS's own header, the same origin and a small JSON body. Responses are not cached.
- The screenshots are read by an AI that runs on the same PC (Ollama). Nothing the observer sees leaves the computer, and it never records keystrokes or what is typed.
- It is off until it is turned on in the Routine section.

## NEXUS-R ↔ the local AI (NEXUS AI)

- The free question in NEXUS AI goes to `/__nexus/ai`, which only serves this PC (the same checks as Routine; a paired phone receives a 403) and one question at a time.
- The server passes it to Ollama at `127.0.0.1:11434` and sends only the text of the question: no entries, no history. The AI answers with one of eight labels and it is the browser that calculates the answer from the data it already had.
- Without Ollama or without the model, the free question does not work and the seven ready-made questions remain, which use no AI.

## The common security rules

1. **Loopback only.** The local addresses reject any request whose `Host` header is not local. That stops "DNS rebinding" attacks, in which a malicious website tries to talk to programs on your PC.
2. **Read-only on the bunker and the bot.** Only `GET` is accepted. There is no route that changes anything in them.
3. **No open CORS.** An arbitrary page open in your browser cannot read those addresses. The observer, in addition, rejects any request that carries `Origin`.
4. **Bounded intermediary.** NEXUS only forwards those specific routes, without cookies or browser headers, with a maximum wait time.
5. **Nothing from outside the PC without a gatekeeper.** The only thing that lets another device in is mobile access: Tailscale address plus a paired phone. And even then it does not reach Routine.

## What each one knows about the others

| | Knows about NEXUS-R | Knows about the bot | Knows about the bunker |
|---|---|---|---|
| NEXUS-R | — | Its summary | Its summary and its photos |
| Bot | Nothing. It only offers its summary to whoever asks for it from the PC | — | Nothing |
| Bunker | Nothing locally. On the internet, the address and the link key | Nothing | — |

## If one changes, what to touch in the other

- **The bot's summary** (`bot-discord/src/api/summary.ts`) → the schema that validates it in the web app (`nexus-r/app/lib/discord-bot.ts`). Everything added after version 1 is optional, so an old bot can still be read.
- **The bot's commands** → the fixed list in the web app (`BOT_COMMANDS`, in the same file) and `npm run comandos` in the bot.
- **The bunker's summary** → `nexus-r/app/lib/bunker.ts`.
- **The observer's API** (`nexus-r/programa/Observador.cs`) → what the web app expects from it (`nexus-r/app/lib/routine.ts`) and the server's forwarding (`nexus-r/build/mobile-access.ts`).
- **The QR generator** → it is duplicated on purpose (C# in the bunker, TypeScript in the web app) and there is a test that compares the two.
