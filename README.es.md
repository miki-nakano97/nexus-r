# NEXUS-R

[English](README.md) · **Español**

Tres programas que funcionan juntos, hechos para uso propio y pensados para poder compartirse:

| Carpeta | Qué es | Dónde corre | Hecho con |
|---|---|---|---|
| [`nexus-r/`](nexus-r/) | **NEXUS-R, la web.** Un archivo personal de lo que juegas, ves, escribes y cumples: Gaming, Ruleta LoL, Anime, Películas, Historias, Disciplina, Rutina, Crónica e Informe. Se abre como programa de escritorio (`NEXUS-R.exe`). | En tu PC (`http://127.0.0.1:5173`) y, opcionalmente, en el móvil | Next 16 sobre Vinext/Vite, React 19, Cloudflare Workers emulado en local, D1 y R2. La ventana del programa, en C# con WebView2 |
| [`bot-discord/`](bot-discord/) | **Nexus-R, el bot de Discord.** Organiza partidas de League of Legends en un servidor: inscripción con botones, equipos al azar, resultado confirmado, ranking, historial y estadísticas. | En un PC o servidor encendido | Node 24+, discord.js, SQLite, API oficial de Riot |
| [`bunker-diario/`](bunker-diario/) | **Bunker Diario.** Bloquea el PC a una hora cada día hasta que cumples tus hábitos. | Windows | Un solo archivo C# (WinForms), sin dependencias |

La web es el centro: lee el estado del bot y los datos del búnker y los enseña junto a todo lo demás. Ninguno de los tres necesita a los otros para funcionar.

```mermaid
flowchart LR
  subgraph PC["Tu PC"]
    N["NEXUS-R (web)<br/>127.0.0.1:5173"]
    B["Bunker Diario<br/>API local 127.0.0.1:47913"]
    D["Nexus-R (bot)<br/>API local 127.0.0.1:47914"]
    O["Rutina (el observador, dentro de NEXUS-R.exe)<br/>API local 127.0.0.1:47915"]
    IA["Ollama (IA local)"]
    N -- "lee el resumen (solo lectura)" --> B
    N -- "lee el resumen (solo lectura)" --> D
    N -- "lee y ajusta, con clave" --> O
    O -- "capturas, sin salir del PC" --> IA
  end
  D <--> Discord["Discord"]
  D --> Riot["API oficial de Riot"]
  N --> Fuentes["Steam · Kitsu · Wikidata · Data Dragon"]
  M["Tu móvil"] -- "Tailscale + emparejado" --> N
```

## Por dónde empezar

Si es la primera vez que ves esto, lee en este orden. Cada documento está escrito para entenderse sin haber leído el código, y todos están en español (`docs/`) y en inglés (`docs/en/`).

| Nº | Documento | Para qué |
|---|---|---|
| 1 | [Visión general](docs/01-vision-general.md) | Qué es cada cosa, para quién y en qué estado está |
| 2 | [NEXUS-R, la web](docs/02-nexus-r-la-web.md) | Sus secciones una a una, cómo está hecha y cómo se prueba |
| 3 | [Nexus-R, el bot](docs/03-nexus-r-el-bot.md) | Comandos, cómo funciona una partida, datos y límites de Riot |
| 4 | [Bunker Diario](docs/04-bunker-diario.md) | Qué bloquea, tipos de tarea, cómo se instala y dónde guarda todo |
| 5 | [Cómo se hablan entre sí](docs/05-como-se-hablan.md) | Puertos, rutas y reglas de las piezas |
| 6 | [Instalar desde cero](docs/06-instalar-desde-cero.md) | Paso a paso en un PC nuevo |
| 7 | [Datos, copias y secretos](docs/07-datos-copias-y-secretos.md) | Qué hay en este repositorio, qué no, y dónde vive lo que no |
| 8 | [Abrir al público](docs/08-abrir-al-publico.md) | Lo que falta y lo que hay que decidir antes |
| 9 | [Mantener este repositorio](docs/09-mantener-este-repositorio.md) | Cómo se actualiza con el trabajo nuevo |
| 10 | [Glosario](docs/10-glosario.md) | Las palabras raras, explicadas |

## Estado a 20/12/2026

| Pieza | Estado |
|---|---|
| NEXUS-R (web) | En uso diario en local, como programa de escritorio siempre encendido. **Privada por decisión de su autor** desde el 14/12/2026. Acceso desde el móvil preparado (Tailscale). La versión para internet (Cloudflare) está escrita y probada en local, **sin desplegar**. |
| Nexus-R (bot) | Terminado y en marcha. Es público: cualquiera puede añadirlo a su servidor. Usa una clave personal de Riot; para un bot público Riot pide la de producción. |
| Bunker Diario | Versión 2.3, en uso. |

## Los otros repositorios

Los juegos del mismo autor viven en repositorios aparte, también privados. Cada uno tiene su `README.md` en inglés y su `README.es.md` en español.

| Repositorio | Qué es | Hecho con |
|---|---|---|
| [`dear-conchi`](https://github.com/miki-nakano97/dear-conchi) | **Dear Conchi: The Last Chance.** Juego narrativo en 2D, con su versión en Unity en la carpeta `unity/`. | Godot 4 (y Unity) |
| [`dear-conchi-hordas`](https://github.com/miki-nakano97/dear-conchi-hordas) | **Dear Conchi: Hordas.** Juego de hordas en pixel art. | Unity 6 |

## Qué no está aquí

Este repositorio guarda **código y documentación**, nunca datos ni claves:

- la base de datos y los archivos de NEXUS-R (`.wrangler/state`) y su clave de cifrado (`.dev.vars`);
- lo que apunta la Rutina (tiempos, capturas y resúmenes), que vive cifrado en la carpeta del programa;
- el token de Discord y la clave de Riot del bot (`.env`) y su base de datos (`data/`);
- los datos de Bunker Diario (`%LOCALAPPDATA%\BunkerDiario`) y su `.exe`, que se compila al instalar.

El detalle, y cómo se comprueba antes de cada subida, está en [Datos, copias y secretos](docs/07-datos-copias-y-secretos.md).

## Cómo está montado el repositorio

`nexus-r/` y `bot-discord/` llevan dentro **todo su historial de cambios**: se trajeron de sus repositorios locales con `git subtree`. `bunker-diario/` no tenía historial y entra como copia del código. El trabajo del día a día se sigue haciendo en las carpetas de siempre del PC; este repositorio se pone al día con [`sincronizar.ps1`](sincronizar.ps1).

## Avisos

- Nexus-R y la Ruleta LoL no están respaldados por Riot Games ni reflejan las opiniones de Riot Games ni de nadie implicado oficialmente en la producción o gestión de sus propiedades. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.
- NEXUS-R usa datos públicos de Steam, Kitsu, Wikidata/Wikipedia, Data Dragon y Meraki Analytics. No está afiliado a ninguno de ellos.
- Sin licencia de uso por ahora: el código es de su autor y no se concede permiso para reutilizarlo. Elegir una licencia es una de las decisiones de [Abrir al público](docs/08-abrir-al-publico.md).
