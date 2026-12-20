import {useEffect} from 'react';
import {readPrefs,applyPrefs} from './lib/preferences';
import {Layers,Gamepad2,Flame,BookOpen,CalendarRange,History,ShieldCheck,Clapperboard,Swords,ScanEye} from 'lucide-react';

const worlds=[
 {id:'home',label:'Archivo',href:'/',Icon:Layers},
 {id:'game',label:'Gaming',href:'/?s=game',Icon:Gamepad2},
 {id:'lol',label:'Ruleta LoL',href:'/?s=lol',Icon:Swords},
 {id:'anime',label:'Anime',href:'/anime',Icon:Flame},
 {id:'movie',label:'Películas',href:'/?s=movie',Icon:Clapperboard},
 {id:'story',label:'Historias',href:'/stories',Icon:BookOpen},
 {id:'discipline',label:'Disciplina',href:'/?s=discipline',Icon:ShieldCheck},
 {id:'routine',label:'Rutina',href:'/?s=routine',Icon:ScanEye},
 {id:'chronicle',label:'Crónica',href:'/?s=chronicle',Icon:History},
 {id:'report',label:'Informe',href:'/?s=report',Icon:CalendarRange},
] as const;


type World=typeof worlds[number]['id'];

export default function WorldNav({current,navigate}:{current:World;navigate:(id:World)=>void}){
 return <nav aria-label="Mundos de NEXUS-R">
  {worlds.map(({id,label,Icon},i)=><button type="button" key={id} title={label} aria-label={label}
    aria-current={current===id?'page':undefined} className={current===id?'active':''} onClick={()=>navigate(id)}>
   <Icon size={19} aria-hidden="true"/>{label}<small aria-hidden="true">{String(i).padStart(2,'0')}</small>
  </button>)}
 </nav>;
}

export function WorldSidebar({current,canLeave,reset}:{current:'anime'|'story';canLeave:()=>boolean;reset:()=>void}){
 useEffect(()=>applyPrefs(readPrefs()),[]);
 function navigate(id:World){
  if(id===current){reset();return;}
  const target=worlds.find(w=>w.id===id);
  if(target&&canLeave())window.location.assign(target.href);
 }
 return <aside className="sidebar section-sidebar">
  <a className="brand" href="/" aria-label="NEXUS-R · Archivo" onClick={e=>{if(!canLeave())e.preventDefault();}}>
   <span className="brand-icon">N</span>NEXUS<span>-R</span><i/>
  </a>
  <span className="nav-caption">MI UNIVERSO</span>
  <WorldNav current={current} navigate={navigate}/>
  <div className="side-bottom"><div className="side-quote">NO ES UNA COLECCIÓN.<br/><b>ES MI HISTORIA.</b></div></div>
 </aside>;
}
