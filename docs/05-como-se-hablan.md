# 5. Cómo se hablan entre sí

Las tres piezas son programas independientes. La unión es mínima a propósito: **NEXUS-R lee; los otros dos solo ofrecen un resumen**.

## Los puertos

| Puerto | Quién escucha | Para qué | Quién puede entrar |
|---|---|---|---|
| 5173 | NEXUS-R | La web | Este PC. Con el acceso móvil activado, además los móviles emparejados por Tailscale |
| 47913 | Bunker Diario | Resumen de disciplina y fotos | Solo este PC |
| 47914 | Nexus-R (bot) | Resumen del bot | Solo este PC |

Los tres escuchan en `127.0.0.1` (loopback): desde otra máquina no se ven.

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

## Las reglas de seguridad comunes

1. **Solo loopback.** Las dos direcciones locales rechazan cualquier petición cuya cabecera `Host` no sea local. Eso corta los ataques de «DNS rebinding», en los que una web maliciosa intenta hablar con programas de tu PC.
2. **Solo lectura.** Solo se admite `GET`. No hay ninguna ruta que cambie nada.
3. **Sin CORS abierto.** Una página cualquiera abierta en tu navegador no puede leer esas direcciones.
4. **Intermediario acotado.** NEXUS solo reenvía esas rutas concretas, sin cookies ni cabeceras del navegador, con un tiempo máximo de espera.
5. **Nada de fuera del PC sin portero.** Lo único que deja entrar a otro dispositivo es el acceso móvil: dirección de Tailscale más móvil emparejado.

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
- **El generador de QR** → está duplicado a propósito (C# en el búnker, TypeScript en la web) y hay una prueba que compara los dos.
