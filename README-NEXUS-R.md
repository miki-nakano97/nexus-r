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

## Estado de revisión
Consulta REVISION-NEXUS-R.md para las correcciones, 53 comprobaciones superadas, resultados de dependencias y limitaciones.
El arranque local y los datos funcionan. La revisión visual en navegador no pudo ejecutarse por la política de acceso.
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


