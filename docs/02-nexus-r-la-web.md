# 2. NEXUS-R, la web

[English](en/02-nexus-r-the-web-app.md) · **Español**

Carpeta: [`nexus-r/`](../nexus-r/). La documentación interna más completa es [`nexus-r/CLAUDE.md`](../nexus-r/CLAUDE.md): el mapa del código, las decisiones y las lecciones aprendidas, fecha a fecha. Este documento es la versión para leer de un tirón.

## Qué ves al abrirla

Una barra lateral con las secciones y, en cada una, tus datos. La interfaz es negra y roja y está en español.

| Sección | Dirección | Qué hay |
|---|---|---|
| Archivo | `/` | La portada: cifras que cuentan hacia arriba, «Ahora mismo» (lo último de cada mundo), vitrina de juegos al 100 %, actividad reciente, «Tal día como hoy» |
| Gaming | `/?s=game` | Biblioteca de Steam y fichas manuales, favoritos y colecciones propias, horas por semana, calendario anual de juego, logros, ruleta «¿A qué juego hoy?», modo cine |
| Ruleta LoL | `/?s=lol` | Sorteo de campeón (con skins al azar), build coherente con su oro y equipos (5 vs 5, 4 vs 4, 3 vs 3, Grieta o ARAM), con grupos de jugadores guardados y una presentación tipo duelo, y la pestaña **Nexus-R** del bot |
| Anime | `/anime` | Series con temporadas y episodios, catálogo de Kitsu |
| Películas | `/?s=movie` | Vistas, por ver y favoritas, catálogo de Wikidata |
| Historias | `/stories` | PDF con lector; **La Forja** (taller de capítulos con autoguardado, relaciones y cronología); el **Álbum** (las fichas del mundo de la historia en nueve secciones, de personajes principales a escenarios) y **Momentos** (vídeos de escenas, cada uno colocado en su capítulo) |
| Disciplina | `/?s=discipline` | Datos de Bunker Diario: hoy, rachas, mapa de 26 semanas, peso, medidas, fotos |
| Rutina | `/?s=routine` | Lo que apunta el observador: el día por carriles, programas y webs, capturas con el texto leído, el resumen de la IA y «Tu semana tipo». Solo se ve en el PC |
| Crónica | `/?s=chronicle` | Cada logro de Steam con su fecha real y su rareza: calendario, récords, platinos, guía de caza |
| Informe | `/?s=report` | Resumen del año, Nivel NEXUS, insignias |

Por encima de las secciones hay una capa de juego que se calcula con los datos que ya tienes:

- **Nivel NEXUS**: experiencia por horas, logros, episodios, palabras escritas, días de búnker… con rangos de Novato a Mito.
- **Insignias**: veinte niveles, de Bronce a NEXUS, repartidos en seis eras.
- **Misiones semanales**: tres cada semana, más una de búnker y una de películas si usas esos mundos.
- **Tu universo**: todo el archivo dibujado como una galaxia en la que cada estrella es una ficha.
- **Recap**: un repaso tipo historia con una tarjeta para guardar como imagen.
- **Paleta de comandos**: Ctrl/⌘+K para buscar e ir a cualquier sitio.
- **Personalizar**: color de acento, modo minimalista (viene encendido y quita adornos y texto secundario), interfaz más grande, menos animaciones y qué tarjetas enseña la portada y en qué orden. Se guarda en cada dispositivo.
- **NEXUS AI**: siete preguntas hechas sobre tu archivo (qué juegos tienes cerca del 100 %, qué has jugado esta semana, qué anime puedes terminar pronto…) y, en el PC, una pregunta libre. Una IA local solo decide a cuál de las siete se parece tu pregunta: los números los calcula NEXUS con tus datos, y la IA no los ve.

## De dónde salen los datos

| Mundo | Fuente | Necesita clave |
|---|---|---|
| Gaming (Steam) | API web de Steam | Sí, la tuya. Se guarda cifrada |
| Gaming (PlayStation) | A mano | No |
| Anime | Kitsu | No |
| Películas | Wikidata y Wikipedia | No |
| Ruleta LoL | Data Dragon (Riot) y Meraki Analytics | No |
| Historias | Lo que tú subes y escribes | No |
| Disciplina | Bunker Diario, en tu PC | No |
| Nexus-R | El bot, en tu PC | No |
| Rutina | El observador de `NEXUS-R.exe` y una IA local (Ollama) | No. Nada sale del PC |
| NEXUS AI | Tus propios datos, ya cargados; para la pregunta libre, una IA local (Ollama) | No. Nada sale del PC |

Los logros solo los escribe el servidor al revisar Steam: no se pueden editar a mano.

## La Rutina, con más detalle

Es la parte más delicada, así que conviene saber exactamente qué hace:

- **Qué apunta:** cada pocos segundos, qué ventana tienes delante y si estás usando el PC, mirando algo o fuera. Cada cierto tiempo hace una captura de pantalla, que una IA instalada en tu propio ordenador (Ollama) describe y clasifica.
- **Qué no hace nunca:** no registra teclas ni lo que escribes, no captura ventanas privadas (incógnito, gestores de contraseñas, bancos y las que añadas a la lista: se tapan en negro) y no envía nada fuera del PC.
- **Dónde se guarda:** cifrado, en la carpeta del programa, con una clave atada a tu usuario de Windows. No entra en las copias de seguridad ni se ve desde el móvil.
- **Quién manda:** está apagada hasta que la enciendes, se pausa desde el icono de la bandeja y desde la propia sección se borra un rato, un día o todo.

## Cómo está hecha

- **Next 16 sobre Vinext y Vite**, con React 19. Vinext permite ejecutar una aplicación Next como un Worker de Cloudflare.
- **En local, Cloudflare emulado** (Miniflare): la base de datos es D1 (SQLite) y los archivos van a R2, pero todo son carpetas dentro de `.wrangler/state` en tu disco.
- **Validación con Zod 4** de todo lo que entra.
- **CSS a mano**, sin Tailwind en las pantallas propias.
- **Sesión**: en local hay un simulador de inicio de sesión con una identidad fija, sin contraseña. Por eso el servidor local **nunca** debe abrirse a la red tal cual (ver abajo).

Dónde está cada cosa, en corto:

| Ruta | Qué contiene |
|---|---|
| `app/nexus.tsx` | El componente principal con las secciones y los modales |
| `app/lib/` | La lógica pura: nivel, insignias, misiones, crónica, galaxia, recap, ruleta… |
| `app/api/` | Las rutas del servidor: fichas, archivos, Steam, logros, capítulos, catálogos |
| `app/anime/`, `app/stories/`, `app/movies/`, `app/lol/` | Cada mundo con su modelo y su proveedor de datos |
| `build/` | Piezas del servidor: el portero del acceso móvil, la autenticación de la versión en internet, las copias |
| `drizzle/` | Las migraciones de la base de datos (de la 0000 a la 0006). Son inmutables: un cambio de esquema es una migración nueva |
| `programa/` | El programa de escritorio, en C#: la ventana (`NexusR.cs`) y el observador de la Rutina (`Observador.cs`) |
| `scripts/` | El lanzador, las copias, el empaquetador, el instalador y el despliegue en la nube |
| `tests/` | Las pruebas |

## Abrirla

Desde el 14/12/2026 NEXUS-R es un **programa de escritorio**: el icono NEXUS-R abre `NEXUS-R.exe`, una ventana propia sin navegador (`nexus-r/programa/NexusR.cs`, C# con WebView2, compilado en el propio PC con `scripts/instalar-programa.ps1`). Por dentro es la misma web servida en local. Al cerrar la ventana se queda en la bandeja (para el móvil y las copias) y «Salir» lo apaga. Con el bloqueo «solo el programa», ningún navegador ni otra aplicación del PC puede abrir NEXUS: el servidor solo atiende a quien trae una clave que cambia en cada arranque y que solo pone esa ventana. Los móviles emparejados entran como siempre.

Además está **siempre encendido**: una tarea de Windows del propio usuario («NEXUS-R siempre encendido», `scripts/instalar-programa.ps1 -SiempreEncendido`) lo arranca en la bandeja al iniciar sesión y comprueba cada 5 minutos que sigue ahí. «Salir» lo apaga hasta que se abra a mano o se inicie sesión de nuevo; `-SinSiempreEncendido` quita la tarea.

El programa arranca NEXUS con el lanzador de siempre. Detrás hay un lanzador (`scripts/abrir-nexus.ps1`) que:

1. evita arrancar dos veces;
2. comprueba que nada esté roto y lo repara solo si puede (dependencias, compilación, un servidor colgado, un bloqueo viejo);
3. hace una copia de seguridad si la última tiene más de 20 horas;
4. aplica las migraciones;
5. arranca el servidor en `http://127.0.0.1:5173` y lo enseña en la ventana del programa (o en el navegador, si el programa no está instalado).

Nunca toca tus datos. Si no puede leerlos, avisa y no arranca.

A mano, sin navegador:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\abrir-nexus.ps1 -NoBrowser
```

## Desde el móvil

NEXUS-R sigue viviendo en el PC. El móvil entra por **Tailscale** (una red privada cifrada entre tus dispositivos) y solo después de emparejarlo con un código de un solo uso que se enseña como QR. Lo activa `scripts/activar-movil.ps1`. Nada que venga de fuera del PC llega a la aplicación sin pasar por ese portero.

## En internet

Está escrita una versión para Cloudflare Workers, con Cloudflare Access delante (entras con tu email y un código; NEXUS no guarda contraseñas) y un archivo separado por cada email. Desde el 14/12/2026 la decisión es que NEXUS se queda privado, así que esa versión está apagada. Se despliega con `npm run nube:desplegar` y los datos se suben con `npm run nube:subir-datos`. Está probada en local y **no se ha desplegado nunca**. Ver [Abrir al público](08-abrir-al-publico.md).

## Compartirla con otra persona

```powershell
npm run empaquetar
```

Saca una copia limpia (sin datos, sin claves, sin historial) con su instalador y con Bunker Diario, y antes de crear el zip revisa archivo por archivo que no quede ningún nombre, ruta ni identificador del dueño. Quien la recibe ejecuta `scripts/instalar-nexus.ps1`.

## Comprobar que todo funciona

```powershell
npx tsc --noEmit
```

```powershell
npm run build
```

Pruebas que no necesitan servidor:

| Comando | Qué cubre |
|---|---|
| `npm run test:regression` | El núcleo: fichas, archivos, Steam, logros |
| `npm run test:gaming` · `test:anime` · `test:stories` · `test:movies` · `test:discipline` | Cada mundo |
| `npm run test:evolution` | Historial, búsqueda, informe, insignias, misiones, galaxia, Recap, crónica y La Forja |
| `npm run test:lol` · `test:bot` | Ruleta LoL y la pestaña del bot |
| `npm run test:mobile` · `test:cloud` | El portero del móvil y la versión para internet |
| `npm run test:moments` | Los vídeos de Momentos: qué archivos se aceptan, orden, filtros y copias |
| `npm run test:programa` · `test:routine` | El bloqueo «solo el programa» y la Rutina (incluido que el observador no lee el teclado) |
| `npm run test:backups` · `test:lanzador` | Las copias y el lanzador |

Las pruebas que sí usan servidor (`test:local`, `test:anime-local`, `test:stories-local`) actúan contra la base de datos real: se ejecutan en una copia aparte, nunca sobre los datos de uso.

## Reglas que no se rompen

- Toda consulta filtra por usuario y toda escritura pasa por la comprobación de sesión y de origen.
- El servidor local no se abre a la red de ninguna otra forma que el portero del acceso móvil.
- Las migraciones ya aplicadas no se tocan.
- NEXUS solo lee de Bunker Diario y del bot. Nunca escribe en ellos.
- La Rutina nunca registra teclas ni lo que se escribe, y nada de lo que ve sale del PC.
- Desde el 14/12/2026 NEXUS es privado y de un solo usuario: no se despliega en internet ni se abre a otras personas.
