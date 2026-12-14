# Bot LoL para Discord

Bot de Discord para organizar partidas de League of Legends dentro de una comunidad: vincula cuentas de Riot, monta partidas y equipos y lleva el historial de victorias y derrotas de las partidas organizadas con el bot.

**Estado: las cinco fases están terminadas** (vinculación de cuentas, partidas con equipos, resultados, estadísticas, ranking y estabilidad). Para dejarlo encendido de continuo: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md). El diseño completo está en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Qué hace hoy

| Comando | Qué hace |
|---|---|
| `/partida crear [formato]` | Crea una partida (5 vs 5 por defecto; también 4, 3, 2 y 1) y publica su mensaje con botones para apuntarse, salir, cerrar inscripciones, sortear equipos, empezar y cancelar. |
| `/partida apuntarse` · `/partida abandonar` | Lo mismo que los botones, por si el mensaje queda lejos. |
| `/partida ver` · `/partida lista` | Vuelve a mostrar una partida con sus botones, o lista las que hay en marcha. |
| Botones de resultado | Cuando la partida está en juego, un jugador pulsa quién ha ganado y otro del equipo contrario lo confirma. Hasta entonces no cuenta. |
| `/perfil [usuario]` | Cuenta de Riot y clasificación de un jugador y, aparte, sus partidas, victorias, derrotas y rachas en la comunidad. |
| `/ranking [orden]` | Clasificación de la comunidad por victorias, porcentaje o partidas jugadas. Solo cuentan las partidas organizadas con el bot. |
| `/historial [usuario]` | Partidas terminadas de la comunidad o de un jugador. |
| `/admin resultado` · `/admin anular` · `/admin registro` | Solo con el permiso «Gestionar servidor»: fijar o corregir un resultado, anular una partida y ver qué se ha cambiado a mano. Cada cambio pide motivo y confirmación. |
| `/vincular riot_id:Nombre#TAG` | Une tu Discord con tu cuenta de Riot. Para demostrar que es tuya, el bot te pide ponerte un icono de perfil concreto y lo comprueba. |
| `/desvincular` | Separa tu Discord de tu cuenta de Riot (pide confirmación). |
| `/ayuda` | Lista de comandos y aviso legal de Riot. |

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

`npm start` sirve para probar. Para dejarlo encendido y que se reinicie solo si se cae, usa el vigía:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\mantener-encendido.ps1
```

La guía completa (tu PC o un servidor, clave personal de Riot, copias, qué hacer si algo falla) está en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Comandos de desarrollo

| Comando | Para qué |
|---|---|
| `npm start` | Arranca el bot. |
| `npm run dev` | Arranca y reinicia al guardar un archivo. |
| `npm run comandos` | Publica los comandos slash en Discord. |
| `npm run migrar` | Aplica las migraciones sin arrancar el bot. |
| `npm test` | Pruebas (no necesitan Discord, Riot ni `.env`). |
| `npm run check` | Comprobación de tipos y pruebas. Debe pasar antes de cada commit. |

## Datos y copias

Todo lo que el bot recuerda está en un único archivo: `data/bot.sqlite` (más sus auxiliares `-wal` y `-shm` mientras está abierto).

El bot hace una copia de seguridad cada día y antes de cada cambio de esquema, en `data/copias/` (se conservan las 14 últimas; `BACKUP_DIR` y `BACKUP_KEEP` en `.env` lo cambian). Cómo restaurar una: [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md#copias-de-seguridad).

`.env` y `data/` no se suben a git.

## Aviso legal

Este bot no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie implicado oficialmente en la producción o gestión de sus propiedades. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.
