# NEXUS-R

Portfolio personal de Miki. Proyecto activo en la carpeta NEXUS del escritorio.

## Abrir
Haz doble clic en el acceso directo NEXUS-R del escritorio. Inicia el servidor en http://127.0.0.1:5173 y abre la sesión local. Si ya está ejecutándose, lo reutiliza.
Los datos y archivos locales se guardan dentro de .wrangler/state. No borres esa carpeta si quieres conservar tu biblioteca.

## Funciones
- Gaming: Steam (SteamID 76561199213316247), importación con clave Web API introducida en Conexiones; fichas manuales de PlayStation y enlace a PSNProfiles/miki48v.
- Anime: fichas con una portada y varias temporadas, episodios y estados.
- Historias: PDF, portada, sinopsis y personajes con imágenes y descripción.
- Filtros, búsqueda, notas y edición.
- La clave de Steam se guarda cifrada en el servidor después de validar la conexión. Consulta STEAM-CONEXION.md para el uso, sincronización automática y copia de seguridad.
- La edición de historias modifica la ficha, no el texto del PDF.
- Desde el 26/11/2026:
  - Historial de juego: "Tu actividad" en Gaming, con horas por semana, racha y logros recientes, y un apartado "Historial" en cada ficha. Steam solo da el total de horas, así que el historial empieza el día en que se instaló y no reconstruye el pasado.
  - Actividad reciente de los tres mundos en Archivo.
  - Búsqueda global en la barra superior (tecla `/`).
  - Informe anual en la sección Informe.
  - "Tus datos" (barra lateral o Conexiones): copia completa descargable y limpieza de archivos sin usar, con vista previa y confirmación.
  - Portada viva: cifras animadas, "Ahora mismo", vitrina del 100 % y paleta de comandos (Ctrl+K).
  - Insignias NEXUS al final de Informe, de Bronce a Leyenda, con la siguiente a tiro en Archivo.
  - Ruleta del backlog ("¿A qué juego hoy?") en la colección de Gaming.
  - Modo cine con los juegos al 100 %, desde la vitrina.
  - La página toma el color del arte del último juego.
  - Hay un modo secreto. Pista: ↑↑↓↓←→←→BA.
- Desde el 27/11/2026:
  - Nivel NEXUS con XP y rangos (de Novato a Mito), en la barra lateral y en Informe.
  - Tres misiones nuevas cada semana en Archivo, que dan XP.
  - "Explorar mi universo": todo tu archivo como una galaxia que puedes recorrer.
  - NEXUS Recap: tu archivo contado en historias, con una tarjeta para descargar.
  - Fichas holográficas para los juegos al 100 %.
  - Sonido opcional (botón del altavoz) y confeti en los grandes momentos.
  - Crónica: cada logro de Steam con su fecha real, su rareza y su icono. Calendario por años, «Tal día como hoy», línea de platinos, rarezas, récords, tu ritmo de caza y una Guía de caza con los logros pendientes más fáciles.
  - En la ficha de cada juego de Steam, la lista completa de logros y tu ruta al 100 %.
  - Dos insignias nuevas (Cazador de rarezas y Trayectoria); Informe y Recap usan las fechas reales de los logros.
  - La Forja, en Historias: escribe tus capítulos dentro de NEXUS-R. Se guardan solos, tienen modo concentración, objetivo diario y racha, y el manuscrito se descarga o se imprime en PDF.
  - Mapa de relaciones entre personajes, cronología del mundo y cartas de personaje descargables.
  - Las palabras escritas suben tu nivel, dan una misión semanal y dos insignias nuevas (Pluma y Arquitecto de mundos).

- Desde el 29/11/2026:
  - Películas (`/?s=movie`): busca cualquier película real (Wikidata) y se rellenan solos el título en español, año, duración, dirección, reparto, géneros, sinopsis y póster. Marca vistas o por ver, tu nota, favoritas, cada vez que la ves y tus notas. Dan XP y la insignia Cinéfilo.
  - Las películas salen en la búsqueda global, en Archivo (Ahora mismo, actividad y cifras), en el Informe, en el Recap y en la galaxia, y tienen su misión semanal.
  - Mundo Disciplina (`/?s=discipline`), con los datos de Bunker Diario 2.2 o posterior: estado de hoy, racha, mapa de días, antes y después, peso, medidas y entrenamiento.
  - Se comunican solo dentro del PC (127.0.0.1:47913). Si el búnker está cerrado, NEXUS muestra la última copia.
  - La disciplina da XP, tres insignias nuevas y una cuarta misión semanal.

- Desde el 30/11/2026, NEXUS en el móvil (en casa y fuera) con Tailscale:
  1. Instala Tailscale en el PC y en el móvil y entra con la misma cuenta.
  2. En la carpeta de NEXUS, ejecuta `scripts\activar-movil.ps1`. Pide permiso de administrador una vez para una regla del cortafuegos que solo deja entrar a Tailscale.
  3. En el PC: Conexiones → Móvil → «Emparejar un móvil» y escanea el QR (o escribe el código).
  - Sin emparejar no entra nadie, aunque esté en tu Wi-Fi o en tu Tailscale. Desde Conexiones ves y quitas los móviles.
  - Disciplina también llega al móvil: NEXUS pide los datos al búnker por ti. El bloqueo del búnker sigue siendo solo del PC.
  - Solo funciona con el PC encendido. Añádelo a la pantalla de inicio para abrirlo como una app.
  - Para volver a cerrarlo: `scripts\activar-movil.ps1 -Desactivar`.

## Estado de revisión
Consulta REVISION-NEXUS-R.md para la revisión de octubre.
El 25 de noviembre de 2026 se revisó la web en el navegador (escritorio y móvil), se creó un repositorio git local y se corrigieron:
- el lector de PDF;
- la revisión de logros al abrir;
- los límites de Steam y Kitsu;
- detalles de interfaz.

También se actualizaron Next, Vite, undici y fast-uri. El estado, las reglas y cómo probar están en CLAUDE.md.
Hay copias de seguridad de los datos en `C:\Users\jvila\Documents\NEXUS-copias\`.
La sincronización automática con PSNProfiles sigue pendiente.
La web no está publicada. El ID de Sites existente es appgprj_6ad53878ba7081919a3b2315ad0f6508; no recrearlo.

## Desarrollo
Node.js >=22.13.0.
- npm ci
- npm run dev
- npm run build
- npm run test:regression
- npm run test:local

En este equipo, el acceso directo configura las rutas de Node y las librerías de Windows necesarias. La identidad local procede del simulador de autenticación del starter de Sites; el sitio alojado usa la autenticación de Sites.
El servidor está vinculado a 127.0.0.1 para uso local.

Las migraciones existentes son inmutables. Si se cambia el esquema, generar una nueva migración y aplicar las migraciones pendientes. La publicación futura debe conservar la integración de Sites y revisar el comportamiento del portfolio compartido: actualmente cada identidad ve únicamente sus propias fichas.


