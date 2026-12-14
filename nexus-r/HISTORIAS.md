# NEXUS-R · Historias

## La Forja (27/11/2026)

- **Taller**: crea capítulos y escribe dentro de NEXUS-R. Se guardan solos al dejar de escribir (o con Ctrl+S). Si el mismo capítulo cambia en otra pestaña, eliges qué versión se queda. Formato: **negrita**, *cursiva*, `## subtítulo` y `***` para un cambio de escena. Modo concentración a pantalla completa (Esc para salir), objetivo diario y racha.
- **Leer**: los capítulos se leen como un libro (índice, tamaño de letra, fondos Noche, Sepia y Papel) y se pueden imprimir o guardar en PDF. Si la historia tiene además un PDF, se cambia con un botón.
- **Relaciones** y **Cronología**: se editan en Editar historia y se ven como un mapa de personajes y una línea del tiempo del mundo.
- **Carta de personaje**: desde la ficha de cada personaje, una carta PNG lista para descargar. Las imágenes subidas a NEXUS-R aparecen en ella; las de enlaces externos no se pueden exportar.
- Borrar una historia borra también sus capítulos. Tus datos → Copia completa incluye los capítulos y el historial de escritura.

## Fichas de personajes y transformaciones

La pestaña Antagonistas reúne sus fichas por separado. En Editar historia puedes usar Añadir antagonista o cambiar la Sección de un personaje existente; conserva su descripción, imágenes y transformaciones. Los personajes anteriores permanecen en Personajes hasta que elijas cambiarlos. Verificación: TypeScript, compilación y 63 pruebas de regresión superadas.

Cada personaje ocupa una sola tarjeta. Al abrirla, su ficha permite elegir Forma base o cualquiera de sus transformaciones. Cada forma tiene nombre, imagen propia, descripción, habilidades y condiciones de activación. Desde Editar historia, en el personaje correspondiente, usa Añadir forma y después Guarda historia. Se admiten hasta 30 transformaciones por personaje; los personajes anteriores siguen funcionando sin modificaciones. Las imágenes de las formas se validan y no pueden eliminarse del almacenamiento mientras estén referenciadas.

Verificación de esta actualización: TypeScript, compilación, 62 pruebas de regresión y guardado/lectura real de una transformación en el servidor local. No se ha realizado revisión visual en Firefox.

Corrección de subida de portadas: Vinext inspeccionaba todos los POST multipart con el límite predeterminado de 1 MB antes de llegar a `/api/files`. Se configura `experimental.serverActions.bodySizeLimit` a 21 MB para incluir el archivo de hasta 20 MB y el envoltorio multipart. El límite propio por archivo sigue vigente. La interfaz maneja también respuestas 413 en texto sin fallar al interpretar JSON. Verificación real con PNG de 1,69 y 15,16 MiB: subida, recuperación idéntica byte a byte y limpieza; solicitudes de 22 MiB siguen rechazadas. Prueba reproducible: `node tests/upload-local.mjs` con el servidor local iniciado.

Implementado el 22 de octubre de 2026. Abre NEXUS-R desde el acceso directo y entra en Historias, o visita `/stories` con una sesión iniciada.

## Uso

1. Pulsa Nueva historia. Añade título, género, estado y sinopsis.
2. Sube una portada y un PDF de hasta 20 MB. Puedes sustituir el manuscrito más adelante.
3. Añade personajes con nombre, descripción y una imagen subida o un enlace HTTPS.
4. Pulsa Guardar historia. La ficha ofrece Sinopsis, Leer y Personajes.

El lector utiliza PDF.js 6.4.299, servido localmente. Página original conserva la maquetación. Texto de lectura extrae el texto de la página y permite ajustar tamaño y fondo. Incluye navegación por páginas y acceso al PDF original. Los escaneos se pueden leer como imagen; no se realiza OCR. El modo texto no reconstruye capítulos ni garantiza el orden de lectura de documentos con varias columnas. Los PDFs protegidos requieren una copia sin contraseña para el lector integrado.

Las fichas existentes se reutilizan mediante el almacenamiento privado de `records` y R2. Los archivos no se envían a servicios de conversión externos. Guardar persiste los cambios; cancelar los descarta. Se avisa al abandonar un borrador modificado. Quitar o sustituir un adjunto no borra físicamente el archivo anterior.

## Validación

- TypeScript y compilación completados.
- Cuatro comprobaciones de PDF: extracción de texto, renderizado real, página sin texto y rechazo de PDF dañado.
- Servidor local: ruta autenticada, subida y persistencia de PDF/imagen/personaje, entrega por rangos, protección de imagen referenciada y fuentes PDF locales. Los registros y archivos temporales se eliminaron al acabar.
- 61 pruebas de regresión superadas.
- No se ha realizado automatización ni revisión visual en Firefox.

Los recursos de `public/pdfjs` corresponden a la versión fijada en package.json; conserva sus licencias y actualízalos junto con PDF.js cuando cambie la dependencia.
