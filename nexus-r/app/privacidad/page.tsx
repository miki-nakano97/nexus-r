import type {Metadata} from 'next';
import {Contact,Legal} from '../legal';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Privacidad · NEXUS-R'};

export default function Privacidad(){
 return <Legal title="Privacidad">
  <p>NEXUS-R es un proyecto personal, gratuito y sin publicidad. Esta página explica, sin letra pequeña, qué datos se guardan cuando lo usas, para qué y cómo borrarlos. Contacto: <Contact/>.</p>

  <h2>Qué se guarda</h2>
  <ul>
   <li><b>De tu cuenta de Google:</b> solo se pide tu email y tu nombre. Viajan dentro de una cookie de sesión firmada, en tu navegador. En la base de datos tu cuenta es un identificador calculado a partir del email (no el email), con la fecha en que se creó y la última vez que entraste. NEXUS-R nunca ve tu contraseña de Google ni accede a tu correo, tus contactos o tus archivos.</li>
   <li><b>Lo que tú guardas:</b> tus juegos, anime, películas, historias con sus capítulos y personajes, el nombre y el usuario de PSN que escribas, y los archivos que subas (PDF e imágenes).</li>
   <li><b>Si conectas Steam:</b> tu SteamID, tu clave Web API de Steam (guardada cifrada) y lo que Steam devuelve de tu biblioteca: juegos, horas y logros.</li>
   <li><b>Si vinculas Bunker Diario:</b> el resumen que envía el programa desde tu PC (hábitos, rachas, peso, medidas) y las fotos de progreso que ese resumen use.</li>
  </ul>

  <h2>Para qué se usa</h2>
  <p>Solo para enseñarte tu propio archivo. No hay publicidad, ni analítica, ni perfiles públicos. Tus datos no se venden ni se ceden, y ninguna otra cuenta puede verlos.</p>

  <h2>Dónde está y quién interviene</h2>
  <ul>
   <li>El sitio, la base de datos y los archivos están alojados en Cloudflare, que actúa como proveedor técnico.</li>
   <li>Google interviene solo en el inicio de sesión.</li>
   <li>Para rellenar tu archivo, el servidor consulta servicios de terceros: Steam (con tu SteamID y tu clave, si la has guardado), Kitsu, Wikidata y Wikipedia, y los catálogos públicos de League of Legends. A estos últimos no se les envía quién eres, solo lo que buscas.</li>
   <li>Algunas imágenes (portadas, pósters, iconos) se cargan en tu navegador directamente desde esos servicios.</li>
  </ul>

  <h2>Cookies y almacenamiento del navegador</h2>
  <p>Se usa una cookie técnica de sesión (dura 30 días) y, mientras entras, otra que caduca a los 10 minutos. Tus preferencias (sonido, modo arcade, objetivo de escritura y similares) se guardan en el almacenamiento de tu navegador. No hay cookies de seguimiento ni de terceros con fines publicitarios.</p>

  <h2>Cuánto tiempo</h2>
  <p>Hasta que borres tu cuenta. Al borrarla se eliminan todas tus fichas, capítulos, archivos, tu conexión con Steam y tu vínculo con Bunker Diario.</p>

  <h2>Tus derechos</h2>
  <ul>
   <li><b>Llevarte tus datos:</b> en «Tus datos» puedes descargar una copia completa.</li>
   <li><b>Corregirlos:</b> todo lo que guardas se puede editar desde la propia web.</li>
   <li><b>Borrarlos:</b> en Conexiones → Tu cuenta → «Borrar mi cuenta». Es inmediato y no se puede deshacer.</li>
   <li>Para cualquier otra petición sobre tus datos, escribe a <Contact/>. Si vives en la Unión Europea también puedes reclamar ante tu autoridad de protección de datos.</li>
  </ul>

  <h2>Edad</h2>
  <p>NEXUS-R no está pensado para menores de 14 años.</p>

  <h2>Cambios</h2>
  <p>Si esta política cambia, se actualizará la fecha de arriba. Los cambios importantes se avisarán en la propia web.</p>
 </Legal>;
}
