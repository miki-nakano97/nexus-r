# 5. Cómo se hablan entre sí

[English](en/05-how-they-talk-to-each-other.md) · **Español**

Las tres piezas son programas independientes. La unión es mínima a propósito: **NEXUS-R lee; los otros dos solo ofrecen un resumen**. Hay una cuarta voz, la Rutina, que no es un programa aparte: vive dentro de `NEXUS-R.exe` y tiene sus propias reglas, más estrictas.

## Los puertos

| Puerto | Quién escucha | Para qué | Quién puede entrar |
|---|---|---|---|
| 5173 | NEXUS-R | La web | Este PC. Con el acceso móvil activado, además los móviles emparejados por Tailscale. Con el bloqueo «solo el programa», en el PC solo la ventana de NEXUS-R |
| 47913 | Bunker Diario | Resumen de disciplina y fotos | Solo este PC |
| 47914 | Nexus-R (bot) | Resumen del bot | Solo este PC |
| 47915 | Rutina (el observador, dentro de `NEXUS-R.exe`) | Lo que apunta el observador: tiempos, capturas y resúmenes | Solo este PC y solo con una clave que cambia en cada arranque |
| 11434 y 11435 | Ollama | La IA local que lee las capturas de la Rutina y clasifica la pregunta libre de NEXUS AI. El segundo es el modo ligero de la Rutina, que no usa la gráfica | Solo este PC |

Todos escuchan en `127.0.0.1` (loopback): desde otra máquina no se ven.

## NEXUS-R ↔ Bunker Diario

```mermaid
sequenceDiagram
  participant W as Navegador
  participant N as NEXUS-R (servidor)
  participant B as Bunker Diario
  W->>N: GET /__nexus/bunker/v1/resumen
  N->>B: GET http://127.0.0.1:47913/v1/resumen
  B-->>N: resumen (JSON)
  N-->>W: resumen validado
```

- El búnker ofrece `GET /v1/resumen` y `GET /v1/foto/<nombre>`.
- El navegador no llama al búnker directamente: lo hace el servidor de NEXUS, que actúa de intermediario de solo lectura. Así un móvil emparejado también ve la sección Disciplina sin que el búnker se abra a la red.
- NEXUS valida lo que recibe y guarda la última lectura buena en el navegador, para que tu nivel no baje con el búnker cerrado.
- Se consulta al entrar, cada 60 segundos y al volver a la ventana.

**En internet** (versión desplegada, opcional) el sentido se invierte: es el búnker quien envía su resumen y sus fotos al NEXUS de esa persona, con una clave de vínculo. Esa clave decide de quién son los datos.

## NEXUS-R ↔ Nexus-R (bot)

- El bot ofrece `GET http://127.0.0.1:47914/v1/resumen`: si está conectado, cuántos servidores y partidas, victorias por lado, formatos, actividad por día y las últimas partidas. **Solo recuentos: nunca datos de jugadores.**
- NEXUS lo lee por `/__nexus/bot/v1/resumen`, con las mismas reglas que el búnker, y lo enseña en *Ruleta LoL → Nexus-R*.
- Esa pestaña siempre tiene la parte fija: qué hace el bot, los comandos y el botón para invitarlo a un servidor. El estado en directo solo aparece en el PC donde corre el bot.

Qué enseña según lo que encuentre:

| Situación | Qué se ve |
|---|---|
| El bot responde | En línea, con sus cifras y su actividad |
| No responde, pero este NEXUS ya lo leyó alguna vez | Apagado: las últimas cifras en gris y cómo encenderlo |
| Nunca se ha leído (otro PC, NEXUS en internet) | Solo la parte fija, sin afirmar nada |

## NEXUS-R ↔ Rutina (el observador)

La Rutina es distinta de las otras dos uniones. No la da un programa aparte, sino el propio `NEXUS-R.exe` (`nexus-r/programa/Observador.cs`), y no es de solo lectura: desde la web se cambian sus ajustes, se pausa y se borra lo apuntado.

- El observador ofrece su API en `http://127.0.0.1:47915`: el estado, el día elegido, los resúmenes, las capturas y el texto leído en ellas; y, para escribir, los ajustes, la pausa, el borrado y «leer ahora».
- Pide una clave (`Authorization: Bearer …`) que es nueva en cada arranque. El programa la deja en un archivo local y es el servidor de NEXUS quien la añade al reenviar por `/__nexus/rutina/v1/*`: la página nunca la ve.
- Solo entra este PC. Un móvil emparejado recibe un 403: **la Rutina solo se ve en el ordenador**. Con el bloqueo «solo el programa», además, solo en la ventana de NEXUS-R.
- Para escribir hacen falta la cabecera propia de NEXUS, el mismo origen y un cuerpo pequeño en JSON. Las respuestas no se guardan en caché.
- Las capturas las lee una IA que corre en el mismo PC (Ollama). Nada de lo que ve el observador sale del ordenador, y nunca registra teclas ni lo que se escribe.
- Está apagado hasta que se enciende en la sección Rutina.

## NEXUS-R ↔ la IA local (NEXUS AI)

- La pregunta libre de NEXUS AI va a `/__nexus/ai`, que solo atiende a este PC (mismas comprobaciones que la Rutina; un móvil emparejado recibe un 403) y de una en una.
- El servidor se la pasa a Ollama en `127.0.0.1:11434` y solo le manda el texto de la pregunta: ni fichas, ni historial. La IA contesta con una de ocho etiquetas y es el navegador quien calcula la respuesta con los datos que ya tenía.
- Sin Ollama o sin el modelo, la pregunta libre no funciona y quedan las siete preguntas hechas, que no usan IA.

## Las reglas de seguridad comunes

1. **Solo loopback.** Las direcciones locales rechazan cualquier petición cuya cabecera `Host` no sea local. Eso corta los ataques de «DNS rebinding», en los que una web maliciosa intenta hablar con programas de tu PC.
2. **Solo lectura en el búnker y en el bot.** Solo se admite `GET`. No hay ninguna ruta que cambie nada en ellos.
3. **Sin CORS abierto.** Una página cualquiera abierta en tu navegador no puede leer esas direcciones. El observador, además, rechaza cualquier petición que traiga `Origin`.
4. **Intermediario acotado.** NEXUS solo reenvía esas rutas concretas, sin cookies ni cabeceras del navegador, con un tiempo máximo de espera.
5. **Nada de fuera del PC sin portero.** Lo único que deja entrar a otro dispositivo es el acceso móvil: dirección de Tailscale más móvil emparejado. Y ni así llega a la Rutina.

## Lo que cada uno sabe del otro

| | Sabe de NEXUS-R | Sabe del bot | Sabe del búnker |
|---|---|---|---|
| NEXUS-R | — | Su resumen | Su resumen y sus fotos |
| Bot | Nada. Solo ofrece su resumen a quien se lo pida desde el PC | — | Nada |
| Búnker | Nada en local. En internet, la dirección y la clave de vínculo | Nada | — |

## Si cambia uno, qué hay que tocar en el otro

- **El resumen del bot** (`bot-discord/src/api/summary.ts`) → el esquema que lo valida en la web (`nexus-r/app/lib/discord-bot.ts`). Todo lo añadido después de la versión 1 es opcional, así que un bot antiguo se sigue leyendo.
- **Los comandos del bot** → la lista fija de la web (`BOT_COMMANDS`, en el mismo archivo) y `npm run comandos` en el bot.
- **El resumen del búnker** → `nexus-r/app/lib/bunker.ts`.
- **La API del observador** (`nexus-r/programa/Observador.cs`) → lo que la web espera de ella (`nexus-r/app/lib/routine.ts`) y el reenvío del servidor (`nexus-r/build/mobile-access.ts`).
- **El generador de QR** → está duplicado a propósito (C# en el búnker, TypeScript en la web) y hay una prueba que compara los dos.
