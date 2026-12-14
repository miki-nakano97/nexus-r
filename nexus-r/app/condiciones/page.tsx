import type {Metadata} from 'next';
import {Contact,Legal} from '../legal';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Condiciones · NEXUS-R'};

export default function Condiciones(){
 return <Legal title="Condiciones de uso">
  <p>NEXUS-R es un proyecto personal y gratuito para llevar un archivo de lo que juegas, ves y escribes. Al entrar aceptas estas condiciones. Contacto: <Contact/>.</p>

  <h2>Tu cuenta</h2>
  <ul>
   <li>Entras con tu cuenta de Google. La primera vez se crea tu NEXUS, vacío y solo tuyo.</li>
   <li>Eres responsable de lo que guardas y de mantener segura tu cuenta de Google.</li>
   <li>Puedes borrar tu cuenta cuando quieras desde Conexiones → Tu cuenta.</li>
  </ul>

  <h2>Uso aceptable</h2>
  <ul>
   <li>Sube solo contenido que sea tuyo o que tengas derecho a usar, y nada ilegal.</li>
   <li>No intentes entrar en cuentas ajenas, saturar el servicio ni usarlo de forma automatizada.</li>
   <li>Cada cuenta tiene un espacio limitado para archivos. Las cuentas que abusen del servicio pueden ser retiradas.</li>
  </ul>

  <h2>Servicios de terceros</h2>
  <ul>
   <li>Si guardas tu clave Web API de Steam, la usas bajo las condiciones de Steam; NEXUS-R solo la emplea para leer tu biblioteca y tus logros.</li>
   <li>Los datos de anime vienen de Kitsu; los de películas, de Wikidata y Wikipedia; los de League of Legends, de los catálogos públicos de Riot Games y de la comunidad.</li>
   <li>NEXUS-R no está respaldado por Riot Games ni refleja sus opiniones ni las de nadie implicado oficialmente en la producción o gestión de sus juegos. League of Legends y Riot Games son marcas de Riot Games, Inc.</li>
   <li>Steam, PlayStation, Discord, Google y el resto de nombres y marcas pertenecen a sus dueños. NEXUS-R no tiene relación con ellos.</li>
  </ul>

  <h2>Sin garantías</h2>
  <p>El servicio se ofrece tal cual, sin coste y sin garantía de disponibilidad. Puede fallar, cambiar o cerrarse. Descarga de vez en cuando la copia completa de tus datos en «Tus datos»: es la forma de no perder nada. En la medida en que la ley lo permita, NEXUS-R no responde de pérdidas de datos ni de daños derivados del uso del servicio.</p>

  <h2>Cambios</h2>
  <p>Estas condiciones pueden cambiar. Si el cambio es importante se avisará en la web; seguir usando NEXUS-R después significa aceptarlo.</p>
 </Legal>;
}
