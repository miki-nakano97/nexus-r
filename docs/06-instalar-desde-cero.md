# 6. Instalar desde cero

[English](en/06-install-from-scratch.md) · **Español**

Para un PC con Windows 10 u 11 que no tiene nada. Cada pieza se instala por separado y puedes quedarte solo con la que quieras.

## Antes de empezar

| Qué | Para qué | De dónde |
|---|---|---|
| Git | Bajar este repositorio | <https://git-scm.com> |
| Node.js 24 o superior | La web (le basta la 22.13) y el bot (necesita la 24) | <https://nodejs.org> |
| .NET Framework 4 | Compilar Bunker Diario | Ya viene con Windows |

Baja el repositorio:

```powershell
git clone https://github.com/miki-nakano97/nexus-r.git
```

> **Importante:** no trabajes dentro de una carpeta sincronizada con OneDrive, Dropbox o similar. La web y el bot escriben en su base de datos de continuo y la sincronización puede dañarla o dejar archivos «solo en la nube».

## A. NEXUS-R, la web

Desde la carpeta `nexus-r`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\instalar-nexus.ps1
```

El instalador comprueba Node, instala las dependencias, crea el acceso directo **NEXUS-R** en el escritorio y hace el primer arranque. A partir de ahí se abre con ese acceso directo.

La primera vez:

1. Se abre `http://127.0.0.1:5173` con la bienvenida. Pon tu nombre.
2. Sale la guía de 10 pasos, que te lleva a cada sección y te dice dónde poner tus datos. Se puede volver a abrir con «?».
3. Para Steam: **Conexiones** → pega tu clave de la API web de Steam. Se guarda cifrada en tu PC.

Tus datos quedan en `nexus-r\.wrangler\state` y la clave de cifrado en `nexus-r\.dev.vars`. Esas dos cosas son las que hay que cuidar; ver [Datos, copias y secretos](07-datos-copias-y-secretos.md).

## B. Nexus-R, el bot

Solo si quieres tu propio bot. Para **usar** el Nexus-R que ya existe no hay que instalar nada: se invita a un servidor desde la pestaña *Ruleta LoL → Nexus-R* de la web o con `/invitar`.

Desde la carpeta `bot-discord`:

```powershell
npm ci
```

```powershell
Copy-Item .env.example .env
```

Rellena `.env` (cada línea del archivo explica de dónde sale su valor):

| Variable | Qué es |
|---|---|
| `DISCORD_TOKEN` | El token de tu aplicación de Discord (pestaña *Bot* del portal de desarrolladores) |
| `DISCORD_CLIENT_ID` | El Application ID |
| `DISCORD_GUILD_ID` | Opcional: tu servidor de pruebas |
| `RIOT_API_KEY` | Tu clave de la API de Riot. Vacía, el bot arranca pero `/vincular` queda desactivado |

Publica los comandos y arráncalo:

```powershell
npm run comandos
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
```

Cómo crear la aplicación de Discord y pedir la clave de Riot, paso a paso: [README del bot](../bot-discord/README.md). Para dejarlo encendido siempre: [DESPLIEGUE](../bot-discord/docs/DESPLIEGUE.md).

## C. Bunker Diario

Desde la carpeta `bunker-diario`, doble clic en `instalar.bat`. Compila el programa, lo añade al arranque de Windows y lo deja en la bandeja del sistema. La primera vez abre su Guía y te pide crear tu código de emergencia.

> Empieza con pocas tareas y una hora cómoda. Los cambios de configuración se aplican al día siguiente, así que no podrás aflojarlo en el momento.

## Comprobar que las tres se ven

Con las tres en marcha en el mismo PC, abre NEXUS-R:

- **Disciplina** enseña tu día de búnker.
- **Ruleta LoL → Nexus-R** enseña el bot «En línea» con sus cifras.

Si alguna no aparece, la web sigue funcionando: solo falta esa parte.

## Problemas habituales

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| NEXUS-R no abre | Dependencias o compilación dañadas | El acceso directo lo repara solo. Si no, `scripts\abrir-nexus.ps1 -Repair` |
| «Another vinext dev server is already running» | Bloqueo de un arranque anterior | El lanzador lo limpia solo |
| El bot arranca pero `/vincular` no funciona | Falta o ha caducado la clave de Riot | Renovar `RIOT_API_KEY` en `.env` y reiniciar |
| Los comandos nuevos del bot no aparecen | El Discord abierto guarda la lista antigua | `npm run comandos:avisar`, o reiniciar Discord (Ctrl+R) |
| Bunker Diario no arranca | «Control inteligente de aplicaciones» activado | `instalar.bat` lo detecta y explica cómo desactivarlo |
