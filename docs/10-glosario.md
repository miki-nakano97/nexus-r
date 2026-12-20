# 10. Glosario

[English](en/10-glossary.md) · **Español**

Las palabras que aparecen en la documentación, en llano.

## De la web

| Término | Qué es |
|---|---|
| **Mundo** | Cada gran sección de contenido: Gaming, Anime, Películas, Historias, Disciplina |
| **Ficha** | Un elemento del archivo: un juego, una película, una historia |
| **Archivo** | La portada de NEXUS-R, y también el conjunto de todas tus fichas |
| **Crónica** | El historial de logros de Steam con su fecha real y su rareza |
| **La Forja** | La parte de Historias para escribir: capítulos, personajes, relaciones, cronología |
| **Álbum** | En Historias, las fichas del mundo de una historia repartidas en nueve secciones: personajes, aliados, antagonistas, criaturas, objetos, escenarios… |
| **Momentos** | En Historias, los vídeos de escenas de una historia, cada uno colocado en su capítulo |
| **Rutina** | La sección que enseña en qué se te va el tiempo delante del PC, con lo que apunta el observador |
| **Observador** | La parte de `NEXUS-R.exe` que apunta qué ventana tienes delante y hace capturas, que lee una IA local. Nunca registra teclas y nada sale del PC |
| **Colección** | En Gaming, una lista de juegos con el nombre que tú le pongas. Junto con los favoritos, sirve para filtrar la biblioteca |
| **Modo minimalista** | La forma de ver NEXUS con menos adornos y menos texto. Viene encendido y se cambia en Personalizar |
| **NEXUS AI** | Las preguntas sobre tu propio archivo. Las respuestas las calcula NEXUS; una IA local solo entiende la pregunta |
| **Nivel NEXUS** | Tu nivel, calculado con la experiencia que dan horas, logros, episodios, palabras, días de búnker… |
| **Programa** | `NEXUS-R.exe`: la ventana propia en la que se abre la web, sin navegador. Se queda en la bandeja y, con la tarea «siempre encendido» instalada, arranca con Windows |
| **Bloqueo «solo el programa»** | Con él, en el PC solo la ventana de NEXUS-R puede abrir la web; un navegador recibe un aviso |
| **Lanzador** | El script que abre NEXUS-R y repara lo que encuentre roto antes de arrancar |
| **Portero** | La pieza del servidor que decide qué peticiones de fuera del PC pasan (solo móviles emparejados por Tailscale) |
| **Emparejar** | Autorizar un móvil con un código de un solo uso, enseñado como QR |
| **Migración** | Un archivo que cambia la forma de la base de datos. Se aplican en orden y no se modifican una vez usadas |

## Del bot

| Término | Qué es |
|---|---|
| **Vincular** | Unir tu usuario de Discord con tu cuenta de Riot, demostrando que es tuya |
| **Reto del icono** | La forma de demostrarlo: ponerte un icono de perfil concreto que el bot comprueba |
| **Formato** | Cuántos por equipo: 5 vs 5, 4 vs 4, 3 vs 3, 2 vs 2, 1 vs 1 |
| **Lado** | Equipo Azul o Equipo Rojo |
| **Comando global** | Un comando publicado para todos los servidores donde esté el bot |
| **Vigía** | El script que mantiene el bot encendido y lo reinicia si se cae |
| **Riot ID** | Tu nombre de Riot con su etiqueta: `Nombre#TAG` |
| **Maestría** | La puntuación que LoL da por jugar mucho con un campeón |

## Del búnker

| Término | Qué es |
|---|---|
| **Búnker** | La pantalla de bloqueo, y por extensión el programa |
| **Comodín** | Un día de descanso que no suma a la racha pero no la rompe |
| **Código de emergencia** | El código que creas el primer día para poder saltarte un día de verdad necesario |
| **Clave de vínculo** | La clave que une un Bunker Diario con un NEXUS-R desplegado en internet |

## Técnicos

| Término | Qué es |
|---|---|
| **Loopback / 127.0.0.1** | La dirección con la que un PC habla consigo mismo. Lo que escucha ahí no se ve desde otra máquina |
| **Puerto** | El «número de puerta» de un programa dentro del PC: 5173 la web, 47913 el búnker, 47914 el bot, 47915 el observador |
| **WebView2** | El motor de Edge que Windows ya trae. Con él la ventana de NEXUS-R enseña la web sin abrir un navegador |
| **Ollama** | Un programa que ejecuta modelos de IA en tu propio PC. Lo usa la Rutina para leer las capturas sin enviarlas a ningún sitio |
| **DPAPI** | El cifrado de Windows atado a tu usuario. Lo que se guarda con él solo lo abre ese usuario en ese PC |
| **API** | La forma ordenada que tiene un programa de dar datos a otro |
| **Worker (Cloudflare)** | Un programa pequeño que Cloudflare ejecuta en sus servidores. La web está hecha para poder ser uno |
| **D1 / R2** | La base de datos y el almacén de archivos de Cloudflare. En local son carpetas de tu disco |
| **Miniflare** | El emulador que hace de Cloudflare dentro de tu PC |
| **Cloudflare Access** | Un control de entrada que pide tu email y un código antes de dejarte llegar a una web |
| **Tailscale** | Una red privada cifrada entre tus propios dispositivos, sin abrir puertos del router |
| **SQLite** | Una base de datos que es un único archivo |
| **Data Dragon** | El almacén público de Riot con imágenes y datos de LoL |
| **Community Dragon** | Un proyecto de la comunidad que publica los archivos del cliente de LoL |
| **Token** | Una clave larga que identifica a un programa ante un servicio. Quien la tiene, es ese programa |
| **`.env` / `.dev.vars`** | Archivos locales donde van las claves. Git los ignora |
| **Commit** | Una foto guardada del código en un momento, con un mensaje que dice qué cambió |
| **Subtree** | La forma en que este repositorio lleva dentro el historial de los otros dos |
| **DNS rebinding** | Un ataque en el que una web intenta hablar con programas de tu PC. Se corta rechazando peticiones cuyo `Host` no sea local |
