'use client';
import {Trophy,Library,Clock3,Zap,CalendarCheck,Tv,Sparkles,Users,WandSparkles,ArrowUpRight,Gem,History,Feather,Network,Dumbbell,ShieldCheck,Camera,Clapperboard} from 'lucide-react';
import {type Badge,type BadgeId,badgeUnit,tierNames} from './lib/badges';

const icons:Record<BadgeId,typeof Trophy>={completist:Trophy,collector:Library,veteran:Clock3,marathon:Zap,streak:CalendarCheck,hunter:Gem,trajectory:History,otaku:Tv,constellation:Sparkles,creator:Users,metamorphosis:WandSparkles,quill:Feather,architect:Network,iron:Dumbbell,survivor:ShieldCheck,transformation:Camera,cinephile:Clapperboard};
// Tier metals; used only for the emblem, never for text.
export const tierColors=['#c58a5c','#c8cdd6','#e9b949','#8fd8ef','#ff304a'];
const fmt=(n:number)=>n.toLocaleString('es-ES');

export function Emblem({badge,size=64}:{badge:Badge;size?:number}){
 const Icon=icons[badge.id];const color=badge.tier>=0?tierColors[badge.tier]:'#3a3440';
 return <span className={'emblem'+(badge.tier<0?' locked':'')+(badge.tier===4?' legend':'')} style={{width:size,height:size,['--metal' as string]:color}} aria-hidden="true">
  <svg viewBox="0 0 100 100"><polygon points="50,4 91,27 91,73 50,96 9,73 9,27" className="emblem-outer"/><polygon points="50,14 82,32 82,68 50,86 18,68 18,32" className="emblem-inner"/></svg>
  <Icon size={Math.round(size*0.36)} strokeWidth={1.8}/>
 </span>;
}

export function BadgeGrid({list}:{list:Badge[]}){
 const earned=list.filter(b=>b.tier>=0).length;
 return <section className="badges" aria-labelledby="badges-title">
  <div className="section-heading"><h2 id="badges-title">Insignias NEXUS<span className="red">.</span></h2><span className="mono">{earned} DE {list.length} DESBLOQUEADAS</span></div>
  <div className="badge-grid">{list.map(b=><article key={b.id} className={'badge-card'+(b.tier<0?' locked':'')}>
   <Emblem badge={b}/>
   <div className="badge-body">
    <span className="badge-tier"><i style={{background:b.tier>=0?tierColors[b.tier]:'#3a3440'}}/>{b.tierName||'Bloqueada'}</span>
    <h3>{b.name}</h3>
    <p>{b.description}</p>
    <strong>{fmt(b.value)} <small>{badgeUnit(b,b.value)}</small></strong>
    {b.next!==null?<>
     <span className="badge-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.progress*100)} aria-label={'Progreso hacia '+b.name+' '+tierNames[b.tier+1]}><i style={{width:b.progress*100+'%'}}/></span>
     <small className="badge-next">Siguiente: {tierNames[b.tier+1]} con {fmt(b.next)} · faltan {fmt(b.next-b.value)}</small>
    </>:<small className="badge-next">Nivel máximo alcanzado</small>}
   </div>
  </article>)}</div>
 </section>;
}

/** One line on the home page: the badge closest to its next tier. */
export function BadgeTeaser({badge,open}:{badge:Badge|null;open:()=>void}){
 if(!badge||badge.next===null)return null;
 return <button className="badge-teaser" onClick={open}>
  <Emblem badge={badge} size={44}/>
  <span><small>PRÓXIMA INSIGNIA</small><b>{badge.name} {tierNames[badge.tier+1]}</b><em>{badge.next-badge.value===1?'Te falta':'Te faltan'} {fmt(badge.next-badge.value)} {badgeUnit(badge,badge.next-badge.value)} · llevas {fmt(badge.value)}</em></span>
  <span className="badge-teaser-meter" aria-hidden="true"><i style={{width:badge.progress*100+'%'}}/></span>
  <ArrowUpRight size={16}/>
 </button>;
}
