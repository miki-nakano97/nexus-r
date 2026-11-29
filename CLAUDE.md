# NEXUS-R

Portfolio privado de Miki: Gaming (Steam + PlayStation manual), Anime (Kitsu), Películas (Wikidata), Historias (PDF + personajes) y Disciplina (datos de Bunker Diario). Estética negra y roja, textos de la interfaz en español.

Stack: Next 16 sobre Vinext 1.4/Vite 8 y React 19.3, Cloudflare Workers emulado en local (Miniflare), D1 (`env.DB`), R2 (`env.BUCKET`), autenticación de ChatGPT Sites (cabeceras `oai-authenticated-*`; en local, simulador con la identidad `seedy@sites.test`). Validación con Zod 4: un `z.record` con claves de un enum exige todas las claves, así que los registros parciales usan `z.partialRecord`, y `z.record` siempre lleva el tipo de la clave. Sin Tailwind en las pantallas propias: CSS a mano.

## Datos reales: no tocar
- `.wrangler/state/` contiene la base de datos y los archivos reales del usuario (≈600 juegos de Steam, biblioteca de anime, historias). Nunca borrarla, recrearla ni ejecutar SQL destructivo contra ella.
- `.dev.vars` contiene `NEXUS_SECRET` (clave AES-GCM con la que se cifra la clave Web API de Steam guardada en `steam_connections`). No leerla, mostrarla, copiarla a otro sitio ni publicarla. Si se pierde, el usuario tiene que volver a guardar su clave de Steam.
- Antes de un cambio de esquema o de una operación arriesgada, hacer copia de ambos (con el servidor apagado) en `C:\Users\jvila\Documents\NEXUS-copias\<fecha>\`.
- Las pruebas `*-local.mjs` y `launcher-restart.mjs` actúan contra el servidor real y su base de datos. Crean y borran fichas temporales; ejecutarlas solo cuando haga falta.

## Arrancar
- Uso normal: acceso directo `NEXUS-R.lnk` del escritorio → `scripts/abrir-nexus.ps1`. Usa un mutex para evitar dobles arranques, compila si falta `dist/`, aplica las migraciones 0000–0005 (de la 0002 a la 0005 son idempotentes y se ejecutan en cada arranque), prepara el secreto de Steam y arranca `run-framework.mjs dev` en http://127.0.0.1:5173 en segundo plano (PID en `.sites-runtime/server.pid`, registros en `.sites-runtime/server*.log`).
- Sin navegador: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/abrir-nexus.ps1 -NoBrowser`.
- Bloqueo huérfano de vinext (29/11/2026): `.vinext/dev/lock.json` guarda el PID del último servidor. Si ese servidor muere sin limpiar y Windows reutiliza el PID para otro proceso (aquel día, `svchost`), vinext responde «Another vinext dev server is already running» y NEXUS no abre. Desde ese día el lanzador lo hace solo (`Clear-StaleVinextLock`): si NEXUS no responde y nada escucha en 5173, borra `lock.json` salvo que su PID siga siendo un `node.exe`, y lo apunta en `.sites-runtime/launcher.log`.
- Iniciar sesión en local: `/signin-with-chatgpt?return_to=/`.
- Node: el lanzador prefiere `~/.cache/codex-runtimes/.../node.exe` y, si no existe, usa el `node` del sistema.
- Al abrir la web con la sesión iniciada se lanza sola una sincronización completa con Steam (llamadas reales a la API de Steam con la clave guardada).
- OneDrive: la carpeta está en OneDrive con archivos a petición.
  - El 26/11/2026 dejó 558 archivos de `node_modules` solo en la nube, con el motor de OneDrive sin responder. El servidor no arrancaba: "Cannot read package config … unknown error" y "El proveedor de archivos de nube no se está ejecutando".
  - Solución: renombrar `node_modules`, `npm ci` y borrar la copia vieja. Si Vite detecta otra copia de React, borrar también `node_modules/.vite` y reiniciar.
  - Para detectarlo, mirar los atributos de los archivos: 0x400000 (RecallOnDataAccess) o 0x1000 (Offline).
  - Ese día `.wrangler/state` seguía entero en local.
  - Desde el 26/11/2026 toda la carpeta está marcada como "Mantener siempre en este dispositivo" (`attrib +P -U … /S /D`). Lo que se cree después también queda marcado.
  - `attrib` no cambia elementos ocultos sin `+H`. Solo `.git` debe estar oculta: no poner `+H` en su contenido.
  - El 27/11/2026 volvió a pasar con la carpeta marcada: 539 archivos de `node_modules`, 72 de `dist` y 2 de `.git` (la rama antigua `evolucion`, ya fusionada en master: "ignoring broken ref") quedaron solo en la nube y el motor de OneDrive no respondía. `.wrangler/state` y el código seguían en local. Se arregló con los mismos pasos más `npm run build`. Tras `npm ci`, el primer arranque dio «Invalid hook call» hasta borrar `node_modules/.vite` con el servidor parado.
  - Para revisarlo: contar los archivos con atributo 0x401000 fuera de `node_modules`. Si aparecen en `.wrangler/state`, no arrancar y avisar.

## Comprobar
- `npx tsc --noEmit`
- `npm run build`
- Sin servidor: `npm run test:regression` (86), `test:gaming` (15), `test:anime` (32), `test:stories` (5), `test:evolution` (39: historial, actividad conjunta, búsqueda, informe, escaparate, insignias, ruleta, color ambiental, Konami, nivel, misiones, galaxia, Recap, crónica y La Forja), `test:discipline` (10: Disciplina y Bunker Diario), `test:movies` (8: catálogo de Wikidata, modelo, cifras, filtros, nivel, insignia y marcado).
- Con servidor: `npm run test:local`, `test:anime-local`, `test:stories-local`, `node tests/upload-local.mjs`. Usan el puerto 5173 fijo. Para no tocar los datos reales, ejecutarlas en un `git worktree` fuera de OneDrive, con su propia `.wrangler/state` vacía (migraciones 0000–0005 con `wrangler d1 execute --local`), el servidor en `--port 5174` y copias de las pruebas con el puerto sustituido. Así se validó la actualización de dependencias del 25/11/2026.
- Dependencias: npm 11 no ejecuta los scripts de instalación de esbuild ni de workerd y aun así todo funciona.
- El 25/11/2026 se pasó a zod 4.6.7 y vinext 1.4.6, lo que obliga a react 19.3.1 y @vitejs/plugin-rsc 0.5.39. Antes se comprobó que los datos reales dan resultados idénticos con los esquemas de zod 3 y de zod 4 (764 validaciones).
- Vinext 1.x ya no acepta `--hostname`: el lanzador usa `--host 127.0.0.1`.
- Para cambiar esquemas o dependencias, repetir esa comparación con los datos exportados desde `/api/entries` y `/api/anime/library`.

## Mapa del código
- `app/nexus.tsx`: componente cliente con las secciones Archivo, Gaming e Informe y los modales (Conexiones, Tus datos, ficha y editor).
  - Cada sección tiene su dirección (`/`, `/?s=game`, `/?s=chronicle`, `/?s=report`; `&f=100` filtra al 100 %) y el botón Atrás funciona.
  - Anime e Historias son rutas propias (`/anime`, `/stories`, con `?tab=read` para abrir el lector).
- Escaparate del 26/11/2026 (`app/showcase.css`, cargado después de `evolution.css`):
  - `home-showcase.tsx`: en Archivo, cifras que cuentan hacia arriba con la cifra final en `aria-label`, "Ahora mismo" (último juego con arte panorámico, anime en curso o el último, última historia) y la vitrina del 100 %;
  - `game-detail.tsx`: ficha de juego con banner, cifras, barra de logros (`role=meter`), horas por semana e historial;
  - `world-nav.tsx`: la misma barra de seis puertas (con Crónica) en Anime e Historias;
  - `global-search.tsx`: además de buscar, es paleta de comandos con Ctrl/⌘+K (`matchActions`; las acciones las define `nexus.tsx`);
  - `lib/spotlight.ts`: la lógica pura del escaparate;
  - `/api/steam-art?variant=hero`: banner `library_hero.jpg` con caché R2 en `steam-art/hero/v1/<appid>`. La portada (`header`) mantiene su clave antigua. `heroCandidates()` cae a la portada si no hay banner.
- Capa de juego del 26/11/2026 (`app/play.css`, cargado después de `showcase.css`). Todo se calcula en el cliente con los datos ya cargados, sin tablas ni rutas nuevas:
  - `lib/badges.ts` y `badges.tsx`: nueve insignias con cinco niveles (Bronce, Plata, Oro, Platino, Leyenda; `tier` -1 es bloqueada). Rejilla al final de Informe (`#badges-title`) y aviso de la siguiente en Archivo (`nextBadge`). Racha y mejor semana salen de `game_activity`, así que empiezan el día en que se instaló el historial;
  - `lib/roulette.ts` y `backlog-roulette.tsx`: "¿A qué juego hoy?" en la colección de Gaming, con cuatro grupos. `spinSequence` nunca repite la misma cara seguida; con movimiento reducido elige al instante;
  - `cinema.tsx`: modo cine a pantalla completa con los juegos al 100 % desde la vitrina. Avanza solo cada 7 s; ←/→, Espacio y Escape (escucha en captura para adelantarse a los atajos globales);
  - `lib/ambient.ts`: `vividColor()` saca el color del arte del juego de "Ahora mismo" (solo URLs del mismo origen, lienzo 48×24) y lo pone en `--ambient`; sin color claro se queda el rojo NEXUS. `sequenceDetector()` es una ventana deslizante: el código Konami (↑↑↓↓←→←→BA) activa o quita el modo arcade (clase `nx-arcade` en `<html>`, guardado en `localStorage` `nexus-arcade`, propio de cada origen);
  - el emblema de la portada se dibuja al cargar (`pathLength=1`) y sigue al ratón con `--mx`/`--my`; todo se desactiva con `prefers-reduced-motion`;
  - la paleta Ctrl/⌘+K tiene las acciones ruleta, modo cine, insignias y modo arcade. `global-search.tsx` ignora sus atajos mientras hay un `.modal`, `.cinema`, `.universe` o `.recap` abiertos.
- Capa cosmos del 26–27/11/2026 (`app/cosmos.css`, cargado después de `play.css`). Tampoco tiene tablas ni rutas nuevas:
  - `lib/level.ts` y `level-view.tsx`: Nivel NEXUS. La XP sale de horas (10), logros verificados (5), juegos al 100 % (250), episodios (15), temporadas terminadas (100), historias (300), personajes (150), transformaciones (75), niveles de insignia (400) y misiones (300). Nivel = ⌊√(XP/40)⌋+1, con rangos de Novato a Mito. Va en la barra lateral (`SidebarLevel`) y en Informe (`#level-title`, con la tabla de la XP);
  - `lib/missions.ts` y `missions.tsx`: tres misiones por semana (lunes a domingo): una de volumen, un reto y una de otro mundo. La semilla sale de la fecha del lunes y cada misión tiene la suya. Los objetivos salen de las 4 semanas anteriores, así que no cambian durante la semana. `missionsCompleted()` cuenta las misiones cumplidas en hasta 104 semanas de historial y guarda en caché las fechas ya leídas (`WeakMap`): unos 25 ms con 3000 sesiones;
  - avisos: `localStorage` `nexus-level` (el nivel más alto visto) y `nexus-missions` (`{week, done}`). Solo saltan cuando todo está cargado y nunca en la primera visita;
  - `lib/universe.ts` y `universe.tsx`: «Tu universo», todo el archivo como una galaxia espiral en `<canvas>`. Hay un brazo por mundo y lo más jugado o visto queda cerca del núcleo. Las posiciones son estables (hash del id). La selección se mide en pantalla (`project`, `pickStar`) y `zoomAt` mantiene fijo el punto del cursor. Los colores (`worldColors`: `#ff304a`, `#3399e8`, `#c4861e`) pasaron juntos el validador de paletas sobre `#0c0c0f`. Se abre desde «EXPLORAR MI UNIVERSO». La leyenda filtra; L abre la lista accesible y 0 centra el mapa;
  - `lib/recap.ts` y `recap.tsx`: NEXUS Recap, de 8 a 9 pantallas tipo historia (avanzan solas cada 6,5 s; ←/→, Espacio y Escape) más tu clase NEXUS (`archetype`). `drawRecapCard` dibuja una tarjeta PNG de 1080×1350 en un lienzo. Solo usa arte del mismo origen, para que se pueda exportar;
  - `lib/holo.ts`: las fichas al 100 % (clase `holo` y `<span class="holo-foil">`) se inclinan hacia el puntero. Hay un solo listener para toda la página y solo actúa con ratón y movimiento permitido;
  - `lib/sound.ts`: efectos sintetizados con WebAudio, sin archivos. Están apagados por defecto; el botón de altavoz de la barra superior los activa (`nexus-sound`), y en modo arcade suenan con onda cuadrada. `lib/confetti.ts` lanza confeti en un lienzo aparte, sin animación si se pide movimiento reducido.
- Capa crónica del 27/11/2026 (`app/chronicle.css`, cargado después de `cosmos.css`; tabla `steam_achievements`, migración 0004):
  - cada revisión de logros guarda también el detalle de cada logro: nombre y descripción en español, icono, oculto, conseguido, `unlocktime` (fecha real de Steam) y `percent` (rareza global, `GetGlobalAchievementPercentagesForApp`, sin clave, una vez por semana y juego: `achievements.rarityAt`). Es una caché de Steam: la clave es (user, steam_id, appid, apiname) y se reescribe en cada revisión, conservando una fecha o rareza conocidas si la nueva lectura no las trae;
  - es aditivo: los recuentos y la verificación se calculan igual que antes, la lectura del detalle nunca lanza (`schemaMeta`, `playerTimes`) y un fallo al guardarlo solo se registra (`console.error`) sin parar la cola. Los iconos solo se aceptan en HTTPS de dominios de Steam;
  - `achievements.detail` (versión 1) marca los juegos con detalle. Un juego verificado sin detalle vuelve a la cola una vez: la primera apertura tras instalar la capa recorre toda la biblioteca (unos minutos), y después rige otra vez la caché de 6 h;
  - `GET /api/achievements`: `?view=log` (todo lo conseguido, compacto: `[appid, unlocktime|0, percent|null, nombre, icono]`; el icono es solo el nombre del archivo si está en la ruta estándar del CDN), `?view=game&appid=` (un juego entero) y `?view=hunt` (pendientes más comunes en juegos empezados y juegos a 1–3 logros del 100 %). Solo devuelve juegos que siguen en la biblioteca; sin la tabla, todo sale vacío;
  - `lib/chronicle.ts` (lógica pura) y `chronicle.tsx`: sección Crónica (`/?s=chronicle`, puerta 04): cifras, «Tal día como hoy», calendario anual (rampa roja de 5 pasos, niveles por raíz cuadrada frente al mejor día, celda ajustada al panel con `cqw`, detalle al pasar y tabla por meses), carrera por años, ritmo por hora y día (perfil Búho nocturno, Madrugador…), récords, línea de platinos (fecha del último logro de cada 100 %, hitos 1, 10, 25, 50…), rarezas (Común ≥50 %, Poco común, Raro, Épico, Legendario <1 %; rampa dorada) y Guía de caza (los ocultos se tapan hasta pulsar Mostrar);
  - `game-achievements.tsx`: en la ficha de juego, todos los logros (Pendientes del más común al más raro, Conseguidos, Todos) y «Tu ruta al 100 %» (SVG estirado con trazos `non-scaling-stroke`; etiquetas, punto y detalle en HTML para que el texto no encoja en el móvil);
  - integración: Informe y Recap cuentan los logros del año con su fecha real (Recap añade «Tu logro más raro»); dos insignias nuevas (Cazador de rarezas: logros con menos del 10 %; Trayectoria: años con logros) y la Racha suma los días con logros; Archivo muestra «Tal día como hoy»; la paleta tiene «Abrir la Crónica» y «Guía de caza». Mientras Steam revisa, el aviso de subida de nivel espera para salir una sola vez;
  - pruebas: la simulación de D1 en `tests/regression.mjs` serializa los `batch` (D1 los ejecuta atómicos y la revisión hace cuatro a la vez).
  - rendimiento: `?view=hunt` agrega por juego en una sola pasada. Con una subconsulta `EXISTS` por fila tardaba 49 s con los datos reales (unas 20 000 filas) y frenaba la revisión de Steam; ahora tarda unos 70 ms. La guía solo se vuelve a pedir al terminar una revisión;
  - primera descarga real (27/11/2026): 529 juegos revisados en unos 7 minutos, sin fallos. El historial tiene 6764 logros, igual que la suma de logros desbloqueados, todos con fecha y rareza; el primero es del 6/10/2021.
- Capa creación «La Forja» del 27/11/2026 (`app/stories/forge.css`, cargado por `stories/page.tsx` después de `stories.css`; tablas `story_chapters` y `writing_log`, migración 0005):
  - Historias tiene las pestañas Sinopsis, Taller, Leer, Personajes, Antagonistas, Relaciones y Cronología (`?tab=write|read|relations|timeline|characters|antagonists`);
  - `stories/workshop.tsx` (Taller): capítulos con autoguardado 1,2 s después de dejar de escribir, Ctrl/⌘+S, reintento cada 10 s si falla y aviso al cerrar la pestaña. Al salir del editor (otra pestaña, otra historia) se envía un último guardado, encadenado al que esté en curso. Tiene modo concentración (Esc), vista previa, negrita/cursiva/subtítulo/cambio de escena, objetivo diario (`localStorage` `nexus-writing-goal`, 500 por defecto), racha y gráfico de 30 días. El manuscrito se descarga en Markdown;
  - concurrencia: cada capítulo lleva `revision`; guardar con una revisión vieja da 409 con el capítulo guardado y el editor deja elegir «Usar la versión guardada» o «Conservar la mía». La escritura es un `UPDATE … WHERE revision=? RETURNING`;
  - `writing_log`: una fila por sesión (los guardados del mismo capítulo a menos de 30 min se suman); `delta` es neto y los objetivos y rachas solo cuentan sesiones positivas. Guarda los títulos, así que sobrevive a borrar el capítulo o la historia. Borrar una historia (`DELETE /api/entries`) borra sus capítulos;
  - `GET /api/chapters`: `?story=` (`&full=1` con texto), `?id=`, `?view=summary` (totales por historia y 400 días de historial) y `?view=export` (todo, para la copia completa de Tus datos, que ahora incluye `writing`). POST `create`, `save`, `move` (renumera la historia) y `delete`. Texto de hasta 400 000 caracteres por capítulo;
  - `lib/writing.ts`: recuento de palabras (letras y cifras, con apóstrofos y guiones internos), Markdown mínimo y seguro (`blocks`/`inline`; el lector nunca usa HTML), manuscrito, estadísticas; `stories/chapter-reader.tsx`: lector con índice, tamaño, fondos Noche/Sepia/Papel e «Imprimir o guardar en PDF» (vista de impresión con todos los capítulos);
  - relaciones y cronología van dentro de la ficha (`relations`, `timeline`, opcionales en `entrySchema`; los personajes reciben `id` estable con `ensureIds` al editar y `pruneWorld` quita lo que apunte a personajes borrados). `lib/forge.ts` y `stories/relations.tsx`: mapa SVG determinista (el más conectado en el centro, una etiqueta por pareja «Familia · Rival»). Los seis colores (`relationStyle`) pasaron juntos el validador de paletas sobre `#0d0b10`, en ese orden; rival y enemigo además van discontinuos. `stories/timeline.tsx`: cronología con fecha libre y personajes;
  - `stories/character-card.tsx`: carta de personaje PNG de 1080×1512 dibujada en un lienzo. Solo usa imágenes del mismo origen; con un enlace externo dibuja la inicial y lo avisa;
  - integración: insignias Pluma (palabras en capítulos) y Arquitecto de mundos (relaciones + acontecimientos); XP por cada 100 palabras (5), capítulo (60) y relación o acontecimiento (25); misión «Escribe N palabras», que solo entra en el sorteo tras una semana con palabras; la actividad de Archivo muestra las sesiones; Informe y Recap cuentan las palabras del año;
  - estilos: `.story-app button` y `.story-app p` de Historias se deshacen en el gráfico de columnas compartido y en la prosa (si no, cada columna sale enmarcada y el texto en Sepia sale gris).
- Mundo Disciplina del 29/11/2026 (`app/discipline.css`, cargado después de `chronicle.css`). Sin tablas, rutas ni migraciones nuevas:
  - los datos salen de **Bunker Diario** (`C:UsersjvilaOneDriveEscritorioBunker Vigilant`, programa C# aparte que bloquea el PC hasta cumplir los hábitos). Desde su versión 2.2 expone una API local de solo lectura en `http://127.0.0.1:47913`: `GET /v1/resumen` (JSON: hoy, racha, mejor racha, días `C`/`W`/`S`/`F`, comodines, ejercicios, peso, medidas y frase) y `GET /v1/foto/<nombre>` (fotos de progreso). Solo escucha en loopback, rechaza otra cabecera `Host` (DNS rebinding) y solo da CORS a orígenes `http(s)://127.0.0.1|localhost:<puerto>`;
  - el navegador la lee directamente (`fetchBunker` en `nexus.tsx`, al entrar, cada 60 s y al recuperar el foco), solo con sesión iniciada. Se valida con zod (`lib/bunker.ts`, `bunkerSchema`) y la última copia buena se guarda en `localStorage` `nexus-bunker`, para que el nivel no baje con el búnker cerrado;
  - `discipline.tsx`: sección `/?s=discipline` (puerta 04 de la barra lateral y de `world-nav`): hoy (estado, tareas y frase), cifras, mapa de 26 semanas, antes y después, peso, medidas y entrenamiento (`LineChart`: SVG estirado con trazos `non-scaling-stroke`, puntos y detalle en HTML, tabla). `BunkerTeaser` en Archivo. Color del mundo `--w-discipline` `#34c77b`;
  - integración, todo aditivo: XP por día de búnker completado (50), pesaje (30) y día de entrenamiento (15); insignias Disciplina de hierro (mejor racha), Superviviente (días completados) y Transformación (pesajes con foto), que solo aparecen si hay datos del búnker; una cuarta misión semanal «Completa el búnker N días» (`bunkerMissionCard`, objetivo 4–6 fijo por semana), aparte de las tres de siempre, así que las misiones pasadas y su XP no cambian. «Ir a Disciplina» en la paleta;
  - pendiente: Informe, Recap y la galaxia todavía no cuentan la disciplina.
- Películas del 29/11/2026 (`app/movies.css`, cargado después de `discipline.css`). Sin tablas ni migraciones: son fichas de `records` con `kind` `movie` y el bloque opcional `movie` de `entrySchema` (qid de Wikidata, título original, año, minutos, dirección, reparto, país, `watched` con una fecha por visionado, favorita y notas). `status` Completado = vista, Pendiente = por ver:
  - catálogo sin clave: `app/movies/catalog.ts` (lógica pura) y `provider.ts` (red). Buscar = `wbsearchentities` (es) + `wbgetentities` (claims, etiquetas, enlaces a eswiki/enwiki) + `pageimages` de la Wikipedia en inglés con `pilicense=any` para el póster. Ficha = etiquetas de dirección, géneros, reparto y país + resumen de la Wikipedia en español (o inglés). Se aceptan las clases de película de `FILM_CLASSES` o una descripción de película con director;
  - Wikimedia limita mucho las consultas anónimas por IP (429 con `Retry-After`, `x-envoy-ratelimited`): una consulta cada 1,1 s como mucho, espera máxima 5 s, caché de respuestas resueltas, y la búsqueda deja la película y su póster en memoria para que añadirla solo cueste dos consultas más. Sin las etiquetas no se guarda una ficha a medias: pide reintentar. Los pósters solo se aceptan de `upload.wikimedia.org` (`safePoster`). La tienda de Apple (iTunes) se probó y no sirve: en España ya no vende películas y faltan clásicos;
  - `GET /api/movies/catalog?q=` y `?id=Q…` (con sesión). Se guarda con el `POST /api/entries` de siempre;
  - `movies.tsx`: sección `/?s=movie` (después de Anime en la barra lateral y en `world-nav`): cifras, filtros Todas/Vistas/Por ver/Favoritas, búsqueda por título, director o actor, cinco órdenes, cuadrícula de pósters, «Añadir película» (catálogo → vista previa → La he visto / Quiero verla, o a mano) y ficha con nota, favorita, visionados («La he vuelto a ver»), notas y edición de los datos. Lógica pura en `lib/movies.ts`. Color `--w-movie` `#a87bff`;
  - integración: XP por visionado (40, los revisionados también cuentan) e insignia Cinéfilo (películas distintas vistas), que solo aparece con alguna película. Pendiente: búsqueda global, Archivo, Informe, Recap, galaxia y misiones todavía no cuentan las películas.
- Lecciones de interfaz:
  - con la emulación de tamaño del navegador integrado puede colarse una rueda del ratón que amplía la galaxia al máximo: la tecla 0 la centra;
  - `tests/upload-local.mjs` falló una vez con 500 en lugar de 413 (Vite «fetch failed» cuando el worker rechaza 22 MB sin leerlos). Repetida tres veces, pasó.
  - un `<button>` centra su contenido en vertical: los botones-tarjeta usan `display:flex;flex-direction:column`;
  - `Picture()` oculta su texto de carga con `[hidden]`, así que ningún `display:` propio debe anularlo;
  - las reglas genéricas `… span{display:flex;flex:1}` de los paneles excluyen `.ach-icon` (`:not(.ach-icon)`), o el icono se estira;
  - con el panel del navegador oculto, las animaciones CSS se congelan y las capturas salen vacías: ejecutar `document.getAnimations().forEach(a=>a.finish())` antes de capturar.
- Componentes del 26/11/2026:
  - `gaming-activity.tsx`: panel "Tu actividad" de Gaming;
  - `column-chart.tsx`: gráfico de columnas de una serie, con detalle al pasar el ratón y tabla;
  - `archive-feed.tsx`: actividad reciente de Archivo;
  - `global-search.tsx`: búsqueda en la barra superior, con `/` como atajo;
  - `year-report.tsx`: sección Informe;
  - `data-care.tsx`: copia completa y archivos sin usar.

  Estilos en `app/evolution.css`, cargado después de `globals.css`. La lógica pura está en `app/lib/activity.ts`, `feed.ts` y `report.ts`.
- Historial de juego (tabla `game_activity`, migración 0003):
  - Steam solo da totales, así que cada importación registra cuánto han subido las horas desde la anterior (`kind` playtime, `source` steam). Solo cuenta si es la misma cuenta de Steam y el juego ya existía.
  - Las horas editadas a mano cuentan solo en juegos que no son de Steam (`source` manual).
  - La revisión de logros registra `achievements` (logros nuevos) y `perfect` (100 %) comparando dos lecturas verificadas. Una primera lectura o un fallo recuperado no generan nada.
  - Las filas guardan el título, así que sobreviven al borrado del juego. Se consultan con `GET /api/activity?since=&limit=`, que también devuelve la fecha de la última edición de cada historia.
- `app/lib/references.ts`: `referencedKeys(user)` recorre cualquier cadena de `records` y de las tablas `anime_*`. La usan `DELETE /api/files` y `/api/files/orphans`: el GET lista los archivos sin usar con más de 24 h y el POST los borra tras volver a comprobarlos.
- `app/lib/`: `model.ts` (esquema `Entry` de `records`), `server.ts` (`authorize`, `readJson`, `HttpError`, `failure`), `assets.ts` (detección del tipo de archivo, propiedad de adjuntos, rangos de bytes), `steam-achievements.ts`, `steam-secret.ts`, `gaming.ts`, `preload.ts`, `scan-library.ts`, `artwork.ts`.
- `app/api/`: `entries`, `files` (subida, GET/HEAD con rangos, DELETE solo si no está referenciado), `steam` (conexión, biblioteca, logros), `achievements` (registro de logros de la crónica), `chapters` (La Forja), `steam-art` (proxy de portadas con caché en R2 `steam-art/v1/<appid>`), `anime/catalog`, `anime/library`, `health`.
- `app/anime/`: `model.ts`, `provider.ts` (Kitsu: caché y límite de ritmo), `repository.ts` (toda la persistencia; acciones `save`, `complete`, `group`, `add-season`, `series`, `restore`, `import`, `prefs`, `shelf`, `character`, `delete`), `ui/*`. Usa sus propias tablas `anime_*` (migración 0002).
- `app/stories/`: biblioteca, editor, `reader.tsx` (PDF.js 6.4.299 con recursos en `public/pdfjs`), personajes con transformaciones y La Forja (`workshop.tsx`, `chapter-reader.tsx`, `relations.tsx`, `timeline.tsx`, `character-card.tsx`).
- `components/ui/`: plantilla shadcn sin usar.

## Reglas
- Toda consulta filtra por `user`. Toda escritura pasa por `authorize()`, que comprueba el origen.
- Los logros solo los escribe el servidor: `POST /api/entries` descarta `achievements`, y `steam_achievements` solo lo escribe la revisión de Steam.
- Las fichas de anime y los capítulos de La Forja usan `revision` para la concurrencia optimista (409 si cambió).
- Las migraciones existentes son inmutables: un cambio de esquema necesita una migración nueva y su paso en `abrir-nexus.ps1`.
- No compartir promesas de red pendientes entre peticiones del Worker; solo valores ya resueltos.
- No publicar el sitio. Está registrado como privado (`appgprj_6ad53878ba7081919a3b2315ad0f6508`, en `.openai/hosting.json`; no recrearlo) y nunca se ha desplegado. Publicar exigiría migrar los datos locales y configurar `NEXUS_SECRET` como secreto.
- Bunker Diario se integra solo leyendo su API local: NEXUS nunca escribe en el búnker ni en sus archivos.
- Pendiente conocido: sin sincronización PSN y sin perfil público. Las subidas huérfanas se limpian a mano desde Tus datos, nunca solas. La copia completa no tiene todavía restauración desde la web.
- Revisión visual (25/11/2026, navegador integrado, escritorio y móvil): Archivo, Gaming, Anime e Historias funcionan. Se corrigieron cinco fallos:
  - el worker de PDF.js se sirve desde `public/pdfjs/pdf.worker.min.mjs`, porque si pasa por Vite recibe `/@vite/client` y falla; debe coincidir con `node_modules`, lo comprueba `tests/stories.mjs`;
  - la apertura recorre solo la cola pendiente, sin `force`, y únicamente «Sincronizar ahora» fuerza la revisión completa;
  - la sincronización de Steam solo cambia `updated` si cambian el título, las horas o el appid;
  - al cambiar de sección se vuelve arriba;
  - los títulos se recortan a 3 líneas y "Últimos registros" muestra solo filas completas.
- Límites externos: un 429 de Steam pausa la cola de logros por usuario (Retry-After o 120 s, entre 1 y 300 s) sin tocar la ficha, que conserva su resultado anterior. Kitsu espera su turno de 650 ms y solo responde 429 si la espera supera 2,5 s.
- Git local (sin remoto) desde el 25/11/2026. Hacer commit de cada cambio.
- Documentación por área: `STEAM-CONEXION.md`, `LOGROS-STEAM.md`, `REVISION-LOGROS.md`, `GAMING-*.md`, `CARGA-AUTOMATICA.md`, `ANIME-PORTFOLIO.md`, `HISTORIAS.md`, `REVISION-NEXUS-R.md`.
