'use client';
import {useEffect,useRef,useState} from 'react';
import {X,ArrowLeft,ArrowRight,Compass,Layers,Gamepad2,Flame,Clapperboard,BookOpen,ShieldCheck,History,Settings2,HardDrive,Check} from 'lucide-react';

/**
 * Guía de NEXUS: qué hay en cada mundo y, sobre todo, dónde pone cada persona sus datos.
 * Sale sola una vez (localStorage `nexus-guide`), después de elegir tu nombre, y se abre cuando
 * quieras desde la barra lateral, el botón «?» de arriba o la paleta (Ctrl/⌘+K → «Abrir la guía»).
 */
export const GUIDE_SEEN='nexus-guide';
export type GuideTarget='home'|'game'|'movie'|'discipline'|'chronicle'|'report'|'connections'|'data'|'/anime'|'/stories';
type Step={icon:React.ComponentType<{size?:number}>;kicker:string;title:string;body:string[];data:string;action?:{label:string;target:GuideTarget}};

export const GUIDE_STEPS:Step[]=[
 {icon:Compass,kicker:'BIENVENIDA',title:'Tu NEXUS en dos minutos',
  body:['NEXUS es tu archivo personal: los juegos que juegas, el anime y las películas que ves, las historias que escribes y tu disciplina diaria. Todo junto, con niveles, misiones e insignias.',
   'Te mueves con la barra de la izquierda (arriba en el móvil). Con Ctrl+K (o la lupa) buscas cualquier cosa y haces acciones rápidas.'],
  data:'Todo lo que guardes se queda en este PC. NEXUS solo sale a internet para buscar juegos, anime y películas, y para leer tu biblioteca de Steam si la conectas.'},
 {icon:Layers,kicker:'00 · ARCHIVO',title:'Archivo: tu portada',
  body:['Aquí ves lo último que has hecho («Ahora mismo»), tus cifras, la actividad reciente, las misiones de la semana y tu nivel NEXUS.',
   'No hace falta tocar nada: se rellena solo con lo que añadas en los demás mundos. Desde «Explorar mi universo» ves todo tu archivo como una galaxia.'],
  data:'Nada que poner aquí: es el resumen de todo lo demás.',action:{label:'Ir a Archivo',target:'home'}},
 {icon:Gamepad2,kicker:'01 · GAMING',title:'Gaming: Steam y PlayStation',
  body:['Steam se importa solo: en Conexiones pon tu Steam ID (los 17 números de tu perfil) y tu clave Web API, que se consigue gratis en steamcommunity.com/dev/apikey. NEXUS trae tus juegos, tus horas y tus logros, y los actualiza mientras la web está abierta.',
   'Los juegos de PlayStation, Switch u otros se añaden a mano con «Añadir juego»: título, portada, horas, estado y nota.',
   'Si juegas a League of Legends, «Ruleta LoL» (justo debajo de Gaming) te saca un campeón, una build o equipos enteros para jugar con amigos.'],
  data:'Tu clave de Steam se guarda cifrada en este PC y nunca vuelve al navegador.',action:{label:'Abrir Conexiones',target:'connections'}},
 {icon:Flame,kicker:'02 · ANIME',title:'Anime',
  body:['Busca cualquier serie (catálogo de Kitsu) y añádela. Apunta los episodios vistos y las temporadas terminadas, ponle nota y ordénala en tus estanterías.',
   'En «Mi perfil» eliges tu nombre de otaku, tu avatar y tu banner.'],
  data:'Pulsa «Añadir» en Anime y busca por el título.',action:{label:'Ir a Anime',target:'/anime'}},
 {icon:Clapperboard,kicker:'03 · PELÍCULAS',title:'Películas',
  body:['«Añadir película» busca cualquier película real y rellena sola el título, el año, la duración, la dirección, el reparto, la sinopsis y el póster.',
   'Márcala como vista o por ver, ponle nota, hazla favorita y apunta cada vez que la vuelves a ver.'],
  data:'Pulsa «Añadir película» y escribe el título. Si no la encuentra, puedes añadirla a mano.',action:{label:'Ir a Películas',target:'movie'}},
 {icon:BookOpen,kicker:'04 · HISTORIAS',title:'Historias y La Forja',
  body:['Sube tus historias en PDF para leerlas aquí o escríbelas en La Forja: capítulos que se guardan solos mientras escribes, con un objetivo diario de palabras.',
   'Cada historia tiene sus personajes (con transformaciones), relaciones, antagonistas y una cronología.'],
  data:'Pulsa «Nueva historia». El PDF y las imágenes se guardan dentro de NEXUS, en este PC.',action:{label:'Ir a Historias',target:'/stories'}},
 {icon:ShieldCheck,kicker:'05 · DISCIPLINA',title:'Disciplina con Bunker Diario',
  body:['Bunker Diario es el programa que bloquea el PC hasta que cumples tus hábitos del día. Si lo tienes instalado en este mismo PC, NEXUS lee tu racha, tu peso, tus fotos de progreso y tu entrenamiento.',
   'Cada día completado, cada pesaje y cada entrenamiento suben tu nivel y tienen su misión semanal.'],
  data:'Nada que poner: los datos los apuntas en Bunker Diario y aquí aparecen solos. NEXUS nunca cambia el búnker.',action:{label:'Ir a Disciplina',target:'discipline'}},
 {icon:History,kicker:'06 · CRÓNICA E INFORME',title:'Crónica, Informe y Recap',
  body:['La Crónica ordena tus logros de Steam por fecha: calendario, récords, rarezas y una guía de caza de los que te faltan.',
   'El Informe resume tu año, y el Recap lo cuenta en historias con una tarjeta para descargar. También están tu nivel y tus insignias.'],
  data:'Se calcula solo con lo que ya tienes.',action:{label:'Ver el Informe',target:'report'}},
 {icon:Settings2,kicker:'CONEXIONES',title:'Conexiones: tu cuenta, Steam y el móvil',
  body:['«Tu cuenta»: tu nombre y tu usuario de PSN. «Steam»: tu Steam ID y tu clave. «Móvil»: abre NEXUS en tu móvil, en casa y fuera, con Tailscale y un QR. Funciona mientras este PC está encendido.'],
  data:'Está en la barra lateral, abajo: «Conexiones».',action:{label:'Abrir Conexiones',target:'connections'}},
 {icon:HardDrive,kicker:'TUS DATOS',title:'Dónde se guarda todo',
  body:['Todo vive dentro de la carpeta donde instalaste NEXUS-R (la del acceso directo del escritorio): la base de datos y los archivos que subes están en .wrangler\\state, y la clave que cifra tu Steam en .dev.vars. Nada se guarda en internet.',
   'Copias de seguridad: NEXUS las hace solo, al arrancar y cada día, y guarda las 8 últimas en Documentos\\NEXUS-copias. En «Tus datos» ves la última, haces una al momento o eliges otra carpeta (mejor un disco externo o una carpeta de tu nube). Para volver a una, cierra NEXUS y ejecuta scripts\\restaurar-copia.ps1.'],
  data:'No borres .wrangler ni .dev.vars: son tu archivo. Si Archivo te avisa de que la copia falló (por ejemplo, falta el disco externo), revísalo en Tus datos. Si pasas NEXUS a otra persona, usa el paquete limpio, no tu carpeta.',action:{label:'Abrir Tus datos',target:'data'}},
];

export default function Tutorial({close,go}:{close:()=>void;go:(t:GuideTarget)=>void}){
 const [i,setI]=useState(0);
 const box=useRef<HTMLElement>(null);
 const step=GUIDE_STEPS[i],last=i===GUIDE_STEPS.length-1,Icon=step.icon;
 useEffect(()=>{box.current?.focus();},[i]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
   else if(e.key==='ArrowRight'){e.preventDefault();setI(n=>Math.min(n+1,GUIDE_STEPS.length-1));}
   else if(e.key==='ArrowLeft'){e.preventDefault();setI(n=>Math.max(n-1,0));}
  };
  window.addEventListener('keydown',key,true);
  return()=>window.removeEventListener('keydown',key,true);
 },[close]);
 return <div className="overlay guide-overlay" onClick={e=>{if(e.target===e.currentTarget)close();}}>
  <section ref={box} tabIndex={-1} className="modal guide" role="dialog" aria-modal="true" aria-labelledby="guide-title" aria-describedby="guide-body">
   <button className="close" aria-label="Cerrar la guía" onClick={close}><X/></button>
   <div className="eyebrow"><span/> GUÍA · {i+1} / {GUIDE_STEPS.length} · {step.kicker}</div>
   <div className="guide-head"><span className="guide-icon"><Icon size={26}/></span><h2 id="guide-title">{step.title}<span className="red">.</span></h2></div>
   <div id="guide-body">{step.body.map(p=><p key={p}>{p}</p>)}</div>
   <div className="guide-data"><b>DÓNDE PONER TUS DATOS</b><p>{step.data}</p></div>
   {step.action&&<button className="outline guide-go" onClick={()=>go(step.action!.target)}>{step.action.label} <ArrowRight size={14}/></button>}
   <nav className="guide-nav" aria-label="Pasos de la guía">
    <button className="outline" disabled={i===0} onClick={()=>setI(i-1)}><ArrowLeft size={14}/> Anterior</button>
    <ol className="guide-dots">{GUIDE_STEPS.map((s,n)=><li key={s.title}><button aria-label={'Paso '+(n+1)+': '+s.title} aria-current={n===i?'step':undefined} className={n===i?'on':''} onClick={()=>setI(n)}/></li>)}</ol>
    {last?<button className="primary" onClick={close}><Check size={14}/> Empezar</button>:<button className="primary" onClick={()=>setI(i+1)}>Siguiente <ArrowRight size={14}/></button>}
   </nav>
  </section>
 </div>;
}
