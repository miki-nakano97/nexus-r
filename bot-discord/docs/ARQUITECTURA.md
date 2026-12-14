# Arquitectura

Documento vivo: se actualiza al cerrar cada fase.

## Principios

1. **Capas con una sola dirección.** `discord/` conoce a `domain/`; `domain/` conoce a `db/` y a una interfaz de Riot; nadie conoce a `discord/`. La lógica se puede probar sin Discord ni Riot.
2. **El estado vive en la base de datos**, no en memoria ni en los botones. Tras reiniciar el bot, un botón antiguo sigue funcionando o explica por qué ya no vale.
3. **Los resultados no son excepciones.** El dominio devuelve `{ ok: true, … }` o `{ ok: false, error: '…' }`, y la capa de Discord convierte cada caso en su mensaje. Las excepciones quedan para lo inesperado, que el router atrapa.
4. **Nada se guarda dos veces.** Las estadísticas se calcularán desde las partidas, sin contadores: corregir un resultado no puede descuadrarlas.
5. **Las migraciones aplicadas son inmutables.** Un cambio de esquema es un archivo nuevo en `migrations/`. El bot comprueba la huella de cada una al arrancar.

## Mapa del código

```
migrations/            SQL numerado (0001_base.sql, 0002_matches.sql, 0003_results.sql, 0004_riot_profile.sql…)
src/
  index.ts             arranque: configuración → app → conexión a Discord
  app.ts               monta el contexto (base de datos, Riot, servicios, comandos)
  logger.ts
  config/env.ts        variables de entorno validadas con zod
  db/
    database.ts        conexión SQLite (node:sqlite), transaction()
    migrate.ts         aplica y verifica migraciones
    backup.ts          copias de seguridad (VACUUM INTO): diaria y antes de migrar
    instance-lock.ts   un solo bot por base de datos
  audit/audit-log.ts   historial de modificaciones
  riot/
    routing.ts         plataformas, regiones y lectura del Riot ID
    rate-limiter.ts    ventanas deslizantes (20/s y 100/2 min por host)
    client.ts          endpoints oficiales, reintentos, errores tipados
    ddragon.ts         Data Dragon: iconos de perfil y, de cada campeón, nombre e identificador
    assets.ts          direcciones del arte de LoL (ilustraciones, mapas, emblemas de rango)
  domain/
    players/           PlayerRepository (SQL) y LinkingService (reglas)
    matches/           MatchRepository (SQL), MatchService (ciclo de vida) y ResultService (resultado y correcciones)
    stats/             StatsRepository (consultas) y StatsService (estadísticas, ranking, historial)
    teams/strategy.ts  reparto en equipos: interfaz TeamStrategy + reparto aleatorio
  discord/
    bot.ts             cliente de discord.js (solo el intent Guilds)
    lobby-messenger.ts redibuja el mensaje público de una partida
    pending-actions.ts confirmaciones de /admin a la espera del «Sí» (en memoria, 5 minutos)
    router.ts          reparte interacciones y atrapa errores
    types.ts           contratos Command, ButtonHandler, AppContext
    ui.ts              colores, formato y textos comunes
    commands/          un archivo por comando + index.ts (registro)
    views/             datos → embeds y botones (funciones puras)
    invite.ts          enlace de invitación (permisos mínimos)
    publish-commands.ts  publica los comandos: para todos o solo en el servidor de pruebas
    refresh-guilds.ts    aviso a los servidores para que recarguen la lista de comandos
    register-commands.ts  `npm run comandos`
  api/
    local-api.ts       API local de solo lectura para NEXUS (127.0.0.1)
    summary.ts         el resumen que sirve: estado, recuentos y servidores
scripts/
  mantener-encendido.ps1   el vigía: arranca el bot, lo reinicia si se cae y no deja suspender el PC (Windows)
  arranque-automatico.ps1  deja el bot siempre encendido: tarea programada que lanza el vigía al iniciar
                           sesión y cada 5 minutos (-Estado, -Reiniciar, -Parar, -Quitar)
tests/                 node:test; base de datos en memoria, Riot y Discord simulados
```

### Cómo añadir cosas

- **Un comando:** archivo nuevo en `discord/commands/`, apuntarlo en `commands/index.ts`, `npm run comandos`.
- **Un botón:** customId `ámbito:acción[:dato]` y un `ButtonHandler` con ese ámbito en `commands/index.ts`.
- **Una tabla:** migración nueva + su repositorio en `domain/<área>/`.
- **Otro reparto de equipos** (por rango, elo…): una `TeamStrategy` nueva en `domain/teams/strategy.ts`. Recibe a cada jugador con su clasificación.
- **Un endpoint de Riot:** método nuevo en `riot/client.ts` con su esquema zod. Solo endpoints documentados en <https://developer.riotgames.com/apis>.

## Base de datos

SQLite en un archivo (`data/bot.sqlite`), modo WAL, claves foráneas activas, tablas `STRICT`.

### Fase 2 (migración 0001)

| Tabla | Contenido | Reglas |
|---|---|---|
| `players` | Usuario de Discord y nombre visible | Global: las estadísticas por servidor saldrán de las partidas |
| `riot_accounts` | PUUID, Riot ID, plataforma, verificación, clasificación guardada | Una cuenta activa por jugador y un jugador por cuenta (índices únicos parciales). Desvincular marca `unlinked_at`, no borra |
| `link_challenges` | Reto pendiente de `/vincular` (icono pedido, caducidad) | Uno por jugador; caduca a los 10 minutos |
| `audit_log` | Quién cambió qué, valor anterior y nuevo, motivo | Solo se añade |
| `schema_migrations` | Migraciones aplicadas y su huella | |

### Fase 3 (migración 0002)

| Tabla | Contenido | Reglas |
|---|---|---|
| `guilds` | Servidor, contador de partidas y ajustes (JSON, vacío por ahora) | El número de partida se reserva con un `UPDATE … RETURNING` |
| `matches` | Número por servidor, estado, formato pedido (`format_size`) y formato que se juega (`team_size`), creador, mensaje de Discord, estrategia de reparto y fechas de cada paso | `UNIQUE(guild_id, number)`. Los cambios de estado son un `UPDATE … WHERE status IN (…)`: si otro clic llegó antes, no cambia nada. Columnas `season` y `mode` vacías para el futuro |
| `match_participants` | Jugador, equipo (`blue`/`red`) y puesto | `UNIQUE(match_id, discord_id)`: nadie se apunta dos veces |

### Fase 4 (migración 0003)

| Tabla | Contenido | Reglas |
|---|---|---|
| `matches` (columnas nuevas) | `winner` (`blue`/`red`) y `result_source` (`vote`/`admin`) | El ganador solo cuenta si la partida está `finished` |
| `result_proposals` | Resultado propuesto, quién lo propuso y cómo acabó (`pending`, `accepted`, `rejected`, `superseded`) | Índice único parcial: como mucho una propuesta pendiente por partida |
| `result_confirmations` | Jugadores que han confirmado una propuesta | Clave (propuesta, jugador): una confirmación por jugador |

No hay tabla de estadísticas: se calculan en cada consulta a partir de las partidas terminadas.

### Perfil de Riot (migración 0004)

`riot_accounts.profile`: JSON con el nivel de invocador, el icono y los tres campeones con más maestría (`{level, iconId, masteries, updatedAt}`). Es una caché de Riot, como `ranks`: se rellena al vincular y se rehace al consultar `/perfil` si tiene más de 30 minutos. Vacía (`{}`) significa «todavía no se ha pedido»; un valor ilegible se trata como vacío.

## Partidas

```
open ──cerrar──▶ closed ──sortear──▶ teams ──empezar──▶ in_progress
  ▲                 │                  │ ▲
  └──── reabrir ────┴──────────────────┘ └─ volver a sortear
cualquiera de ellos ──cancelar──▶ cancelled
```

- **Quién puede qué:** apuntarse y salir, cualquiera. Cerrar, reabrir, sortear, empezar y cancelar, solo quien creó la partida o quien tenga el permiso «Gestionar servidor».
- **Apuntarse** no exige cuenta de Riot vinculada; si la hay, su Riot ID sale junto al nombre. Un jugador solo puede estar en una partida sin empezar por servidor.
- **Salir** se puede hasta que empieza. Si las inscripciones estaban cerradas o los equipos hechos, la partida se reabre y los equipos se borran.
- **Cerrar con huecos:** si faltan jugadores pero son pares, el bot pregunta y cierra con un formato menor (8 apuntados a un 5 vs 5 juegan un 4 vs 4). Reabrir recupera el formato original. Con número impar o menos de 2 no se cierra.
- **Equipos:** `TeamStrategy.split(jugadores, tamaño, azar)` en `domain/teams/strategy.ts`. Hoy solo existe `random` (barajado Fisher-Yates). Cada jugador llega con su clasificación guardada, así que un reparto equilibrado será otra estrategia, sin tocar el servicio. El servicio valida el reparto antes de guardarlo y apunta qué estrategia se usó.
- **Mensaje de la partida:** uno por partida, guardado en `matches.channel_id/message_id`. Se redibuja entero desde la base de datos en cada cambio, así que un reinicio del bot no pierde nada: los botones llevan `partida:<acción>:<id>` y siguen funcionando. `/partida ver` lo vuelve a publicar y deja el antiguo sin botones.
- **Confirmaciones:** cancelar y cerrar con huecos preguntan antes en un mensaje privado. Cancelar queda en `audit_log`.

## Resultados y estadísticas

```
in_progress ──un jugador indica el ganador──▶ awaiting_result ──confirma el otro equipo──▶ finished
     ▲                                              │
     └──────────── alguien no está de acuerdo ──────┘
```

- **Por qué a mano:** `match-v5` no devuelve las partidas personalizadas, así que el resultado no se puede leer de Riot.
- **Cuándo vale:** cuando lo ha confirmado al menos un jugador de cada equipo. Quien lo indica ya cuenta como confirmación de su equipo. Un compañero no basta.
- **Desacuerdo:** «No es correcto» descarta la propuesta, la partida vuelve a «en juego» y el mensaje dice quién discrepa. Se puede volver a indicar.
- **Administradores** (permiso «Gestionar servidor»): si no juegan la partida, su confirmación la termina; si juegan, votan como cualquiera. Con `/admin resultado` fijan o corrigen un resultado y con `/admin anular` anulan una partida en cualquier estado. Las dos piden confirmación y motivo, y quedan en `audit_log` con el antes y el después. `/admin registro` lo enseña.
- **Sin duplicados:** una sola propuesta pendiente por partida (índice único), una confirmación por jugador (clave primaria) y el paso a `finished` es un `UPDATE` condicionado al estado. Un clic tardío recibe «ya no se puede» y el mensaje actualizado.
- **Estadísticas:** `StatsService` cuenta solo partidas `finished` con ganador, por servidor. Corregir un resultado o anular una partida cambia las cifras al instante, sin recalcular nada. Corregir conserva `finished_at`, así que el historial no cambia de orden.
- **Ranking:** por victorias (por defecto), por porcentaje (mínimo 3 partidas) o por partidas jugadas. Es un recuento de victorias de las partidas del bot, no una puntuación de habilidad: no usa datos de Riot ni calcula elo.
- **Separación:** `/perfil` enseña dos bloques que no se mezclan, «League of Legends» (lo que dice Riot: nivel, clasificación y maestría) y «Comunidad» (lo del bot).
- **Detalle** (`domain/stats/insights.ts`, funciones puras sobre las partidas terminadas del servidor): resultados por lado y por formato, mejor y peor racha, últimos 30 días, compañeros y rivales (`relations`: mejor dúo, con quien más juega, bestia negra y víctima, con un mínimo de 2 partidas juntos o enfrentados), cara a cara (`versus`), tabla de jugadores con racha en curso (`playerTable`, de ahí sale el ranking) y cifras del servidor (`guildInsights`: lados, formatos, duración, actividad y récords). Siguen siendo recuentos de las partidas del bot: nada de esto usa datos de Riot ni puntúa la habilidad.
- **Duración:** va de `started_at` al resultado confirmado (`finished_at`), no al final real de la partida de LoL. Solo cuenta entre 1 y 180 minutos: si el resultado se confirma al día siguiente, esa partida no tiene duración y no entra en la media.
- **Rendimiento:** cada consulta de detalle lee todas las participaciones terminadas del servidor (una fila por jugador y partida) y calcula en memoria. Con miles de partidas sigue siendo una consulta indexada y un recorrido; si un servidor llegara a decenas de miles, habría que guardar agregados.

## Imágenes de los mensajes

- **Solo enlaces:** `riot/assets.ts` construye direcciones y Discord carga la imagen. El bot no descarga, no guarda y no adjunta nada, así que no gasta red ni disco y un CDN caído no rompe ningún comando: el mensaje sale sin esa imagen.
- **Fuentes:** Data Dragon (oficial de Riot) para ilustraciones de campeón (`cdn/img/champion/splash/<Id>_0.jpg`, sin versión), iconos de perfil y minimapas (`map11` Grieta, `map12` Abismo; con `STATIC_ART_VERSION`, porque las versiones viejas siguen publicadas). Community Dragon (comunidad) solo para los emblemas de rango (`rcp-fe-lol-shared-components/global/default/<rango>.png`, 500×500, los diez rangos y `unranked`). Comprobado el 14/12/2026: los 11 emblemas, los 2 mapas y 30 ilustraciones responden 200.
- **Identificadores:** la maestría da la clave numérica del campeón; `DataDragon.champions()` la convierte en `{ id, name }` (`id` es el de las imágenes: «TahmKench», «MonkeyKing»). `championSplashUrl` solo acepta letras y cifras, así que nada que venga de fuera puede cambiar la ruta.
- **Color y emblema:** `bestRank` elige la clasificación más alta entre Solo/Dúo y Flexible (a igualdad, Solo/Dúo) y `TIER_COLORS` da el color del borde. Solo se usa en el perfil propio de cada cuenta: no ordena ni compara jugadores.
- **Discord:** `discord/avatars.ts` (`avatarOf`, `avatarById`, `guildIcon`, `botAvatar`) nunca lanza: sin usuario, sin icono o con Discord fallando devuelve `null`. El ranking pide a Discord el avatar de quien va primero (una llamada, solo en la primera página).
- **Dónde va cada una:** tabla en el README. Las vistas siguen siendo funciones puras: reciben la dirección ya resuelta. `tests/assets.test.ts` (11 pruebas).

## Bot público y unión con NEXUS

- **Público:** cualquiera puede añadir Nexus-R a su servidor con `/invitar`, el botón de `/ayuda` o el de NEXUS. El enlace (`discord/invite.ts`) pide solo ver canales, enviar mensajes e insertar enlaces, y fuerza la instalación en un servidor.
- **Comandos globales y solo de servidor:** `commandPayload` publica todos con `contexts: [Guild]` e `integration_types: [GuildInstall]`. No aparecen en mensajes directos ni como aplicación personal: todo lo que hace el bot pertenece a un servidor.
- **Que los servidores vean los comandos nuevos** (`discord/refresh-guilds.ts`): Discord publica los comandos globales al momento, pero cada Discord abierto guarda la lista de cada servidor y no la vuelve a pedir hasta reiniciarse. El 14/12/2026 el dueño no veía `/versus` ni `/estadisticas` aunque Discord los daba por publicados y sin restricciones. Cuando cambian los comandos *propios* de un servidor, Discord sí avisa a quienes lo tienen abierto y vuelven a pedir la lista entera. Por eso `npm run comandos`, si la publicación cambia algo (`commandsChanged`: compara id y versión de cada comando antes y después), crea en cada servidor el comando temporal `/actualizando` y lo borra a los 4 s (`refreshGuilds`, cinco servidores a la vez; solo toca su comando, nunca otros del servidor; si uno falla, sigue con los demás). Comprobado en real ese día: aparecieron sin reiniciar. No está documentado por Discord: si deja de servir, lo seguro es reiniciar Discord. Un comando no hace falta para que el bot funcione en todos los servidores a la vez: es un solo programa.
- **Aislamiento entre servidores:** toda consulta de partidas, ranking e historial filtra por `guild_id`; la numeración es por servidor. Lo único global es el jugador y su cuenta de Riot. `tests/public.test.ts` lo comprueba con dos servidores a la vez.
- **API local** (`api/`): `GET http://127.0.0.1:47914/v1/resumen` (`LOCAL_API_PORT`; 0 la apaga). Solo escucha en 127.0.0.1, rechaza cualquier `Host` que no sea local, no da CORS y solo admite GET. Devuelve el estado del bot, recuentos, los servidores donde está y las últimas partidas (número, formato, estado, cuántos jugadores y cuánto duró), más el bloque `detalle` de las partidas terminadas (victorias por lado, formatos, duración media, partidas por día de los últimos 14 días y cuántos jugadores distintos ha habido en 30 días). Añadir campos no cambia `version`: NEXUS trata como opcional todo lo posterior a la versión 1. **Nunca datos de jugadores.** Si el puerto está ocupado, el bot arranca sin ella. NEXUS la lee desde su servidor (`/__nexus/bot/v1/resumen`), igual que la de Bunker Diario.
- **Riot:** con el bot abierto al público, Riot exige una **clave de producción**; la personal es solo para el desarrollador o una comunidad privada pequeña (ver DESPLIEGUE.md).

## Estabilidad

- **Estado en la base de datos, no en memoria.** Tras un reinicio los botones de los mensajes antiguos siguen valiendo. Lo único que vive en memoria son las confirmaciones de `/admin` (5 minutos) y la marca de «ya estoy comprobando tu icono»: perderlas solo obliga a repetir el comando.
- **Códigos de salida:** 0 parada pedida, 1 fallo inesperado (quien lo vigila lo reinicia), 2 hay que arreglar algo antes (`.env`, token, migraciones, otro bot en marcha: no se reinicia).
- **Un solo bot por base de datos** (`db/instance-lock.ts`): una transacción exclusiva sobre `bot.sqlite.lock` que el sistema operativo suelta si el proceso muere. El módulo guarda la conexión en una lista propia: sin eso, Node la recogía como basura a los pocos segundos y el bloqueo se soltaba solo (visto al probarlo con dos procesos reales; con las dos conexiones en el mismo proceso no se notaba).
- **Copias** (`db/backup.ts`): `VACUUM INTO` a un archivo `.parcial`, `PRAGMA quick_check` sobre la copia y renombrado. Diaria (se mira cada hora) y antes de migrar una base de datos con datos; si esa copia falla, no se migra.
- **Errores:** el router atrapa cualquier error de un comando o botón y responde «Algo ha fallado». Si Discord no acepta la respuesta a un botón de partida (interacción caducada), el cambio ya está guardado y el mensaje se redibuja por `LobbyMessenger`. Una excepción sin capturar cierra el bot con orden para que se reinicie limpio.
- **Riot:** los fallos se apuntan con el nombre del servicio, nunca con el Riot ID ni el PUUID. La clave caducada se avisa una vez cada diez minutos.
- **Límites de Discord:** las listas largas se cortan antes de los 4096 caracteres de un embed (15 partidas en `/partida lista`, 10 por página en ranking e historial).
- **Pruebas de la Fase 5** (`tests/stability.test.ts`, `tests/backup.test.ts`): tres paseos al azar de unas 1200 interacciones con varios usuarios a la vez, comprobando tras cada tanda las invariantes directamente en las tablas (nadie apuntado dos veces, equipos iguales, una sola propuesta pendiente, numeración sin huecos, estadísticas que cuadran con un recuento a mano); 400 partidas de 5 vs 5 con ranking, historial y perfil en pocos milisegundos; caída y rearranque sobre un archivo real a mitad de una partida.

Guía de despliegue: [DESPLIEGUE.md](DESPLIEGUE.md).

## Vinculación de cuentas

1. `/vincular riot_id:Nombre#TAG` → `account-v1` devuelve el PUUID.
2. El bot detecta la región (`account-v1 region/by-game/lol`), lee el icono actual (`summoner-v4`) y pide otro distinto de entre los básicos (0–28).
3. El jugador se pone ese icono y pulsa **Ya lo he cambiado**.
4. El bot vuelve a leer el icono. Si coincide, guarda el vínculo y la clasificación (`league-v4`) en una transacción.
5. Si Riot todavía enseña el icono anterior, el bot espera y vuelve a mirar él solo (`confirmLinkWaiting`: 10 consultas en 90 segundos, cada vez más espaciadas) y el mensaje cambia a «Comprobando…» sin botones.

Riot tarda en reflejar un cambio de icono: en la prueba real del 14/12/2026 tardó entre medio minuto y minuto y medio, y `revisionDate` no cambió al cambiar el icono, así que no sirve para detectarlo. La respuesta de `summoner-v4` no viene de caché (`no-store`): el retraso es del propio servicio.

Por qué así: el inicio de sesión de Riot (RSO) solo se concede a productos con clave de producción. El reto del icono usa únicamente datos oficiales y solo lo puede superar quien controla la cuenta.

Concurrencia: tras cada llamada a Riot el estado pudo cambiar, así que la confirmación lo vuelve a comprobar dentro de la transacción, y los índices únicos son la última barrera. Dos clics seguidos, o dos usuarios reclamando la misma cuenta, acaban en un solo vínculo.

## API de Riot: lo que hay y lo que no

Verificado en la documentación oficial el 14/12/2026.

| Tema | Situación |
|---|---|
| Claves | Desarrollo: caduca cada 24 h. **Personal**: para «una comunidad privada pequeña», sin caducidad indicada, sin API de torneos. Producción: requiere aprobación |
| Límites | 20 peticiones/segundo y 100 cada 2 minutos por región. El cliente espera su turno y obedece `Retry-After` |
| Riot ID → PUUID | `account-v1` (hosts `americas`, `asia`, `europe`) |
| Icono y nivel | `summoner-v4 by-puuid` (ya no existen `summonerId` ni `accountId`) |
| Clasificación | `league-v4 entries/by-puuid` |
| Maestría | `champion-mastery-v4 champion-masteries/by-puuid/{puuid}/top?count=3` (probado con la clave real el 14/12/2026). Devuelve la clave numérica del campeón; el nombre en español sale de Data Dragon (`champion.json`), sin clave |
| Partidas | `match-v5` por PUUID. **Las partidas personalizadas no aparecen**: por eso los resultados se confirmarán a mano |
| Códigos de torneo | Darían resultados automáticos, pero piden clave de producción y las normas de torneo exigen 20 participantes |
| RSO | Solo con clave de producción |

Políticas que nos afectan:

- Todo producto debe registrarse en el portal, aunque sea privado y gratuito.
- Hay que mostrar el aviso legal de Riot (está en `/ayuda`).
- Riot prohíbe «alternativas a los sistemas oficiales de clasificación», incluidas calculadoras de MMR o ELO. El historial de victorias propio no usa datos de Riot, pero **antes de construir un elo interno hay que consultarlo con Riot**.
- El historial de partidas personalizadas de un jugador no se puede mostrar en público sin su consentimiento. No nos afecta: nuestros datos vienen de lo que se registra en Discord, no de la API.

## Plan por fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Planificación | Hecha |
| 2 | Base del bot, base de datos, vinculación | Hecha y probada en un servidor real (14/12/2026) |
| 3 | Crear partida, inscripción con botones, cierre, sorteo de equipos | Hecha y probada en un servidor real (14/12/2026) |
| 4 | Resultado con confirmación, estadísticas en `/perfil`, `/historial`, `/ranking`, `/admin` con registro | Hecha y probada en un servidor real (14/12/2026) |
| 5 | Pruebas de carga y estabilidad, copias automáticas, vigía y guía de despliegue | Hecha. El vigía está probado en Windows; los pasos de Linux y el arranque automático, no |
| — | Bot público (Nexus-R), unión con NEXUS y estadísticas detalladas (`/versus`, `/estadisticas`, perfil con nivel y maestría) | Hecha el 14/12/2026. Lo nuevo de Discord está probado con pruebas automáticas, no a mano en un servidor |

| — | Imágenes en los mensajes: emblema y color de rango, ilustración del campeón principal, minimapas, avatares e iconos | Hecha el 14/12/2026. Las direcciones están comprobadas en vivo; cómo queda en Discord no se ha visto a mano |

Preparado para después (sin construir): temporadas, torneos, elo interno, MVP, estadísticas por campeón, equilibrio automático de equipos (la interfaz `TeamStrategy` ya existe).
