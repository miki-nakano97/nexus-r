# Tener el bot encendido siempre

El bot solo responde mientras su programa está en marcha. Esta guía compara dónde tenerlo, explica cómo dejarlo encendido en cada caso y qué hacer cuando algo va mal.

## Antes de nada: la clave de Riot

La clave de desarrollo caduca cada 24 horas. Para un bot encendido de continuo hace falta la **clave personal**:

1. Entra en <https://developer.riotgames.com/> y pulsa **Register Product → Personal API Key**.
2. Describe el bot: uso privado para una comunidad pequeña, vincula cuentas con el reto del icono y muestra la clasificación. Riot exige registrar todo producto que use su API, aunque sea privado y gratuito.
3. Cuando te la concedan, ponla en `RIOT_API_KEY` del archivo `.env` y reinicia el bot.

**Bot público: hace falta la clave de producción.** Nexus-R es público (cualquiera puede añadirlo a su servidor), y la política de Riot (<https://developer.riotgames.com/docs/portal>, leída el 14/12/2026) no permite ofrecer un producto al público con una clave personal ni de desarrollo, ni siquiera mientras se espera la de producción. La personal vale para ti y una comunidad privada pequeña. Para abrirlo de verdad:

1. **Register Product → Production API Key.** Riot suele pedir un prototipo que funcione y una web terminada que explique el producto.
2. Mientras no la tengas, hay dos formas de cumplir: pasar el enlace de invitación solo a tu comunidad, o arrancar el bot sin `RIOT_API_KEY` (partidas, resultados, ranking e historial funcionan igual; solo se apagan `/vincular` y la clasificación de `/perfil`).

Mientras la clave esté caducada, las partidas, los resultados, el ranking y el historial siguen funcionando: no dependen de Riot. Solo fallan `/vincular` y la actualización de la clasificación en `/perfil`, y en el registro del bot aparece `Riot rechaza la clave de la API`.

## Bot público: lo que cambia

- **Invitación:** `/invitar`, el botón de `/ayuda` y NEXUS (*Ruleta LoL → Nexus-R en Discord*) dan el mismo enlace. Quien lo use necesita el permiso «Gestionar servidor» en su servidor.
- **Portal de Discord** (<https://discord.com/developers/applications> → tu aplicación): en *Bot*, «Public Bot» debe estar activado (lo está). En *Installation* conviene que el enlace por defecto instale en servidores con los ámbitos `bot` y `applications.commands` y los permisos *View Channels*, *Send Messages* y *Embed Links*: es el que usa el botón «Añadir aplicación» del perfil del bot. Hoy ese enlace solo pide `applications.commands`: quien lo use tendrá los comandos, pero el bot no entrará en el servidor y no podrá actualizar los mensajes de las partidas.
- **Comandos:** `npm run comandos` los publica para todos los servidores y, si algo ha cambiado, avisa a cada uno para que recargue la lista. `npm run comandos:servidor` los pone solo en el de pruebas.
- **Encendido:** un bot público que se apaga con tu PC deja sin servicio a todos los servidores. Cuando haya servidores de otras personas, pásalo a un servidor alquilado (Opción B).
- **Crecimiento:** Discord pide verificar la aplicación cuando un bot llega a muchos servidores (el límite habitual es 100; compruébalo en el portal, en *App Verification*).
- **Datos de otras personas:** el bot guarda IDs de Discord, nombres visibles y cuentas de Riot vinculadas de gente de otros servidores. `/desvincular` separa la cuenta de Riot. Si el bot crece, publica una política de privacidad que lo explique.

## Dónde tenerlo

| Opción | Coste | Encendido | Dificultad |
|---|---|---|---|
| **Tu PC con Windows** | Nada | Solo con el PC encendido y tu sesión iniciada | La más fácil: un script ya hecho |
| **Servidor alquilado (VPS con Linux)** | Unos euros al mes | Siempre | Hay que manejarse con una terminal |
| **Mini PC o Raspberry Pi en casa** | Pago único | Siempre, mientras tengas luz e internet | Como el servidor alquilado |

No sirven las plataformas gratuitas que «duermen» la aplicación cuando no recibe visitas ni las de funciones sueltas: el bot necesita una conexión permanente con Discord y un disco que conserve el archivo de la base de datos.

Recomendación: empezar en tu PC. Cuando la comunidad lo use a diario y moleste que se apague con el ordenador, pasar a un servidor alquilado. Mudarse es copiar la carpeta y el archivo de datos (ver «Mudar el bot a otra máquina»).

## Opción A: tu PC con Windows

Probado en este proyecto (Windows 11, Node 26).

**Dejarlo siempre encendido.** Un solo comando, sin permisos de administrador:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
```

Crea una tarea programada de tu usuario («Nexus-R bot de Discord») que lanza el vigía sin ventana:

- al iniciar sesión en Windows;
- y cada 5 minutos, por si ha muerto. Si sigue vivo, Windows no lanza otro.

Desde ese momento el bot no depende de ninguna ventana ni de ningún programa abierto. El vigía (`scripts\mantener-encendido.ps1`) arranca el bot y, si se cae, lo reinicia solo: espera 5 segundos, luego 10, 20, 40… hasta 5 minutos. Mientras vive, pide a Windows que no suspenda el PC por inactividad (como hace un reproductor de vídeo: no cambia ningún ajuste, y la pantalla sí puede apagarse). Solo puede haber un vigía a la vez.

| Para | Comando (mismo script) |
|---|---|
| Ver cómo está | `-Estado` |
| Reiniciarlo tras actualizar el código | `-Reiniciar` |
| Pararlo hasta nuevo aviso | `-Parar` (se vuelve a activar ejecutándolo sin parámetros) |
| Deshacerlo todo | `-Quitar` |

Todo lo que escribe el bot queda en `data\logs\bot-AAAA-MM-DD.log` (se conservan 14 días).

Comprobado el 14/12/2026 en este proyecto: se mató el proceso del bot (volvió a los 7 segundos), se mataron el vigía y el bot a la vez (Windows los levantó en la siguiente comprobación, antes de 5 minutos) y se lanzó un segundo vigía a mano (salió sin hacer nada). No se ha probado un reinicio completo de Windows.

**Lo que esto no cubre.** El bot sigue apagándose si apagas el PC, lo suspendes a mano, cierras tu sesión de Windows o se va la luz o internet (al volver se reconecta solo). Tras un reinicio de Windows, el bot no arranca hasta que inicias sesión. Si eso no basta, hace falta un servidor (Opción B).

**Solo el vigía, en una ventana.** Para pruebas: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\mantener-encendido.ps1`. Se para con Ctrl+C. Con `-PermitirSuspension` no impide que el PC se suspenda.

## Opción B: servidor con Linux

No probado en este proyecto: son los pasos habituales para un programa de Node con systemd. El código no tiene nada específico de Windows.

1. Instala **Node.js 24 o superior** (desde <https://nodejs.org/> o con el gestor de versiones que prefieras). En una Raspberry Pi hace falta un sistema de 64 bits.
2. Copia la carpeta del proyecto al servidor, por ejemplo a `/opt/bot-lol-discord`, **sin** `node_modules`, `.env` ni `data/`.
3. Dentro de la carpeta, instala las dependencias: `npm ci --omit=dev`.
4. Crea el archivo `.env` a partir de `.env.example` y protégelo: `chmod 600 .env`.
5. Si vienes de otra máquina, trae tus datos (ver «Mudar el bot a otra máquina»).
6. Publica los comandos una vez: `npm run comandos` (ya publicados si solo te mudas: son de la aplicación, no de la máquina).
7. Crea un usuario sin privilegios para el bot y hazlo dueño de la carpeta.
8. Crea `/etc/systemd/system/bot-lol.service`:

```ini
[Unit]
Description=Bot LoL de Discord
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=botlol
WorkingDirectory=/opt/bot-lol-discord
ExecStart=/usr/bin/node --env-file-if-exists=.env src/index.ts
Restart=on-failure
RestartSec=5
# El código 2 significa «hay que arreglar algo antes»: reiniciar no serviría de nada.
RestartPreventExitStatus=2
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

9. Actívalo: `sudo systemctl enable --now bot-lol`.

Comprueba la ruta de `node` con `which node` y cámbiala en `ExecStart` si es otra. El registro se lee con `journalctl -u bot-lol -f`, y el estado con `systemctl status bot-lol`.

## Copias de seguridad

Todo lo que el bot recuerda está en `data/bot.sqlite`. El bot hace copias él solo:

- **Cada día**, al arrancar y mientras está encendido, si la última copia tiene más de 24 horas.
- **Antes de cada cambio de esquema** (una versión nueva del bot con migraciones). Si esa copia falla, el bot no migra ni arranca.

Las copias van a `data/copias/copia-AAAAMMDD-HHMMSS.sqlite` (hora UTC) y se conservan las 14 últimas. Cada una es una base de datos completa y comprobada.

Por defecto están en el mismo disco que el original. Para que sobrevivan a un disco roto, apunta `BACKUP_DIR` en `.env` a otra unidad o a una carpeta sincronizada con la nube; `BACKUP_KEEP` cambia cuántas se guardan. La base de datos en uso (`DATABASE_PATH`), en cambio, no debe estar en una carpeta sincronizada: los programas de sincronización pueden bloquear o dañar un archivo que se escribe continuamente.

**Restaurar una copia:**

1. Para el bot.
2. Aparta `data/bot.sqlite` y, si existen, `data/bot.sqlite-wal` y `data/bot.sqlite-shm` (renómbralos, no los borres todavía).
3. Copia la copia elegida a `data/bot.sqlite`.
4. Arranca el bot. Si la copia es de una versión anterior, aplicará las migraciones que falten.

## Mudar el bot a otra máquina

1. Para el bot en la máquina antigua. Nunca debe haber dos encendidos con el mismo token: los dos responderían a cada comando. En una misma máquina el bot lo impide; entre dos máquinas tienes que cuidarlo tú.
2. Copia a la nueva la carpeta del proyecto, tu `.env` y la copia más reciente de `data/copias/` como `data/bot.sqlite`.
3. Sigue los pasos de la opción elegida. Los comandos ya publicados en Discord siguen valiendo.

## Actualizar el bot

1. Para el bot.
2. Sustituye el código por la versión nueva.
3. `npm ci` (en un servidor, `npm ci --omit=dev`).
4. `npm run comandos`, por si ha cambiado algún comando.
5. Arranca. Las migraciones se aplican solas, con una copia de seguridad antes.

## Cuando algo va mal

| Lo que ves | Causa probable | Qué hacer |
|---|---|---|
| En Discord: «La aplicación no ha respondido» | El bot está apagado o sin internet | Mira su ventana o el registro del día en `data\logs`. Con el vigía se reinicia solo |
| El vigía dice «Ya hay otro bot en marcha» | Hay otra ventana con el bot abierto | Cierra la otra. Solo puede haber uno |
| `/vincular` responde que la clave ha caducado | Clave de Riot de desarrollo, que dura 24 horas | Renueva `RIOT_API_KEY` en `.env` y reinicia. A la larga, pide la clave personal |
| Los comandos no aparecen o salen los antiguos | No se han publicado tras un cambio | `npm run comandos` |
| Están publicados pero alguien sigue sin ver los nuevos | Su Discord guarda la lista antigua del servidor | `npm run comandos:avisar` (avisa a todos los servidores); si aun así no salen, que reinicie Discord (Ctrl+R en el PC; cerrar del todo la app en el móvil) |
| El mensaje de una partida no se actualiza | Se borró el mensaje, o el bot ya no ve ese canal | `/partida ver` lo publica de nuevo. Revisa los permisos del bot en el canal |
| El bot no arranca: «Configuración incompleta» | Falta o sobra algo en `.env` | El mensaje dice qué variable. Compárala con `.env.example` |
| El bot no arranca: «La migración … ha cambiado» | Se editó una migración ya aplicada | Recupera el archivo original de `migrations/`. Nunca se editan: se crea una nueva |
| Un resultado está mal apuntado | Error al indicarlo | `/admin resultado` lo corrige y queda en `/admin registro` |
| Alguien ha visto el token del bot | — | Portal de desarrolladores de Discord → Bot → **Reset Token**, ponlo en `.env` y reinicia |

## Qué hace el bot por sí solo

- **Se reconecta** a Discord tras un corte de red (lo hace discord.js) y lo apunta en el registro.
- **No se queda a medias:** cada cambio es una transacción. Si se apaga de golpe, al volver está todo como en el último cambio completo, y los botones de los mensajes antiguos siguen funcionando porque el estado vive en la base de datos.
- **Un error en un comando no lo tumba:** responde «Algo ha fallado», lo apunta y sigue.
- **Ante un error inesperado grave se cierra con orden**, y el vigía o systemd lo vuelven a arrancar limpio.
- **Avisa en el registro** cuando Riot rechaza la clave o no responde.
- **Solo uno a la vez** por base de datos.
- **Copias de seguridad** diarias y antes de migrar.

## Seguridad

- `.env` contiene el token de Discord y la clave de Riot. No lo compartas, no lo subas a ningún sitio y, en Linux, déjalo con permisos `600`.
- El bot solo pide el intent `Guilds` y los permisos *View Channels*, *Send Messages* y *Embed Links*. No lee los mensajes del servidor.
- Los registros no contienen el token ni la clave. Sí contienen IDs de Discord de quienes usan el bot.
- Si el token se ha pegado alguna vez en un chat o en una captura, cámbialo con **Reset Token**.
