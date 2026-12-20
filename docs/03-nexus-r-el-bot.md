# 3. Nexus-R, el bot de Discord

[English](en/03-nexus-r-the-bot.md) · **Español**

Carpeta: [`bot-discord/`](../bot-discord/). Sus propios documentos: [README](../bot-discord/README.md) (puesta en marcha), [ARQUITECTURA](../bot-discord/docs/ARQUITECTURA.md) (diseño, base de datos, límites de Riot) y [DESPLIEGUE](../bot-discord/docs/DESPLIEGUE.md) (tenerlo encendido, copias, qué hacer si falla).

## Qué hace

Organiza partidas internas de League of Legends dentro de un servidor de Discord.

### Una partida, paso a paso

1. Alguien escribe `/partida crear` y elige formato (5 vs 5 por defecto; también 4, 3, 2 y 1).
2. El bot publica un mensaje con botones. La gente se apunta o se sale.
3. Quien la creó cierra inscripciones, sortea los equipos y la empieza.
4. Al acabar, un jugador pulsa qué equipo ha ganado y **otro del equipo contrario lo confirma**. Hasta entonces no cuenta.
5. El resultado entra en el ranking, el historial y las estadísticas de ese servidor.

Si algo se registra mal, quien tiene el permiso «Gestionar servidor» lo corrige con `/admin`, y cada corrección queda apuntada con su motivo.

### Comandos

| Comando | Qué hace |
|---|---|
| `/partida crear` · `apuntarse` · `abandonar` · `ver` · `lista` | Crear y gestionar partidas |
| `/perfil [usuario]` | De Riot: cuenta, nivel, rango y campeones con más maestría. De la comunidad: puesto, rachas, lados, formatos, compañeros y rivales |
| `/ranking [orden]` | Clasificación por victorias, porcentaje, partidas o mejor racha |
| `/historial [usuario]` | Partidas terminadas, con su duración |
| `/versus usuario [otro]` | Dos jugadores cara a cara |
| `/estadisticas` | Las cifras y los récords del servidor |
| `/vincular` · `/desvincular` | Unir tu Discord con tu cuenta de Riot |
| `/admin resultado` · `anular` · `registro` | Correcciones, solo para quien gestiona el servidor |
| `/invitar` · `/ayuda` | Enlace para añadirlo a otro servidor y lista de comandos |

### Vincular la cuenta de Riot

Para demostrar que la cuenta es tuya, el bot te pide ponerte un icono de perfil concreto en el cliente de LoL y luego lo comprueba con la API de Riot. No pide contraseñas ni entra en tu cuenta.

## Qué datos son de quién

- **De League of Legends**: rango, nivel y maestría. Se muestran tal cual, solo en el perfil de cada uno.
- **De la comunidad**: victorias, derrotas, rachas y todo lo demás. Solo cuentan las partidas organizadas con el bot en ese servidor.

El bot no calcula ningún nivel de habilidad propio ni ordena a nadie por sus datos de Riot.

Cada servidor tiene sus partidas, su ranking y su historial, con su propia numeración. Lo único que vale en todos es la cuenta de Riot vinculada de cada persona.

## Imágenes

Los mensajes llevan arte de LoL: emblema y color del rango, ilustración del campeón principal, minimapas, avatares. El bot **solo enlaza** las imágenes (del CDN oficial de Riot y, para los emblemas, de Community Dragon): no descarga ni guarda ninguna, y si una no carga el mensaje sale igual.

## Cómo está hecho

- **Node 24 o superior ejecutando TypeScript directamente**: no hay paso de compilación.
- **discord.js** para Discord, **SQLite** (el que trae Node) para los datos, **zod** para validar.
- Por capas: `riot/` habla con Riot, `domain/` tiene las reglas (jugadores, partidas, estadísticas), `discord/` traduce a comandos, botones y mensajes. Las vistas son funciones puras: datos → mensaje.
- **Un solo proceso atiende a todos los servidores.** Actualizar el bot es reiniciarlo; no hay nada que instalar servidor por servidor.

### Lo que hace por sí solo

- Copia de seguridad diaria y otra antes de cada cambio de esquema (`data/copias/`, las 14 últimas).
- Respeta los límites de la API de Riot y reintenta con calma.
- Impide que arranquen dos bots sobre la misma base de datos.
- Queda siempre encendido con `scripts/arranque-automatico.ps1`: una tarea programada de Windows lanza el vigía al iniciar sesión y comprueba cada 5 minutos que sigue vivo; el vigía reinicia el bot si se cae y no deja que el PC se suspenda.
- Apunta en su registro cada comando atendido y cada error.

### Publicar comandos

```powershell
npm run comandos
```

Publica los comandos para todos los servidores. Si algo ha cambiado, además avisa a cada servidor para que los Discord que ya están abiertos recarguen la lista sin reiniciarse. Hay que repetirlo solo cuando cambia la definición de algún comando.

## Ponerlo en marcha

Resumen (el detalle, en su [README](../bot-discord/README.md)):

1. Crear la aplicación en el portal de desarrolladores de Discord y copiar el token y el Application ID.
2. Conseguir una clave de la API de Riot.
3. `npm ci`, copiar `.env.example` como `.env` y rellenarlo.
4. `npm run comandos` y arrancar con el vigía.

## Comprobar

```powershell
npm run check
```

Tipos y pruebas. Las pruebas no necesitan Discord, Riot ni `.env`: usan una base de datos en memoria y dobles de Riot y de Discord.

## Límites que hay que conocer

- **Clave de Riot.** La de desarrollo caduca cada 24 horas; la personal sirve para una comunidad privada. Para ofrecer el bot al público Riot exige una **clave de producción**, que hay que solicitar.
- **El bot vive donde corre.** Si el PC se apaga, el bot se apaga.
- **La duración de una partida es aproximada**: va del inicio al resultado confirmado, y solo cuenta entre 1 y 180 minutos.
