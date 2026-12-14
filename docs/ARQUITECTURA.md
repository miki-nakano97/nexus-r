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
migrations/            SQL numerado (0001_base.sql…)
src/
  index.ts             arranque: configuración → app → conexión a Discord
  app.ts               monta el contexto (base de datos, Riot, servicios, comandos)
  logger.ts
  config/env.ts        variables de entorno validadas con zod
  db/
    database.ts        conexión SQLite (node:sqlite), transaction()
    migrate.ts         aplica y verifica migraciones
  audit/audit-log.ts   historial de modificaciones
  riot/
    routing.ts         plataformas, regiones y lectura del Riot ID
    rate-limiter.ts    ventanas deslizantes (20/s y 100/2 min por host)
    client.ts          endpoints oficiales, reintentos, errores tipados
    ddragon.ts         imágenes públicas (iconos)
  domain/
    players/           PlayerRepository (SQL) y LinkingService (reglas)
  discord/
    bot.ts             cliente de discord.js (solo el intent Guilds)
    router.ts          reparte interacciones y atrapa errores
    types.ts           contratos Command, ButtonHandler, AppContext
    ui.ts              colores, formato y textos comunes
    commands/          un archivo por comando + index.ts (registro)
    views/             datos → embeds y botones (funciones puras)
    register-commands.ts
tests/                 node:test; base de datos en memoria, Riot y Discord simulados
```

### Cómo añadir cosas

- **Un comando:** archivo nuevo en `discord/commands/`, apuntarlo en `commands/index.ts`, `npm run comandos`.
- **Un botón:** customId `ámbito:acción[:dato]` y un `ButtonHandler` con ese ámbito en `commands/index.ts`.
- **Una tabla:** migración nueva + su repositorio en `domain/<área>/`.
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

### Previsto

| Fase | Tablas | Notas |
|---|---|---|
| 3 | `guilds`, `matches`, `match_participants` | Partida con número por servidor, estado, formato y mensaje de Discord; columnas `season` y `mode` vacías para el futuro |
| 4 | `result_proposals`, `result_votes` | Una propuesta pendiente por partida, un voto por jugador; el ganador se escribe una sola vez |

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
| 2 | Base del bot, base de datos, vinculación | Hecha. Falta probarla en un servidor real con credenciales |
| 3 | Crear partida, inscripción con botones, cierre, sorteo de equipos | Pendiente |
| 4 | Propuesta y votación de resultados, estadísticas en `/perfil`, `/historial`, `/ranking`, comandos de administración | Pendiente |
| 5 | Pruebas de carga y estabilidad, guía de despliegue 24/7 | Pendiente |

Preparado para después (sin construir): temporadas, torneos, elo interno, MVP, estadísticas por campeón, equilibrio automático de equipos (interfaz de estrategia de reparto en la Fase 3).
