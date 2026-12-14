# 10. Glosario

Las palabras que aparecen en la documentación, en llano.

## De la web

| Término | Qué es |
|---|---|
| **Mundo** | Cada gran sección de contenido: Gaming, Anime, Películas, Historias, Disciplina |
| **Ficha** | Un elemento del archivo: un juego, una película, una historia |
| **Archivo** | La portada de NEXUS-R, y también el conjunto de todas tus fichas |
| **Crónica** | El historial de logros de Steam con su fecha real y su rareza |
| **La Forja** | La parte de Historias para escribir: capítulos, personajes, relaciones, cronología |
| **Nivel NEXUS** | Tu nivel, calculado con la experiencia que dan horas, logros, episodios, palabras, días de búnker… |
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
| **Puerto** | El «número de puerta» de un programa dentro del PC: 5173 la web, 47913 el búnker, 47914 el bot |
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
