# 8. Going public

**English** · [Español](../08-abrir-al-publico.md)

What "public" means for each piece, where it stands and what needs deciding. This document does not describe anything that has been done: it is the list of what is missing.

## The bot

**It is already public.** Anyone can add it to their server with `/invitar` ("invite"), the button in `/ayuda` ("help") or from the web app. The commands are global and each server has its data kept separate.

What is missing for it to be public in every respect:

| Pending | Why | Who |
|---|---|---|
| **Riot production key** | Riot does not allow offering a product to the public with the personal key or the development key. The product has to be registered and approved | The owner, in the Riot developer portal |
| **Installation link in the Discord portal** | The default link in the *Installation* tab only requested `applications.commands`; it must also request `bot` and the three permissions, like the one from `/invitar` | The owner, in the Discord portal |
| **Where it runs** | Today it runs on a PC at home, in a scheduled task that starts it at logon, revives it if it goes down and does not let the PC suspend. If the PC is switched off, the bot is off for everyone | Decide: stay on the PC or move to a server. Both options are in [DESPLIEGUE](../../bot-discord/docs/DESPLIEGUE.md) |
| **Backups off that machine** | With data from other people's communities, losing it is no longer just your problem | Set `BACKUP_DIR` to another drive |
| **Terms and privacy** | The bot stores Discord identifiers and each person's linked Riot account. A public bot must say what it stores, what for and how to ask for it to be deleted | Write them and link them in the Discord portal |
| **Discord verification** | Discord requires the application to be verified to go past 100 servers | When it gets close to that number |

Already resolved: `/desvincular` ("unlink") deletes the link to the Riot account; the bot uses no privileged intents; no data from one server is visible in another.

## The web app

Here "public" can mean three different things, and it is worth choosing before touching anything.

### Option 1: each person installs it on their own PC

This is what already works. `npm run empaquetar` ("package") produces a clean zip with an installer and everyone keeps their data on their own machine.

- **For:** no server to maintain and no one else's data to look after. Zero cost.
- **Against:** Windows only, Node has to be installed, and it cannot be reached from outside the PC except with Tailscale.
- **Missing:** a download page and a decision on the licence.

### Option 2: a website on the internet with one account per person

> **Decision of 14 December 2026: NEXUS stays private, only for its owner.** That day an open version with "Continue with Google" (a new account per person) was written and tested, and it was dropped halfway through deployment. It was undone with a revert commit; the work remains in the history of `nexus-r/` in case it is ever taken up again. What follows describes what is in the code, switched off.

It is written and tested locally: Cloudflare Workers with D1 and R2, and Cloudflare Access in front. Each email is a separate archive.

- **For:** works on any device, with nothing to install.
- **Against and pending:**
  - **It has never been deployed.** A Cloudflare account is needed.
  - **Who can get in.** Access was designed for a short list of emails. Opening it to anyone is a decision: free sign-up, by invitation or a waiting list.
  - **Cost.** The free Workers plan gives 10 ms of CPU per request and NEXUS can exceed that on some pages; the paid plan is about $5 a month. R2 asks for a payment method even though the first 10 GB are free.
  - **Steam.** Each person would have to entrust their Steam key to your server. It is stored encrypted, but custody becomes yours.
  - **Third-party data.** With real users you need a privacy policy, a way to export and to delete the account, and server backups.
  - **Bunker Diario** would still be installed on each person's PC and would send its summary with a link key.

### Option 3: just a showcase

A public presentation page (what it is, screenshots, a button to invite the bot, the kit download) while the application itself stays private.

- **For:** quick, cheap and with nobody's data.
- **Against:** it is not "using NEXUS", it is showing it off.

All three can be combined: the showcase (3) links to the download (1) and, later on, to the web app with accounts (2).

### What cannot be done

**Opening the local server to the network as it is.** The local sign-in is a simulator with no password: whoever reaches that port is the owner. That is why outside access only goes through the mobile-access gatekeeper (Tailscale plus a paired phone), and why the internet version uses a different identity system. No router port forwarding and no Tailscale Funnel.

## This repository

It is now **private**. Making it public is independent of opening up the web app or the bot, and is not needed for either.

Before making it public:

1. **The history.** `nexus-r/` keeps paths with the Windows user name, a PlayStation identifier, the identifier of a private hosting project and internal notes. They are not secrets, but they are personal. Two ways: publish a new repository without history (simplest), or rewrite the history.
2. **The internal notes.** `nexus-r/CLAUDE.md` is a very detailed work diary; decide whether to publish it, summarise it or leave it out.
3. **The licence.** Without a licence, nobody has permission to use the code even if they can see it.
4. **Third-party notices.** Riot's is already there; review those for the other data sources.
5. **Check there are no secrets.** `sincronizar.ps1` checks this on every push, but it deserves a manual review.

## Suggested order

1. Request the Riot production key (it takes the longest and depends on nothing else).
2. Fix the installation link in the Discord portal.
3. Decide where the bot runs and put its backups elsewhere.
4. Write the bot's terms and privacy policy.
5. Choose among the web app options. If it is 2, deploy first just for yourself and use it for a while.
6. Decide whether the code is published and under what licence.
