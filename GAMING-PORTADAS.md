# Gaming: imágenes y orden de biblioteca
20 de octubre de 2026.

- Tarjetas de juegos horizontales y uniformes; imágenes sin recorte forzado.
- Portadas Steam resueltas desde la imagen actual de la tienda, incluidas rutas con hash y versiones alternativas. Se conservan primero las imágenes personalizadas.
- Alternativas de imagen cuando falla la fuente principal. Si todas fallan, se muestra el título del juego.
- Caché del catálogo durante 24 horas, deduplicación de consultas y límite de cuatro peticiones simultáneas a la tienda.
- Orden alfabético A–Z por defecto, con ordenación alternativa por horas o cercanía al 100 %. Desempates estables por título e identificador.
- Páginas de 24 juegos, contador de resultados y desplazamiento al inicio de la lista al cambiar de página.
- El filtro, la búsqueda y el orden reinician la paginación. Una sincronización no altera el orden alfabético.
- Estadísticas y tablas antes de los controles de biblioteca; filtros inmediatamente encima de las portadas.
- El color de completado en Gaming queda reservado al 100 % verificado.

## Comprobaciones
TypeScript y compilación de producción correctos.
60 pruebas de regresión, 11 de Gaming y 20 comprobaciones HTTP locales superadas.
Auditoría real de 596 juegos mediante consultas HTTP y comprobación del tipo de contenido de las imágenes: 593 tienen al menos una imagen accesible.
Sin imagen accesible en las fuentes probadas:
- AION 2 (3393110).
- The Dark Pictures Anthology: Little Hope - Friend's Pass (1537710).
- Rust - Staging Branch (700580).

La auditoría comprueba disponibilidad HTTP; no sustituye una revisión visual en navegador, que no se ha realizado en esta tarea.


## Corrección de carga real — 20 de octubre de 2026
La auditoría anterior de URLs no garantizaba la carga en el navegador. El endpoint ahora devuelve bytes de imagen desde NEXUS-R (HTTP 200) y no redirige al CDN. Comprueba firma JPEG/PNG/WebP y tamaño máximo de 5 MiB, deduplica descargas y mantiene una caché en memoria limitada a 24 MiB. Se ha versionado la URL para evitar antiguas redirecciones cacheadas y no se cachean los fallos. El componente detecta fallos anteriores a la conexión de eventos React y muestra carga o reserva en lugar del texto de una imagen rota.
La prueba HTTP real descarga las 24 portadas de la primera página y decodifica sus píxeles con Sharp: 24/24 correctas, 460 × 215, HTTP 200. Incluye THE LONGING, 60 Seconds, A Plague Tale, A Way Out y Ad Infinitum. No se ha verificado visualmente el navegador del usuario.


## Fallo de concurrencia reproducido y corregido
En Firefox el usuario seguía viendo fallos. El registro real mostraba respuestas 500 en numerosas peticiones de portadas. La prueba ampliada de 596 juegos con ocho peticiones simultáneas reprodujo el problema: solo 6 se decodificaban correctamente.
Se eliminaron las promesas y la cola global compartidas entre peticiones del servidor. Solo se comparten valores ya descargados. Se añadió caché persistente en R2 (clave steam-art/v1/AppID, caducidad de siete días), reintentos limitados en la tarjeta, cancelación efectiva de imágenes precargadas que agotan su tiempo y espera ante 403/429 de la tienda.
La prueba posterior completa, con ocho solicitudes simultáneas y decodificación real, obtuvo 562/596; las 562 imágenes quedan guardadas. Las otras 34 no se pudieron resolver en la prueba; la consulta a la tienda para PEAK devolvió 403 Access Denied. No se ha declarado que toda la galería funcione ni se ha comprobado visualmente Firefox. Las pruebas unitarias comprueban también recuperar una imagen tras cargar un módulo nuevo sin consultar Steam. 61 pruebas de regresión y 14 de Gaming correctas, TypeScript y compilación correctos.
La biblioteca y la clave no se han sustituido. No hace falta que el usuario vuelva a enviar credenciales.

