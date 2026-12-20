# NEXUS-R · Historias

## La Forja (27/11/2026)

- **Taller**: crea capítulos y escribe dentro de NEXUS-R. Se guardan solos al dejar de escribir (o con Ctrl+S). Si el mismo capítulo cambia en otra pestaña, eliges qué versión se queda. Formato: **negrita**, *cursiva*, `## subtítulo` y `***` para un cambio de escena. Modo concentración a pantalla completa (Esc para salir), objetivo diario y racha.
- **Leer**: los capítulos se leen como un libro (índice, tamaño de letra, fondos Noche, Sepia y Papel) y se pueden imprimir o guardar en PDF. Si la historia tiene además un PDF, se cambia con un botón.
- **Relaciones** y **Cronología**: se editan en Editar historia y se ven como un mapa de personajes y una línea del tiempo del mundo.
- **Carta de personaje**: desde la ficha de cada personaje, una carta PNG lista para descargar. Las imágenes subidas a NEXUS-R aparecen en ella; las de enlaces externos no se pueden exportar.
- Borrar una historia borra también sus capítulos. Tus datos → Copia completa incluye los capítulos y el historial de escritura.

## El álbum (15/12/2026)

Las pestañas Personajes y Antagonistas son ahora una sola, **Álbum**, con nueve secciones: Personajes principales, Aliados y personajes secundarios, Antagonistas, Demonios y posesiones, Participantes del torneo regional, Transformaciones y variantes, Criaturas e invocaciones, Objetos, símbolos y reliquias, y Escenarios y localizaciones. Arriba hay un chip por sección con su recuento (pulsa uno para ver solo esa sección) y una búsqueda que lee nombres, descripciones y formas, sin tildes ni mayúsculas.

- Cada ficha elige su sección en Editar historia → Álbum de la historia (selector «Sección»). Para añadir una, elige la sección junto a «+ Añadir ficha». Caben 300 fichas por historia.
- «Transformaciones y variantes» reúne todas las formas de todas las fichas (al pulsar una se abre la ficha de su dueño en esa forma) y las variantes sueltas.
- Las fichas sin imagen llevan el icono de su sección. La carta PNG usa el color de su sección.
- Solo los seres (principales, aliados, antagonistas, demonios, participantes y criaturas) cuentan como personajes en el nivel, la insignia Creador, el Recap, el Informe y la galaxia. Los objetos, lugares y variantes dan su propia XP (40 cada uno). Las relaciones y la cronología solo enlazan seres.
- Las fichas anteriores sin sección siguen siendo personajes principales. Los enlaces antiguos `?tab=characters` y `?tab=antagonists` abren el álbum; `?tab=album&section=demon` abre una sección.

«Cuando el Cielo Olvidó Nuestro Nombre» se indexó el 15/12/2026 a partir de su PDF (1209 páginas). Tiene 51 capítulos en La Forja, con 167.280 palabras (41 Terminados y 42–51 en Borrador). Su álbum tiene 132 fichas y 67 relaciones. Las 7 fichas y las 11 relaciones que ya existían se conservan tal cual, con el texto de la novela añadido debajo. Las imágenes de la carpeta LCA están colocadas, una por ficha o forma, y no hay personajes repetidos: Diray es una sola ficha (la posesión de Darius va dentro), y las posesiones de Cristof, Emy y Milio son las fichas de los tres demonios altos. La segunda tanda de LCA (18/12/2026) y la imagen que llegó después dieron imagen a los 36 objetos, símbolos y reliquias. La ficha anterior está en `Documents\NEXUS-copias\2026-12-15_album-cielo`.

## Momentos (18/12/2026)

La pestaña **Momentos** reúne las escenas de la historia en vídeo, agrupadas por capítulo en el orden de la novela. Cada momento tiene portada, duración, título, qué ocurre y quién sale (con la forma que lleva en ese momento). Los que se inspiran en una escena pero no ocurren exactamente así llevan la marca **Versión libre**. Los de otras historias del mismo universo son **No canon**: no tienen capítulo y van juntos al final, en «Mismo universo, otras historias».

- Pulsa una tarjeta para verlo. En el reproductor, ← y → pasan al anterior y al siguiente, y Escape lo cierra. «Verlos seguidos» los encadena todos; «Leer el capítulo» abre el lector en su capítulo, y cada personaje abre su ficha del álbum en esa forma.
- Arriba puedes ver solo los que son como en la historia, solo las versiones libres, solo los no canon, o los de un personaje. Los personajes que salen sin ficha en el álbum (los de otras historias) se escriben por su nombre y también se pueden filtrar.
- «Añadir momento» sube un MP4 (hasta 250 MB). Eliges el fotograma de la portada, cómo encaja (como en la historia, versión libre o no canon), el capítulo, el texto y quién sale. El lápiz de cada tarjeta lo edita o lo quita (el vídeo queda en Tus datos → Archivos sin usar).
- En el álbum, la ficha de cada personaje enseña sus momentos.
- La copia completa en un archivo no lleva los vídeos, para no hacerla enorme; están en las copias automáticas.

En «Cuando el Cielo Olvidó Nuestro Nombre» hay 11 momentos (unos 6 minutos), de las alas de Xer en el capítulo 7 al entrenamiento con Riu del 45: el Guerrero del Dios Zorro y el despertar del Oni (16–19), el combate de Annie contra Darius y Diray en el torneo (29–31) y la Luna Sangrienta (32). Al final hay 4 no canon: El metal contra el tiempo, El puño de la esperanza (Sol), Emperador del Crepúsculo (Fran y Ciscou) y Horizonte Final (Amika).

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
