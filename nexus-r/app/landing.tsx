import {inviteUrl} from './lib/discord-bot';

/**
 * Portada pública de NEXUS en internet (14/12/2026): lo que ve quien todavía no ha entrado.
 * No enseña datos de nadie: explica qué es NEXUS y ofrece entrar. Al entrar con Google por primera
 * vez se crea la cuenta, vacía y separada de las demás. Es un componente de servidor, sin JavaScript.
 */
export type EntryReason='cancelada'|'caducada'|'error'|'verificar'|'completo';
const REASONS:Record<EntryReason,string>={
 cancelada:'No se completó la entrada con Google. Puedes volver a intentarlo cuando quieras.',
 caducada:'La entrada tardó demasiado o se abrió en otra pestaña. Pulsa el botón otra vez.',
 error:'No se pudo comprobar tu cuenta de Google. Inténtalo de nuevo en un momento.',
 verificar:'Tu cuenta de Google no tiene el email verificado. Verifícalo en Google y vuelve a entrar.',
 completo:'NEXUS-R ha llegado por ahora al máximo de cuentas. Vuelve a intentarlo más adelante.',
};
export const entryReason=(value:unknown):EntryReason|null=>typeof value==='string'&&Object.hasOwn(REASONS,value)?value as EntryReason:null;

const WORLDS=[
 {name:'Gaming',tag:'STEAM + PLAYSTATION',color:'#ff304a',copy:'Tu biblioteca de Steam con horas y logros, tus juegos de PlayStation, la vitrina del 100 % y una ruleta para decidir a qué jugar.'},
 {name:'Crónica',tag:'CADA LOGRO, CON SU FECHA',color:'#e0b34c',copy:'El calendario de tus logros, tus rachas, tus rarezas y la ruta que te falta para completar cada juego.'},
 {name:'Ruleta LoL',tag:'LEAGUE OF LEGENDS',color:'#3399e8',copy:'Campeón, build y equipos al azar para tus partidas con amigos, en la Grieta o en ARAM.'},
 {name:'Anime',tag:'SERIES Y TEMPORADAS',color:'#3399e8',copy:'Lo que ves, lo que has terminado y lo que tienes pendiente, con estanterías y personajes favoritos.'},
 {name:'Películas',tag:'CINE',color:'#a87bff',copy:'Las que has visto y las que quieres ver, con tu nota, tus visionados y tus favoritas.'},
 {name:'Historias',tag:'LA FORJA',color:'#c4861e',copy:'Un taller para escribir las tuyas: capítulos con autoguardado, personajes, relaciones y cronología.'},
 {name:'Disciplina',tag:'BUNKER DIARIO',color:'#34c77b',copy:'Tus hábitos, tu racha y tu progreso físico, si usas Bunker Diario en tu PC.'},
];

/** El logotipo de Google, tal como lo piden sus normas de marca para este botón. */
function GoogleLogo(){
 return <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>;
}

export function Brand(){return <a className="landing-brand" href="/"><img src="/favicon.svg" alt="" width={28} height={28}/><b>NEXUS<span>-R</span></b></a>;}

export default function Landing({provider,reason=null,returnTo='/'}:{provider:'google'|'access';reason?:EntryReason|null;returnTo?:string}){
 const enter='/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo);
 return <div className="landing">
  <header className="landing-top"><Brand/><nav aria-label="Secciones"><a href="#mundos">QUÉ ES</a><a href="#cuenta">TU CUENTA</a><a href="#bot">EL BOT</a></nav></header>
  <main>
   <section className="landing-hero" aria-labelledby="landing-title">
    <div>
     <div className="eyebrow"><span/> TU ARCHIVO PERSONAL · GRATIS</div>
     <h1 id="landing-title">TODO LO QUE<br/><em>TE DEFINE.</em></h1>
     <p className="landing-lead">Los juegos que vives, los mundos que descubres y las historias que todavía no existen, en un solo sitio que es solo tuyo.</p>
     {reason&&<p className="landing-notice" role="alert">{REASONS[reason]}</p>}
     <div className="landing-enter">
      {provider==='google'?<a className="google-button" href={enter}><GoogleLogo/>Continuar con Google</a>:<a className="primary" href={enter}>ENTRAR</a>}
      <p className="landing-small">{provider==='google'?'La primera vez que entras se crea tu NEXUS, vacío y listo para empezar. Sin contraseñas nuevas: NEXUS nunca ve la de Google. ':''}Al entrar aceptas las <a href="/condiciones">condiciones</a> y la <a href="/privacidad">política de privacidad</a>.</p>
     </div>
    </div>
    <img className="landing-mark" src="/favicon.svg" alt="" width={330} height={330}/>
   </section>
   <section className="landing-section" id="mundos" aria-labelledby="mundos-title">
    <div className="eyebrow"><span/> SIETE MUNDOS</div>
    <h2 id="mundos-title">Un archivo para todo lo que juegas, ves y creas<span className="red">.</span></h2>
    <p>Cada mundo guarda lo suyo y todos suman: nivel, insignias, misiones semanales, tu galaxia y un resumen del año.</p>
    <ul className="landing-worlds">{WORLDS.map(w=><li key={w.name} style={{'--w':w.color} as React.CSSProperties}><small>{w.tag}</small><b>{w.name}</b><p>{w.copy}</p></li>)}</ul>
   </section>
   <section className="landing-section" id="cuenta" aria-labelledby="cuenta-title">
    <div className="eyebrow"><span/> TU CUENTA</div>
    <h2 id="cuenta-title">Cada persona, su propio NEXUS<span className="red">.</span></h2>
    <p>No hay perfiles públicos ni nada que compartir: lo que guardas solo lo ves tú.</p>
    <ul className="landing-points">
     <li><b>Separado de los demás</b><p>Tu cuenta empieza vacía y nadie más puede ver ni tocar lo que guardes en ella.</p></li>
     <li><b>Lo mínimo de Google</b><p>De tu cuenta de Google solo se usa el email y el nombre, para saber quién eres. Nada de contactos, correo ni archivos.</p></li>
     <li><b>Te lo llevas o lo borras</b><p>Puedes descargar una copia completa de tus datos y borrar tu cuenta entera cuando quieras, desde Conexiones.</p></li>
    </ul>
   </section>
   <section className="landing-section" id="bot" aria-labelledby="bot-title">
    <div className="landing-bot">
     <div><div className="eyebrow"><span/> DISCORD</div><h2 id="bot-title">Nexus-R, el bot<span className="red">.</span></h2><p>Organiza partidas de League of Legends en tu servidor: inscripción con botones, equipos al azar, resultado confirmado por los dos equipos, ranking e historial.</p></div>
     <a className="outline" href={inviteUrl()} target="_blank" rel="noopener noreferrer">AÑADIR A UN SERVIDOR</a>
    </div>
   </section>
  </main>
  <footer className="landing-foot">
   <span>NEXUS-R es un proyecto personal de fans, sin relación con Valve, Sony, Riot Games, Kitsu, Wikimedia, Discord ni Google.</span>
   <nav aria-label="Legal"><a href="/privacidad">Privacidad</a><a href="/condiciones">Condiciones</a></nav>
  </footer>
 </div>;
}
