# NEXUS-R

Portfolio privado de Miki: Gaming (Steam + PlayStation manual), Anime (Kitsu) e Historias (PDF + personajes). Estética negra y roja, textos de la interfaz en español.

Stack: Next 16 sobre Vinext/Vite 8, Cloudflare Workers emulado en local (Miniflare), D1 (`env.DB`), R2 (`env.BUCKET`), autenticación de ChatGPT Sites (cabeceras `oai-authenticated-*`; en local, simulador con la identidad `seedy@sites.test`). Validación con Zod. Sin Tailwind en las pantallas propias: CSS a mano.

## Datos reales: no tocar
- `.wrangler/state/` contiene la base de datos y los archivos reales del usuario (≈600 juegos de Steam, biblioteca de anime, historias). Nunca borrarla, recrearla ni ejecutar SQL destructivo contra ella.
- `.dev.vars` contiene `NEXUS_SECRET` (clave AES-GCM con la que se cifra la clave Web API de Steam guardada en `steam_connections`). No leerla, mostrarla, copiarla a otro sitio ni publicarla. Si se pierde, el usuario tiene que volver a guardar su clave de Steam.
- Antes de un cambio de esquema o de una operación arriesgada, hacer copia de ambos (con el servidor apagado) en `C:\Users\jvila\Documents\NEXUS-copias\<fecha>\`.
- Las pruebas `*-local.mjs` y `launcher-restart.mjs` actúan contra el servidor real y su base de datos. Crean y borran fichas temporales; ejecutarlas solo cuando haga falta.

## Arrancar
- Uso normal: acceso directo `NEXUS-R.lnk` del escritorio → `scripts/abrir-nexus.ps1`. Usa un mutex para evitar dobles arranques, compila si falta `dist/`, aplica las migraciones 0000–0002, prepara el secreto de Steam y arranca `run-framework.mjs dev` en http://127.0.0.1:5173 en segundo plano (PID en `.sites-runtime/server.pid`, registros en `.sites-runtime/server*.log`).
- Sin navegador: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/abrir-nexus.ps1 -NoBrowser`.
- Iniciar sesión en local: `/signin-with-chatgpt?return_to=/`.
- Node: el lanzador prefiere `~/.cache/codex-runtimes/.../node.exe` y, si no existe, usa el `node` del sistema.
- Al abrir la web con la sesión iniciada se lanza sola una sincronización completa con Steam (llamadas reales a la API de Steam con la clave guardada).

## Comprobar
- `npx tsc --noEmit`
- `npm run build`
- Sin servidor: `npm run test:regression` (63), `test:gaming`, `test:anime`, `test:stories`.
- Con servidor: `npm run test:local`, `test:anime-local`, `test:stories-local`, `node tests/upload-local.mjs`.

## Mapa del código
- `app/nexus.tsx`: Archivo y Gaming (componente cliente único; Anime e Historias redirigen a sus rutas).
- `app/lib/`: `model.ts` (esquema `Entry` de `records`), `server.ts` (`authorize`, `readJson`, `HttpError`, `failure`), `assets.ts` (detección del tipo de archivo, propiedad de adjuntos, rangos de bytes), `steam-achievements.ts`, `steam-secret.ts`, `gaming.ts`, `preload.ts`, `scan-library.ts`, `artwork.ts`.
- `app/api/`: `entries`, `files` (subida, GET/HEAD con rangos, DELETE solo si no está referenciado), `steam` (conexión, biblioteca, logros), `steam-art` (proxy de portadas con caché en R2 `steam-art/v1/<appid>`), `anime/catalog`, `anime/library`, `health`.
- `app/anime/`: `model.ts`, `provider.ts` (Kitsu: caché y límite de ritmo), `repository.ts` (toda la persistencia; acciones `save`, `complete`, `group`, `add-season`, `series`, `restore`, `import`, `prefs`, `shelf`, `character`, `delete`), `ui/*`. Usa sus propias tablas `anime_*` (migración 0002).
- `app/stories/`: biblioteca, editor, `reader.tsx` (PDF.js 6.4.299 con recursos en `public/pdfjs`), personajes con transformaciones.
- `components/ui/`: plantilla shadcn sin usar.

## Reglas
- Toda consulta filtra por `user`. Toda escritura pasa por `authorize()`, que comprueba el origen.
- Los logros solo los escribe el servidor: `POST /api/entries` descarta `achievements`.
- Las fichas de anime usan `revision` para la concurrencia optimista (409 si cambió).
- Las migraciones existentes son inmutables: un cambio de esquema necesita una migración nueva y su paso en `abrir-nexus.ps1`.
- No compartir promesas de red pendientes entre peticiones del Worker; solo valores ya resueltos.
- No publicar el sitio. Está registrado como privado (`appgprj_6ad53878ba7081919a3b2315ad0f6508`, en `.openai/hosting.json`; no recrearlo) y nunca se ha desplegado. Publicar exigiría migrar los datos locales y configurar `NEXUS_SECRET` como secreto.
- Pendiente conocido: sin sincronización PSN, sin perfil público, las subidas huérfanas no se limpian solas.
- Revisión visual (25/11/2026, navegador integrado, escritorio y móvil): Archivo, Gaming, Anime e Historias funcionan. Fallos vistos: (1) el worker de PDF.js pasa por Vite en desarrollo, recibe `/@vite/client` y falla ("window is not defined", superposición roja); PDF.js cae a "fake worker" en el hilo principal. (2) Cada carga de página relanza la revisión completa de logros con `force`, que invalida la caché de 6 h (≈610 juegos contra Steam y avisos de límite 429). (3) Cambiar de sección no vuelve arriba. (4) "Últimos registros" lo acaparan los juegos de Steam porque cada sincronización actualiza `updated` de todos. (5) Los títulos largos no se recortan en las tarjetas.
- Documentación por área: `STEAM-CONEXION.md`, `LOGROS-STEAM.md`, `REVISION-LOGROS.md`, `GAMING-*.md`, `CARGA-AUTOMATICA.md`, `ANIME-PORTFOLIO.md`, `HISTORIAS.md`, `REVISION-NEXUS-R.md`.
