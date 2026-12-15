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

/** The same ten doors on every NEXUS-R page, so Anime and Historias never feel like separate sites. */
export default function WorldNav({current}:{current:typeof worlds[number]['id']}){
 return <nav className="world-nav" aria-label="Mundos de NEXUS-R">
  {worlds.map(({id,label,href,Icon})=><a key={id} href={href} aria-current={id===current?'page':undefined} title={label}><Icon size={15} aria-hidden="true"/><span>{label}</span></a>)}
 </nav>;
}
