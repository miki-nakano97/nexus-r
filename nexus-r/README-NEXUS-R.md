# NEXUS-R

Portfolio personal de Miki. Proyecto activo en la carpeta NEXUS del escritorio.

## Abrir
Haz doble clic en el acceso directo NEXUS-R del escritorio. Inicia el servidor en http://127.0.0.1:5173 y abre la sesión local. Si ya está ejecutándose, lo reutiliza.

### Si algo falla, se arregla solo
El acceso directo comprueba NEXUS antes de abrirlo y repara lo que encuentre. Mientras trabaja, se ve una ventanita roja con lo que está haciendo:
- si OneDrive ha dejado programas o la compilación solo en la nube, los reinstala o recompila (unos 30 segundos o un par de minutos);
- si hay un NEXUS colgado o un bloqueo viejo, los quita;
- si aun así no arranca, te ofrece una **reparación a fondo**. Responde «Sí» y espera unos minutos.
Tus datos nunca se tocan. Si OneDrive los tiene solo en la nube y no responde, NEXUS te lo dice y no arranca: abre OneDrive, espera a que sincronice y vuelve a abrirlo. Tienes copias automáticas en Documentos\NEXUS-copias.

Reparación a fondo a mano, si la necesitas, desde PowerShell en la carpeta NEXUS:

    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\abrir-nexus.ps1 -Repair

Lo que hace en cada arranque queda en `.sites-runtime\launcher.log`.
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

- Desde el 14/12/2026, **NEXUS en internet con «Entrar con Google»**: una web abierta en la que cada persona entra con su cuenta de Google y se le crea su NEXUS, vacío y separado de los demás. Tu archivo de este PC no se toca y pasa a ser tu **cuenta original**. Pasos (los das tú; ninguno necesita enseñar una contraseña a nadie):
  1. Crea una cuenta gratis en cloudflare.com y ejecuta `npx wrangler login`.
  2. En console.cloud.google.com crea un proyecto → «Pantalla de consentimiento de OAuth» (tipo Externo, nombre NEXUS-R, tu email; solo los permisos `openid`, `email` y `profile`; los enlaces a `/privacidad` y `/condiciones` los añades cuando el paso 3 te dé la dirección de la web) → «Credenciales» → «Crear credenciales» → «ID de cliente de OAuth» → **Aplicación web**. Copia el **ID de cliente**.
  3. `npm run nube:desplegar -- --google-id <ID de cliente> --propietario <tu email de Google> --contacto <email de contacto>`. Al acabar te dice la dirección de la web y el «URI de redireccionamiento» exacto: pégalo en el cliente de Google (`https://…/auth/google/callback`).
  4. `npm run nube:clave-google` y pega el **secreto de cliente** cuando lo pida. Hasta entonces la web responde 503 y no entra nadie.
  5. `npm run nube:subir-datos -- --email <tu email de Google> --nombre <tu nombre> --psn <tu PSN>` pasa tu archivo de este PC a tu cuenta original (solo lee este PC).
  6. Entra en la web con Google, guarda otra vez tu clave de Steam en Conexiones y, si quieres, vincula Bunker Diario.
  - Mientras la pantalla de consentimiento de Google esté «En pruebas» solo entran los emails que añadas como usuarios de prueba (hasta 100). Para abrirla a cualquiera hay que pulsar «Publicar aplicación»; con solo esos tres permisos Google no suele pedir verificación (sí puede pedirla si subes un logotipo).
  - Opcionales del paso 3: `--max-cuentas <n>` (tope de cuentas; la tuya nunca se queda fuera) y `--cuota-mb <n>` (espacio para archivos por cuenta; 500 MB por defecto).
  - Cada persona puede descargar su copia y borrar su cuenta entera en Conexiones → Tu cuenta. La cuenta original no se puede borrar desde la web.
  - Las páginas de privacidad y condiciones (`app/privacidad`, `app/condiciones`) son un borrador: léelas y ajústalas antes de abrir la web al público.
- Alternativa cerrada, del 30/11/2026: en vez de Google, **Cloudflare Access** (solo entran los emails que tú pongas en su política). Desde el 30/11/2026, **NEXUS en internet**: funciona siempre, en el PC y en el móvil, aunque el PC esté apagado, y cada persona tiene su propia cuenta (su email) con su propio archivo y su propio búnker.
  1. Crea una cuenta gratis en Cloudflare y, en la carpeta de NEXUS, ejecuta `npx wrangler login`.
  2. `npm run nube:desplegar`. Crea la base de datos, el almacén de archivos y la web. R2 pide un método de pago aunque los primeros 10 GB son gratis.
  3. Cloudflare → Workers y Pages → nexus-r → Ajustes → Dominios y rutas → workers.dev → activa **Cloudflare Access**. En la política, pon los emails de las personas que pueden entrar. Copia el equipo (xxx.cloudflareaccess.com) y la etiqueta AUD.
  4. `npm run nube:desplegar -- --equipo <equipo> --aud <AUD>`.
  5. En Zero Trust → Access → Aplicaciones, añade otra aplicación para la misma dirección con la ruta `api/bunker/sync` y la política **Bypass** (Everyone). Es por donde el búnker envía su resumen, con su propia clave.
  6. `npm run nube:subir-datos -- --email tu@email.com` pasa tu archivo de este PC a tu cuenta.
  7. Entra con tu email, guarda otra vez tu clave de Steam en Conexiones y, en Conexiones → Bunker Diario, crea la clave de vínculo. Pégala en Bunker Diario 2.3 → Ajustes → NEXUS en internet.
  - En el móvil: abre la dirección y «Añadir a pantalla de inicio». Sin conexión enseña lo último que viste.
  - Cada persona que añadas en Access entra con su email, empieza con un NEXUS vacío y vincula su propio Bunker Diario.
  - Si alguna página falla por límite de CPU, el plan gratis de Workers se queda corto: el de pago cuesta 5 $/mes.

- Desde el 30/11/2026, **pasarlo a otra persona**: `npm run empaquetar` crea `Documents\Kit-NEXUS-Bunker.zip` con NEXUS y Bunker Diario sin ningún dato tuyo (ni tu archivo, ni tus claves, ni tu nombre, ni tu código de emergencia). Quien lo recibe sigue su LEEME.txt y guarda sus datos en su propio PC. Haz commit antes: el paquete sale de git.

- Desde el 2/12/2026, **Ruleta LoL** (debajo de Gaming): un campeón al azar (por posición, clase o solo los de tu lista), una build al azar (objetos, runas, hechizos y orden de habilidades; coherente o caos) y equipos al azar para jugar con amigos: 5 vs 5 en la Grieta, con una posición y un campeón para cada uno, y 4 vs 4 o 3 vs 3 en ARAM, sin posiciones y con objetos y hechizos de ARAM (el mapa se puede cambiar a mano). Con «Solo equipos» la ruleta sortea únicamente quién va con quién, sin campeones. Cada jugador puede pedir su posición antes de repartir (jungla, top…), y si a alguien no le gusta su campeón, el botón «Rerol» de su fila le saca otro solo a él. Usa los datos oficiales de Riot (Data Dragon) del parche actual.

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


