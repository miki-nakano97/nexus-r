# 7. Datos, copias y secretos

La regla: **en este repositorio hay código y documentación. Los datos y las claves viven solo en el PC.**

## Qué no se sube nunca

| Pieza | Qué | Dónde está en el PC | Por qué no sube |
|---|---|---|---|
| Web | Base de datos y archivos (juegos, anime, historias, fotos) | `nexus-r\.wrangler\state` | Son tus datos |
| Web | Clave con la que se cifra la clave de Steam | `nexus-r\.dev.vars` | Es un secreto |
| Web | Estado del lanzador, móviles emparejados, registros | `nexus-r\.sites-runtime` | Es de esta máquina |
| Bot | Token de Discord y clave de Riot | `bot-discord\.env` | Son secretos |
| Bot | Base de datos y sus copias | `bot-discord\data` | Son datos de las comunidades |
| Búnker | Configuración, estado, registros y fotos | `%LOCALAPPDATA%\BunkerDiario` | Son tus datos |
| Búnker | `BunkerDiario.exe` | Junto al código | Se compila al instalar |
| Todos | `node_modules`, `dist` | En cada carpeta | Se regeneran |

Cada proyecto tiene su `.gitignore` que lo garantiza, y `sincronizar.ps1` vuelve a comprobarlo antes de subir nada.

## Qué se comprobó antes de la primera subida (14/12/2026)

- En **todo el historial** de la web y del bot (no solo en la última versión) se buscaron claves de Riot, tokens de Discord, tokens de GitHub y claves privadas: ninguna.
- Los archivos `.env`, `.dev.vars`, `.wrangler` y `data` no aparecen en ningún commit.
- El código de Bunker Diario no lleva nombres, rutas ni correos.

## Datos personales que sí hay en el historial

El historial de `nexus-r/` nació como proyecto privado de una sola persona y se nota en unos pocos archivos: rutas de carpetas con el nombre de usuario de Windows, un identificador de PlayStation, el identificador de un proyecto privado de alojamiento y notas internas fechadas.

Nada de eso es una clave ni da acceso a nada. Con el repositorio **privado** no importa. Antes de hacerlo **público** hay que decidir qué hacer con ese historial; está explicado en [Abrir al público](08-abrir-al-publico.md).

## Copias de seguridad

### NEXUS-R

- **Qué copia:** la base de datos y los archivos, la clave de cifrado y los datos de Bunker Diario.
- **Cuándo:** al abrir NEXUS si la última copia tiene más de 20 horas, y con el servidor encendido, a los 10 minutos y cada hora.
- **Dónde:** `Documentos\NEXUS-copias\automaticas\<fecha>`. Se conservan las 8 últimas. La carpeta se cambia en *Tus datos*.
- **A mano:** `npm run copia`, o «Hacer una copia ahora» en *Tus datos*.
- **Restaurar:** `scripts\restaurar-copia.ps1`. Lista las copias, pide confirmación, aparta lo actual (no lo borra) y pone la elegida.

La portada avisa si la última copia falló o tiene más de 3 días.

### Bot

- **Cuándo:** una copia al día y otra antes de cada cambio de esquema.
- **Dónde:** `bot-discord\data\copias`, las 14 últimas (`BACKUP_DIR` y `BACKUP_KEEP` en `.env`).
- **Restaurar:** en [DESPLIEGUE](../bot-discord/docs/DESPLIEGUE.md#copias-de-seguridad).

### Bunker Diario

No tiene copias propias: entra en las de NEXUS-R. No se restaura solo; hay que copiar la carpeta a mano.

### Lo que una copia local no cubre

Todas esas copias están en el mismo PC. Si el disco muere, mueren con él. Para protegerte de eso, la carpeta de copias debe estar en otra unidad o sincronizarse fuera. Este repositorio **no** sustituye a esas copias: guarda el código, no los datos.

## Si pierdes algo

| Pierdes | Consecuencia | Arreglo |
|---|---|---|
| `.dev.vars` | La clave de Steam guardada deja de poder leerse | Volver a pegar tu clave de Steam en Conexiones |
| `.wrangler\state` | Todos los datos de la web | Restaurar una copia |
| `.env` del bot | El bot no arranca | Generar otro token en Discord y volver a poner la clave de Riot |
| `data\bot.sqlite` | Partidas, ranking y vinculaciones | Restaurar una copia |
| El código | Nada grave | Volver a clonar este repositorio |

## Si una clave se filtra

1. **Token de Discord:** portal de desarrolladores → tu aplicación → *Bot* → *Reset Token*. El anterior deja de valer al instante.
2. **Clave de Riot:** regenerarla en el portal de desarrolladores de Riot.
3. **Clave de Steam:** revocarla en la página de claves de la API de Steam y crear otra.
4. Cambiar el valor en el archivo local y reiniciar.

Borrar la clave del código no basta: sigue en el historial de git. Por eso lo primero es siempre invalidarla.
