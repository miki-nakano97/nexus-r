# 1. Visión general

[English](en/01-overview.md) · **Español**

## La idea en una frase

NEXUS-R es un sitio propio donde queda registrado lo que haces en tu tiempo libre y con tu disciplina, contado como un juego: niveles, insignias, misiones y un resumen del año. Alrededor de esa web viven dos programas más, que ella enseña pero no controla.

## Las tres piezas

### NEXUS-R, la web (`nexus-r/`)

Una web que vive en tu propio PC y se abre en su propia ventana, como un programa más (`NEXUS-R.exe`). No hay que subir nada a ningún sitio: el servidor arranca en tu máquina y los datos se quedan en una carpeta de tu disco.

Tiene «mundos», cada uno con su sección:

- **Gaming**: tu biblioteca de Steam (horas y logros, traídos con tu clave de Steam) y los juegos de PlayStation que añadas a mano, con favoritos, colecciones propias y un calendario anual de lo jugado.
- **Ruleta LoL**: sortea campeón, build y equipos para League of Legends, y tiene la pestaña del bot Nexus-R.
- **Anime**: series, temporadas y episodios, con el catálogo de Kitsu.
- **Películas**: vistas y por ver, con el catálogo de Wikidata.
- **Historias**: lo que escribes (PDF, capítulos, relaciones, cronología), el álbum con las fichas de su mundo y los momentos, que son vídeos de sus escenas.
- **Disciplina**: tus días de Bunker Diario, peso, medidas y entrenamiento.
- **Rutina**: en qué se te va el tiempo delante del PC. Lo apunta un observador que vive dentro del programa y lo resume una IA que corre en tu propio ordenador. Está apagada hasta que la enciendes.

Y secciones que lo cruzan todo: **Archivo** (portada), **Crónica** (historial de logros), **Informe** (resumen del año, nivel, insignias) y **Recap**.

### Nexus-R, el bot (`bot-discord/`)

Un bot de Discord para que una comunidad organice partidas internas de League of Legends. Alguien crea una partida, la gente se apunta con un botón, el bot sortea los equipos y, cuando acaba, un jugador de cada equipo confirma quién ha ganado. Con eso lleva ranking, historial y estadísticas, por servidor.

Además une cada usuario de Discord con su cuenta de Riot (comprobando que es suya) para enseñar su rango, nivel y campeones con más maestría. Solo usa la API oficial de Riot.

### Bunker Diario (`bunker-diario/`)

Un programa de Windows que, a la hora que elijas, bloquea el PC hasta que hayas cumplido las tareas del día: marcar algo como hecho, aguantar un temporizador, hacer una foto, escribir un texto, una rutina de ejercicio o el pesaje semanal. Guarda rachas, peso y fotos de progreso.

## Cómo encajan

NEXUS-R **solo lee** de los otros dos, por una dirección local de solo lectura que cada uno ofrece. No escribe en ellos ni guarda sus datos privados. Si el bot o el búnker están apagados, la web sigue funcionando y enseña lo último que supo. El detalle está en [Cómo se hablan entre sí](05-como-se-hablan.md).

## Para quién es

- **Para una persona en su PC**: es el uso para el que nació y el que está probado a diario.
- **Para pasárselo a otra persona**: NEXUS-R trae un empaquetador (`npm run empaquetar`) que saca una copia sin ningún dato del dueño, con su instalador. Cada persona guarda lo suyo en su PC.
- **Para el público**: el bot ya es público. La web tiene escrita una versión para internet con una cuenta por persona, sin desplegar, y desde el 14/12/2026 su autor ha decidido que se queda privada. Qué faltaría: [Abrir al público](08-abrir-al-publico.md).

## Principios que se repiten en los tres

1. **Tus datos, en tu máquina.** Ninguno depende de un servicio propio en la nube.
2. **Nada de atajos con las cuentas de nadie.** Solo fuentes oficiales o públicas (API de Riot, API de Steam con tu clave, Kitsu, Wikidata). Nada de scraping ni de métodos que pongan en riesgo una cuenta.
3. **Las claves, fuera del código.** Van en archivos locales que git ignora.
4. **Copias antes de cambiar nada.** La web y el bot hacen copias automáticas y una extra antes de cada cambio de esquema.
5. **Si una pieza de fuera falla, lo demás sigue.** Una imagen que no carga, Steam que limita, el bot apagado: se avisa y se continúa.
6. **Lo más privado no sale del PC.** La Rutina nunca registra teclas, la IA que lee sus capturas es local y sus datos no se ven ni desde el móvil.

## Lo que deliberadamente no hay

- En el bot: elo interno, temporadas, torneos, MVP ni equilibrio de equipos por rango. Se dejó preparado el sitio y no se construyó.
- En la web: sincronización con PlayStation, perfil público y restauración de copias desde la propia web.
