'use client';
import {BookOpen,CalendarDays,Clock3,Feather,Flame,Gamepad2,Rocket,Shuffle,Target,Trophy,Tv,ShieldCheck,Clapperboard} from 'lucide-react';
import {timeLeft,type Mission,type MissionKind} from './lib/missions';

const icons:Record<MissionKind,typeof Trophy>={hours:Clock3,days:CalendarDays,variety:Shuffle,achievements:Target,backlog:Rocket,close:Flame,perfect:Trophy,episodes:Tv,finish:Gamepad2,story:BookOpen,words:Feather,bunker:ShieldCheck,movies:Clapperboard};
const fmt=(n:number)=>n.toLocaleString('es-ES',{maximumFractionDigits:1});

export default function MissionBoard({missions,now}:{missions:Mission[];now:Date}){
 if(!missions.length)return null;
 const done=missions.filter(m=>m.done).length;
 return <section className="missions" aria-labelledby="missions-title">
  <div className="section-heading"><h2 id="missions-title">Misiones de la semana<span className="red">.</span></h2><span className="mono">{done} DE {missions.length} COMPLETADAS · {timeLeft(now).toUpperCase()}</span></div>
  <div className="mission-grid">{missions.map(m=>{
   const Icon=icons[m.kind];const shown=Math.min(m.progress,m.target);
   return <article key={m.id} className={'mission mission-'+m.world+(m.done?' done':'')}>
    <span className="mission-icon" aria-hidden="true"><Icon size={20}/></span>
    <div className="mission-text"><h3>{m.title}</h3><p>{m.detail}</p></div>
    <span className="mission-meter" role="meter" aria-valuemin={0} aria-valuemax={m.target} aria-valuenow={shown} aria-label={m.title+': '+fmt(shown)+' de '+m.target}><i style={{width:Math.min(100,m.progress/m.target*100)+'%'}}/></span>
    <footer><span>{fmt(shown)} / {m.target} {m.unit}</span><b>{m.done?'COMPLETADA · +'+m.xp+' XP':'+'+m.xp+' XP'}</b></footer>
   </article>;})}</div>
 </section>;
}
