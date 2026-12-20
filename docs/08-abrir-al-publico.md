# 8. Abrir al público

[English](en/08-going-public.md) · **Español**

Qué significa «público» para cada pieza, en qué punto está y qué hay que decidir. Este documento no describe nada hecho: es la lista de lo que falta.

## El bot

**Ya es público.** Cualquiera puede añadirlo a su servidor con `/invitar`, el botón de `/ayuda` o desde la web. Los comandos son globales y cada servidor tiene sus datos separados.

Lo que falta para que lo sea con todas las de la ley:

| Pendiente | Por qué | Quién |
|---|---|---|
| **Clave de producción de Riot** | Riot no permite ofrecer un producto al público con la clave personal ni con la de desarrollo. Hay que registrar el producto y esperar su aprobación | El dueño, en el portal de desarrolladores de Riot |
| **Enlace de instalación del portal de Discord** | El enlace por defecto de la pestaña *Installation* solo pedía `applications.commands`; debe pedir también `bot` y los tres permisos, como el de `/invitar` | El dueño, en el portal de Discord |
| **Dónde corre** | Hoy corre en un PC de casa, en una tarea programada que lo arranca al iniciar sesión, lo revive si se cae y no deja suspender el PC. Si el PC se apaga, el bot se apaga para todos | Decidir: seguir con el PC o un servidor. Las dos opciones están en [DESPLIEGUE](../bot-discord/docs/DESPLIEGUE.md) |
| **Copias fuera de esa máquina** | Con datos de comunidades ajenas, perderlos ya no es solo problema tuyo | Poner `BACKUP_DIR` en otra unidad |
| **Términos y privacidad** | El bot guarda identificadores de Discord y la cuenta de Riot vinculada de cada persona. Un bot público debe decir qué guarda, para qué y cómo pedir que se borre | Escribirlos y enlazarlos en el portal de Discord |
| **Verificación de Discord** | Discord exige verificar la aplicación para pasar de 100 servidores | Cuando se acerque a esa cifra |

Ya resuelto: `/desvincular` borra el vínculo con la cuenta de Riot; el bot no usa intents privilegiados; ningún dato de un servidor se ve en otro.

## La web

Aquí «público» puede querer decir tres cosas distintas, y conviene elegir antes de tocar nada.

### Opción 1: que cada persona la instale en su PC

Es lo que ya funciona. `npm run empaquetar` saca un zip limpio con instalador y cada uno guarda sus datos en su máquina.

- **A favor:** no hay servidor que mantener ni datos de otros que custodiar. Cero coste.
- **En contra:** solo Windows, hay que instalar Node, y no se accede desde fuera del PC salvo con Tailscale.
- **Falta:** una página de descarga y decidir la licencia.

### Opción 2: una web en internet con una cuenta por persona

> **Decisión del 14/12/2026: NEXUS se queda privado, solo para su dueño.** Ese día se escribió y se probó una versión abierta con «Continuar con Google» (una cuenta nueva por persona) y se descartó a medio desplegar. Se deshizo con un commit de reversión; el trabajo sigue en el historial de `nexus-r/` por si algún día se retoma. Lo que sigue describe lo que hay en el código, apagado.

Está escrita y probada en local: Cloudflare Workers con D1 y R2, y Cloudflare Access delante. Cada email es un archivo aparte.

- **A favor:** funciona en cualquier dispositivo, sin instalar nada.
- **En contra y pendiente:**
  - **No se ha desplegado nunca.** Hace falta una cuenta de Cloudflare.
  - **Quién puede entrar.** Access se pensó para una lista corta de emails. Abrirlo a cualquiera es una decisión: registro libre, por invitación o lista de espera.
  - **Coste.** El plan gratuito de Workers da 10 ms de CPU por petición y NEXUS puede pasarse en algunas páginas; el de pago son unos 5 $ al mes. R2 pide método de pago aunque los primeros 10 GB sean gratis.
  - **Steam.** Cada persona tendría que confiar su clave de Steam a tu servidor. Va cifrada, pero la custodia pasa a ser tuya.
  - **Datos de terceros.** Con usuarios reales hacen falta política de privacidad, forma de exportar y de borrar la cuenta, y copias del servidor.
  - **Bunker Diario** seguiría instalándose en el PC de cada uno y enviando su resumen con una clave de vínculo.

### Opción 3: solo un escaparate

Una página pública de presentación (qué es, capturas, botón para invitar al bot, descarga del kit) y la aplicación sigue siendo privada.

- **A favor:** rápido, barato y sin datos de nadie.
- **En contra:** no es «usar NEXUS», es enseñarlo.

Las tres se pueden combinar: el escaparate (3) enlaza la descarga (1) y, más adelante, la web con cuentas (2).

### Lo que no se puede hacer

**Abrir a la red el servidor local tal cual.** El inicio de sesión local es un simulador sin contraseña: quien llegue a ese puerto es el dueño. Por eso solo se entra desde fuera por el portero del acceso móvil (Tailscale más móvil emparejado), y por eso la versión para internet usa otro sistema de identidad. Nada de reenviar puertos del router ni de Tailscale Funnel.

## Este repositorio

Ahora es **privado**. Hacerlo público es independiente de abrir la web o el bot, y no hace falta para ninguna de las dos cosas.

Antes de hacerlo público:

1. **El historial.** `nexus-r/` conserva rutas con el nombre de usuario de Windows, un identificador de PlayStation, el identificador de un proyecto de alojamiento privado y notas internas. No son secretos, pero son personales. Dos caminos: publicar un repositorio nuevo sin historial (lo más simple), o reescribir el historial.
2. **Las notas internas.** `nexus-r/CLAUDE.md` es un diario de trabajo muy detallado; conviene decidir si se publica, se resume o se queda fuera.
3. **La licencia.** Sin licencia, nadie tiene permiso para usar el código aunque lo vea.
4. **Los avisos de terceros.** El de Riot ya está; revisar los de las demás fuentes de datos.
5. **Repasar que no haya secretos.** `sincronizar.ps1` lo comprueba en cada subida, pero merece una revisión a mano.

## Orden sugerido

1. Pedir la clave de producción de Riot (es lo que más tarda y no depende de nada más).
2. Arreglar el enlace de instalación del portal de Discord.
3. Decidir dónde corre el bot y poner sus copias fuera.
4. Escribir términos y privacidad del bot.
5. Elegir entre las opciones de la web. Si es la 2, desplegar primero solo para ti y usarla una temporada.
6. Decidir si el código se publica y con qué licencia.
