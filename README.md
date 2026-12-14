# Nexus-R · bot de Discord

Nexus-R es el bot de Discord de NEXUS-R: un bot **público** (cualquiera puede añadirlo a su servidor) para organizar partidas de League of Legends dentro de una comunidad: vincula cuentas de Riot, monta partidas y equipos y lleva el historial de victorias y derrotas de las partidas organizadas con el bot.

**Estado: las cinco fases están terminadas** (vinculación de cuentas, partidas con equipos, resultados, estadísticas, ranking y estabilidad). Para dejarlo encendido de continuo: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md). El diseño completo está en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

Cada servidor tiene sus propias partidas, su ranking y su historial; la cuenta de Riot vinculada de cada persona vale en todos. NEXUS-R enseña el estado del bot y el botón para invitarlo en *Ruleta LoL → Nexus-R en Discord*, leyendo la API local del bot (`http://127.0.0.1:47914/v1/resumen`, solo lectura, sin datos de jugadores).

## Qué hace hoy

| Comando | Qué hace |
|---|---|
| `/partida crear [formato]` | Crea una partida (5 vs 5 por defecto; también 4, 3, 2 y 1) y publica su mensaje con botones para apuntarse, salir, cerrar inscripciones, sortear equipos, empezar y cancelar. |
| `/partida apuntarse` · `/partida abandonar` | Lo mismo que los botones, por si el mensaje queda lejos. |
| `/partida ver` · `/partida lista` | Vuelve a mostrar una partida con sus botones, o lista las que hay en marcha. |
| Botones de resultado | Cuando la partida está en juego, un jugador pulsa quién ha ganado y otro del equipo contrario lo confirma. Hasta entonces no cuenta. |
| `/perfil [usuario]` | De Riot: cuenta, nivel, clasificación con su balance y los tres campeones con más maestría. Aparte, de la comunidad: puesto en el ranking, partidas, rachas, últimos 30 días, resultados por lado y por formato, y compañeros y rivales (mejor dúo, bestia negra…). |
| `/ranking [orden]` | Clasificación de la comunidad por victorias, porcentaje, partidas jugadas o mejor racha, con la racha en curso de cada uno (🔥/🧊) y tu puesto si no sales en la página. Solo cuentan las partidas organizadas con el bot. |
| `/historial [usuario]` | Partidas terminadas de la comunidad o de un jugador, con lo que duró cada una. |
| `/versus usuario [otro]` | Dos jugadores cara a cara: cuántas veces se han enfrentado y quién manda, cuánto ganan juntos y sus últimas coincidencias. |
| `/estadisticas` | Las cifras del servidor: partidas, victorias por lado, formatos, duración media, récords (más victorias, mejor racha, en racha ahora…) y fechas. |
| `/admin resultado` · `/admin anular` · `/admin registro` | Solo con el permiso «Gestionar servidor»: fijar o corregir un resultado, anular una partida y ver qué se ha cambiado a mano. Cada cambio pide motivo y confirmación. |
| `/vincular riot_id:Nombre#TAG` | Une tu Discord con tu cuenta de Riot. Para demostrar que es tuya, el bot te pide ponerte un icono de perfil concreto y lo comprueba. |
| `/desvincular` | Separa tu Discord de tu cuenta de Riot (pide confirmación). |
| `/invitar` | El enlace para añadir el bot a otro servidor. |
| `/ayuda` | Lista de comandos, botón de invitación y aviso legal de Riot. |

## Puesta en marcha

Requisitos: **Node.js 24 o superior**. No hay paso de compilación: Node ejecuta el TypeScript directamente.

### 1. Crear la aplicación de Discord

1. Entra en <https://discord.com/developers/applications> y pulsa **New Application**.
2. En **General Information**, copia el **Application ID**.
3. En **Bot**, pulsa **Reset Token** y copia el token. No hace falta activar ningún "Privileged Gateway Intent".
4. En **OAuth2 → URL Generator**, marca los ámbitos `bot` y `applications.commands`, y en permisos del bot: *View Channels*, *Send Messages* y *Embed Links*. Abre la URL generada e invita el bot a tu servidor de pruebas.
5. En Discord, activa *Ajustes → Avanzado → Modo desarrollador*, haz clic derecho en tu servidor y copia su ID.

### 2. Conseguir la clave de Riot

1. Entra en <https://developer.riotgames.com/> con tu cuenta de Riot.
2. Para empezar sirve la **Development API Key** del panel (caduca cada 24 horas).
3. Para el uso real, pulsa **Register Product → Personal API Key** y describe el bot. Esa clave no hay que renovarla a diario. Riot exige registrar todo producto que use su API, aunque sea privado y gratuito.

### 3. Configurar y arrancar

```powershell
npm ci
```

```powershell
Copy-Item .env.example .env
```

Rellena `.env` con el token, el Application ID, el ID del servidor y la clave de Riot. Después:

```powershell
npm run comandos
```

```powershell
npm start
```

`npm run comandos` solo hay que repetirlo cuando cambie la definición de algún comando. La base de datos se crea sola en `data/bot.sqlite` y sus migraciones se aplican en cada arranque.

`npm start` sirve para probar. Para dejarlo siempre encendido en un PC con Windows (arranca al iniciar sesión, se reinicia solo si se cae y no depende de ninguna ventana):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
```

El mismo script con `-Estado`, `-Reiniciar` (tras actualizar el código), `-Parar` o `-Quitar`.

La guía completa (tu PC o un servidor, clave personal de Riot, copias, qué hacer si algo falla) está en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Comandos de desarrollo

| Comando | Para qué |
|---|---|
| `npm start` | Arranca el bot. |
| `npm run dev` | Arranca y reinicia al guardar un archivo. |
| `npm run comandos` | Publica los comandos slash para todos los servidores. Si algo ha cambiado, avisa a cada servidor para que los Discord abiertos recarguen la lista sin reiniciarse. |
| `npm run comandos:avisar` | Lo mismo, pero avisa a los servidores aunque nada haya cambiado. |
| `npm run comandos:servidor` | Los publica solo en el servidor de pruebas (`DISCORD_GUILD_ID`), para probar un cambio antes. |
| `npm run migrar` | Aplica las migraciones sin arrancar el bot. |
| `npm test` | Pruebas (no necesitan Discord, Riot ni `.env`). |
| `npm run check` | Comprobación de tipos y pruebas. Debe pasar antes de cada commit. |

## Datos y copias

Todo lo que el bot recuerda está en un único archivo: `data/bot.sqlite` (más sus auxiliares `-wal` y `-shm` mientras está abierto).

El bot hace una copia de seguridad cada día y antes de cada cambio de esquema, en `data/copias/` (se conservan las 14 últimas; `BACKUP_DIR` y `BACKUP_KEEP` en `.env` lo cambian). Cómo restaurar una: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md#copias-de-seguridad).

`.env` y `data/` no se suben a git.

## Imágenes

Los mensajes llevan arte de League of Legends. El bot solo enlaza las imágenes (Discord las carga): no descarga ni guarda ninguna, y si una no carga el mensaje sale igual.

| Dónde | Qué imagen |
|---|---|
| `/perfil` | Borde del color del mejor rango y su emblema, icono de invocador junto al Riot ID, ilustración del campeón con más maestría y el avatar de Discord al pie. Sin clasificar o sin cuenta, el avatar ocupa el sitio del emblema. |
| `/vincular` (cuenta vinculada) | Icono de invocador e ilustración del campeón principal. |
| Mensaje de partida | Minimapa de la Grieta del Invocador en 5 vs 5 y del Abismo de los Lamentos en los formatos pequeños. Es un adorno: el bot no sabe en qué mapa se juega. |
| `/ranking` | Avatar de quien va primero (en la primera página). |
| `/versus` | Las caras de los dos jugadores. |
| `/historial` · `/estadisticas` | Icono del servidor (o el avatar del jugador en su historial). |
| `/ayuda` · `/invitar` | Avatar del bot. |

De dónde salen (`src/riot/assets.ts`): campeones, iconos y mapas, de **Data Dragon**, el CDN oficial de Riot; los emblemas de rango, de **Community Dragon** (`raw.communitydragon.org`), un proyecto de la comunidad que publica los archivos del cliente, porque Riot no los sirve sueltos. Para dejar de usar Community Dragon basta con que `rankEmblemUrl` devuelva `null`.

## Aviso legal

Este bot no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie implicado oficialmente en la producción o gestión de sus propiedades. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.
