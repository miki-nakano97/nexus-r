# NEXUS-R · Anime Portfolio — primera versión funcional

### Actualización del 21 de octubre de 2026

- Ficha principal persistida en `anime_series`, con identidad estable, título, sinopsis, portada y versión propios. Las temporadas mantienen seguimiento individual y enlazan por `seriesId`. Los registros anteriores se adaptan conservando sus datos.
- Edición dentro de la ficha: nombre, tipo (temporada/película/especial), orden, episodios, estado, completado y eliminación. Portada principal elegible entre las imágenes de sus obras, por enlace HTTPS o subida PNG/JPG/WebP.
- Continuar viendo en la biblioteca, con un elemento por anime y avance de un episodio; desaparece cuando no hay obras en curso.
- Copia completa de Anime versión 2: biblioteca, fichas principales, preferencias, colecciones, personajes y actividad disponible (hasta los 2000 eventos del archivo). Incluye imágenes locales; las remotas conservan sus enlaces. Límite de 500 entradas, 70 MB de imágenes y 100 MB de archivo. La restauración valida primero y sustituye los datos en una transacción; antes se prepara una descarga de seguridad del estado actual. No incluye Gaming ni Historias.
- Gaming: revisión de portadas desde su sección, cambio manual, reintentos más cortos y conservación de imágenes previamente descargadas cuando Steam falla. Las ediciones Friend’s Pass de Little Hope y Staging Branch de Rust usan la portada del juego principal si no tienen propia.
- Verificado: 31 pruebas de Anime, 61 de regresión, 14 de Gaming, 25 comprobaciones HTTP reales, TypeScript y compilación. Auditoría de 597 juegos: 595 imágenes originales disponibles y las 2 alternativas decodificadas correctamente. No se ha realizado revisión visual en Firefox.

### Fichas: modo vista y modo edición

Las fichas existentes abren en Modo vista: portada, sinopsis, progreso, temporadas y reseña, con una composición adaptable a móvil. Editar ficha abre el formulario. Guardar vuelve a la vista; cancelar descarta el borrador con confirmación si hay cambios. Las nuevas fichas manuales abren directamente el editor.

Las acciones de completar temporada o grupo siguen disponibles en la vista. Verificación de esta actualización: TypeScript, compilación y 26 pruebas de anime superadas. No se ha realizado revisión visual en Firefox.

### Interfaz simplificada

La entrada `/anime` abre directamente Mi biblioteca. Se sustituye la barra lateral de diez apartados por una navegación superior con Mi biblioteca, Buscar anime y Colecciones. Inicio, rankings, personajes, estadísticas, calendario, perfil y configuración permanecen accesibles desde Más.

En la biblioteca quedan visibles búsqueda, estado, portadas y acciones de seguimiento. Orden, tipo de vista y agrupación están en Organizar biblioteca. Las fichas muestran seguimiento y completado; sinopsis, personajes y campos adicionales se despliegan cuando se necesitan. Se reducen fondos decorativos, rótulos y efectos de movimiento.

No se modifican ni eliminan datos. Verificado con TypeScript, compilación y las 25 pruebas de anime existentes. Revisión visual en Firefox no realizada.

### Actualización: acciones rápidas y ajustes organizados

- **Completar anime** está disponible en la biblioteca y en las fichas guardadas. Rellena y guarda los episodios directamente.
- En un anime agrupado, **Completar anime entero** muestra las temporadas afectadas antes de guardar. En la ficha puedes elegir entre completar esa temporada o todas las del grupo.
- Si un total es desconocido, la acción solicita el número de episodios. No completa parcialmente un grupo si faltan datos ni modifica notas, puntuaciones, agrupaciones o fechas personales.
- La operación es atómica, verifica todas las versiones y registra el cambio real de episodios en la actividad. Un conflicto no modifica ninguna temporada.
- Los filtros y contadores de la vista agrupada usan el estado del anime completo, no el de una sola temporada.
- Configuración se organiza en biblioteca y temporadas, apariencia y accesibilidad, perfil personal y gestión de datos. Se guardan el orden inicial y la preferencia de agrupar temporadas, además de los ajustes anteriores.
- El editor de grupos permite cargar un grupo existente para añadir temporadas. Para separar una temporada, abre su ficha, despliega «Agrupación de esta temporada», vacía el nombre y guarda.
- Verificación de esta actualización: TypeScript y compilación correctos, 25 pruebas de anime y 25 comprobaciones HTTP reales superadas. Incluye completado conjunto contra D1 y conservación de notas. Revisión visual en Firefox pendiente.

### Actualización: completado automático y agrupación de temporadas

- Al seleccionar **Completado**, los episodios vistos pasan inmediatamente al total conocido. Se persiste al pulsar **Guardar cambios**. La misma normalización se aplica en el servidor y al importar fichas. Si se desconoce el total, se conserva la cifra registrada y se informa en la ficha.
- En **Mi biblioteca → Agrupar temporadas**, selecciona dos o más temporadas guardadas y elige un nombre común. Puedes buscar y seleccionar todos los resultados, o incorporarlas a un grupo existente.
- La agrupación se guarda de forma atómica y comprueba las versiones y pertenencia de todas las temporadas. Si alguna cambió en otra pestaña, no se modifica ninguna.
- La tarjeta conjunta muestra nombre de grupo y suma de episodios. Solo muestra Completado si todas las temporadas lo están. Cada ficha ofrece navegación a las demás temporadas y conserva notas, puntuaciones y seguimiento individual.
- Verificación de esta actualización: 20 pruebas de anime y 22 comprobaciones HTTP reales superadas, además de TypeScript y compilación. Incluye guardado automático de episodios y agrupación real en D1. No se ha realizado una prueba visual en Firefox.

Implementado el 20 de octubre de 2026 dentro de la instalación existente, sin reemplazar Gaming, Historias, las conexiones Steam ni los archivos del usuario.

## Abrir

Abre el acceso directo habitual de NEXUS-R y entra en **Anime**, o visita:

http://127.0.0.1:5173/anime

Si no hay sesión, la página ofrece el inicio de sesión existente. El lanzador mantiene el servidor local en 127.0.0.1. La biblioteca de anime es privada y se guarda en D1 local; no depende de localStorage.

## Funciones disponibles

- Inicio con destacado tomado de tus favoritos/biblioteca, seguimiento, últimos añadidos, reseñas y actividad real.
- Catálogo Kitsu: búsqueda con espera de 450 ms, títulos alternativos, paginación de 20 resultados, filtros de año, género, formato y emisión; orden por popularidad, nota, título y fecha.
- Fichas enlazables mediante `/anime?view=explore&anime=kitsu-ID`, sinopsis, portada, datos conocidos, relaciones entre obras y consulta de personajes cuando la fuente los proporciona.
- Biblioteca con seis estados, episodios, notas de 0 a 10 en pasos de 0,5, favoritos, reseñas con aviso de spoilers, notas privadas, fechas, revisualizaciones y valoraciones por aspectos.
- Temporadas agrupadas: asigna el mismo nombre de grupo a sus fichas. Se muestran bajo una portada y conservan su progreso individual. La biblioteca permite desactivar la agrupación.
- Fichas manuales y edición de sus datos. Las fichas antiguas se importan una vez por usuario; se conservan los originales como respaldo. La importación no inventa actividad anterior.
- Búsqueda interna, filtros por estado, orden, vistas de tarjetas/lista, paginación y botón de +1 episodio.
- Rankings privados con arrastrar y soltar y botones de subir/bajar para teclado; elementos de biblioteca o entradas personalizadas.
- Colecciones privadas, con pertenencia múltiple y orden independiente.
- Personajes favoritos desde el catálogo o mediante fichas manuales.
- Estadísticas reales: seguimiento, episodios, horas estimadas, notas, géneros, años, finalizaciones por mes y mapa de actividad.
- Calendario limitado a las próximas fechas que Kitsu facilite para la biblioteca; presenta explícitamente datos faltantes y usa la zona horaria del navegador.
- Perfil privado con avatar, banner y biografía.
- Preferencias persistentes: tema oscuro/claro, acento violeta/rojo/azul, densidad, vista, idioma del título y animaciones. Se respeta `prefers-reduced-motion`.
- Exportación de datos en JSON y biblioteca en CSV. Importación JSON de hasta 500 fichas / 2 MB con vista previa y validación completa antes de escribir; omite duplicados y conserva las fichas existentes. Importa únicamente biblioteca, no el resto de entidades de una exportación.

## Fuente y decisiones

Se evaluó AniList, pero sus condiciones restringen los servicios de seguimiento independientes de la misma naturaleza:

- https://docs.anilist.co/guide/terms-of-use

Se ha integrado la API pública de Kitsu, sin scraping ni credenciales nuevas:

- Documentación oficial: https://kitsu.docs.apiary.io/
- Repositorio oficial: https://github.com/hummingbird-me/api-docs
- API: https://kitsu.io/api/edge/

El proveedor usa identificadores `kitsu-ID`, normaliza metadatos, consulta solo páginas solicitadas y almacena respuestas completadas en una caché acotada de 80 consultas durante 15 minutos. Las peticiones nuevas se separan por un mínimo de 650 ms por instancia: desde el 25/11/2026 una petición cercana espera su turno (hasta 2,5 s) en vez de fallar. Un 429 respeta `Retry-After` con pausa acotada. No se comparten promesas de red pendientes entre solicitudes de Workers.

No se rellenan episodios, puntuaciones o fechas con datos ficticios. Para las horas estimadas se emplean 24 minutos por episodio cuando falta la duración, indicándolo en pantalla. Las revisualizaciones no suman horas automáticamente. Las sinopsis se conservan en el idioma proporcionado por Kitsu.

La integración no transfiere derechos sobre las ilustraciones. Se muestran las imágenes referenciadas por el catálogo y se atribuye la fuente. No se han descargado catálogos completos ni creado un archivo masivo de imágenes.

## Arquitectura

- `app/anime/model.ts`: tipos y validación compartida con Zod.
- `app/anime/provider.ts`: adaptador Kitsu, normalización, caché y control de peticiones.
- `app/anime/repository.ts`: persistencia, migración de datos anteriores, control de versiones y pertenencia de archivos.
- `app/anime/ui/`: componentes separados por función.
- `app/anime/anime.css`: sistema visual aislado de Gaming y Historias.
- `app/api/anime/catalog/route.ts`: lectura autenticada del catálogo.
- `app/api/anime/library/route.ts`: lectura y escritura autenticadas.
- `drizzle/0002_anime.sql`: tablas de biblioteca, configuración, colecciones/rankings, sus elementos ordenados, personajes, actividad y marcador de migración.

Se mantiene React/TypeScript/Vinext/Cloudflare D1 y R2 para aprovechar la autenticación, almacenamiento y lanzador existentes. No se han incorporado servicios de pago ni dependencias nuevas. D1 no dispone de RLS como Supabase: la autorización se aplica en todas las consultas mediante el usuario autenticado y claves compuestas. Hay pruebas de separación de datos entre usuarios. Las escrituras verifican el origen.

Las fichas usan un contador `revision`: una actualización o borrado desde una versión antigua devuelve 409, evitando sobrescribir cambios de otra pestaña. Los rankings y preferencias no tienen todavía ese control de concurrencia.

## Verificaciones ejecutadas

- TypeScript: `tsc --noEmit`, sin errores.
- Compilación de producción: completada con `/anime` y sus dos API.
- `node tests/anime.mjs`: 16 pruebas, incluidas autorización, aislamiento, migración, validación, duplicados, versiones, orden de rankings, preferencias, importación, estadísticas y renderizado de componentes.
- `node tests/anime-local.mjs`: 18 comprobaciones HTTP contra el servidor local y la base de datos real; incluye búsqueda y filtros Kitsu reales, persistencia, rechazo de duplicados y descarga/decodificación de una portada con Sharp. Limpia las fichas y actividad que crea.
- `node tests/regression.mjs`: 61 pruebas anteriores superadas.
- `node tests/gaming.mjs`: 14 pruebas de Gaming superadas.

Las pruebas HTTP no son pruebas de interacción del navegador. No se ha comprobado visualmente esta versión en Firefox ni se han ejecutado flujos end-to-end mediante navegador: el acceso de automatización de navegador había sido denegado en esta sesión. La adaptación móvil se ha implementado en CSS, pero no se afirma una revisión visual en dispositivos.

## Límites y trabajo pendiente

Esta versión no equivale a la totalidad de la especificación «Ultimate Edition»:

- Publicación de un perfil `/u/usuario`, enlaces públicos de rankings/colecciones y controles de visibilidad por sección aún no implementados. Todo permanece privado.
- No se ha desplegado ni copiado tu archivo local a un servicio remoto. Publicar requiere preparar la base de datos remota, autenticación y estrategia de migración de datos; una compilación correcta no demuestra esas condiciones.
- Faltan filtros avanzados por estudio, temporada del año, rangos de episodios y puntuaciones; también una vista de tabla independiente y persistencia de filtros de exploración.
- Las escalas alternativas de puntuación, reseñas públicas y selector del anime destacado no están implementados.
- Los personajes se consultan en una primera página de hasta 20. No se presenta reparto de voz o estudios sin datos comprobados.
- El calendario no predice episodios ni plataformas. Puede estar vacío aunque haya series en emisión.
- Faltan recomendaciones personalizadas, comparador, descubrimiento aleatorio e informe anual.
- Las gráficas actuales usan barras y mapa de actividad con valores y etiquetas accesibles; no incluyen todas las visualizaciones interactivas previstas.
- Los cambios de seguimiento se registran a partir de esta versión; el panel recibe los últimos 2.000 eventos. No es una reconstrucción exhaustiva del pasado.
- La exportación JSON conserva referencias a imágenes locales; no incorpora sus bytes. Una migración a otra instalación requerirá trasladar los archivos de R2.

## Mantenimiento y datos

El lanzador ejecuta la migración idempotente `0002_anime.sql` antes de iniciar un servidor nuevo. Para una instalación ya abierta al actualizar, se ha aplicado también a la base local.

La carpeta `.wrangler/state` contiene tus datos reales: no debe borrarse. Conserva igualmente `.dev.vars`, que pertenece a la conexión Steam existente. No incluyas estos archivos en un repositorio público. Para realizar una copia de seguridad completa, detén el servidor y copia el proyecto con su estado local a una ubicación privada.

La nueva sección no necesita tu clave Steam ni una clave Kitsu. Las limitaciones de portadas Steam anteriores son independientes de esta implementación.
