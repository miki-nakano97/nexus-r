'use client';
import {Trophy,Library,Clock3,Zap,CalendarCheck,Tv,Sparkles,Users,WandSparkles,ArrowUpRight,Gem,History,Feather,Network,Dumbbell,ShieldCheck,Camera,Clapperboard,Check} from 'lucide-react';
import type {SyntheticEvent} from 'react';
import {type Badge,type BadgeId,badgeUnit,tierNames,tierLore,eraNames,eraStarts,eraOf,TIER_COUNT,LEGEND} from './lib/badges';

const icons:Record<BadgeId,typeof Trophy>={completist:Trophy,collector:Library,veteran:Clock3,marathon:Zap,streak:CalendarCheck,hunter:Gem,trajectory:History,otaku:Tv,constellation:Sparkles,creator:Users,metamorphosis:WandSparkles,quill:Feather,architect:Network,iron:Dumbbell,survivor:ShieldCheck,transformation:Camera,cinephile:Clapperboard};
// Tier metals, one per tier (Bronce … NEXUS); used only for emblems and marks, never for text.
export const tierColors=['#c58a5c','#8f9ba8','#c8cdd6','#d8c98a','#e9b949','#a7d1c4','#8fd8ef','#b8f1ff','#ff304a','#c084fc','#f97316','#fde68a','#ff7ab6','#60a5fa','#a78bfa','#34d399','#e8e6ea','#ffd700','#7df9ff','#ff304a'];
const LOCKED='#3a3440';
const fmt=(n:number)=>n.toLocaleString('es-ES');
const colorOf=(tier:number)=>tier>=0?tierColors[tier]:LOCKED;
// Six spikes that poke out of the hexagon's edges (Mitos and above).
const SPIKES=Array.from({length:12},(_,k)=>{const a=(-90+k*30)*Math.PI/180,r=k%2?56:40;return (50+r*Math.cos(a)).toFixed(1)+','+(50+r*Math.sin(a)).toFixed(1);}).join(' ');

/** The emblem's frame: every era adds one ornament to the hexagon of the one before. */
function EmblemArt({tier}:{tier:number}){
 const era=eraOf(tier);
 return <svg viewBox="0 0 100 100">
  {era>=4&&<circle cx="50" cy="50" r="59" className="emblem-spin"/>}
  {era>=3&&<circle cx="50" cy="50" r="53" className="emblem-orbit"/>}
  {era>=2&&<polygon points={SPIKES} className="emblem-spikes"/>}
  <polygon points="50,4 91,27 91,73 50,96 9,73 9,27" className="emblem-outer"/>
  {era>=1&&<polygon points="50,9.5 86.4,30 86.4,70 50,90.5 13.6,70 13.6,30" className="emblem-frame"/>}
  <polygon points="50,14 82,32 82,68 50,86 18,68 18,32" className="emblem-inner"/>
 </svg>;
}

function emblemClass(tier:number){
 return 'emblem era-'+Math.max(0,eraOf(tier))+(tier<0?' locked':'')+(tier===LEGEND?' legend':'')+(tier===TIER_COUNT-1?' nexus':'');
}

export function Emblem({badge,size=64}:{badge:Badge;size?:number}){
 const Icon=icons[badge.id];
 return <span className={emblemClass(badge.tier)} style={{width:size,height:size,['--metal' as string]:colorOf(badge.tier)}} aria-hidden="true">
  <EmblemArt tier={badge.tier}/>
  <Icon size={Math.round(size*0.36)} strokeWidth={1.8}/>
 </span>;
}

/** A tier on its own, with its number instead of a badge icon (the rank strip). */
function TierMark({tier,size=40}:{tier:number;size?:number}){
 return <span className={emblemClass(tier)} style={{width:size,height:size,['--metal' as string]:colorOf(tier)}} aria-hidden="true">
  <EmblemArt tier={tier}/><b className="emblem-number">{tier+1}</b>
 </span>;
}

/** Twenty small diamonds: the badge's whole ladder at a glance. */
function Pips({badge}:{badge:Badge}){
 return <span className="badge-pips" aria-hidden="true">{tierNames.map((_,i)=><i key={i} className={i===badge.tier?'now':i<badge.tier?'on':undefined} style={i<=badge.tier?{background:tierColors[i]}:undefined}/>)}</span>;
}

/** Every tier of one badge: name, its line, the number it asks for and where you are. */
function Ladder({badge}:{badge:Badge}){
 // On opening, the list scrolls to the tier you are on (it holds twenty rows).
 const show=(e:SyntheticEvent<HTMLDetailsElement>)=>{const d=e.currentTarget,list=d.querySelector('ol'),row=d.querySelector<HTMLElement>('li.now')||d.querySelector<HTMLElement>('li.next');if(d.open&&list&&row)list.scrollTop=Math.max(0,row.offsetTop-list.offsetTop-row.offsetHeight);};
 return <details className="badge-ladder" onToggle={show}>
  <summary>Ver los {TIER_COUNT} niveles</summary>
  <ol>{badge.tiers.map((need,i)=>{
   const done=i<=badge.tier,next=i===badge.tier+1;
   return <li key={i} className={(done?'done':'')+(i===badge.tier?' now':'')+(next?' next':'')}>
    <i style={done?{background:tierColors[i]}:undefined} aria-hidden="true"/>
    <span className="badge-ladder-name"><b>{tierNames[i]}</b>{i===badge.tier?<span className="badge-ladder-state"><Check size={11} aria-hidden="true"/>Ahora</span>:done?<span className="badge-ladder-state"><Check size={11} aria-hidden="true"/><span className="sr-only">Conseguido</span></span>:next?<span className="badge-ladder-state">Faltan {fmt(need-badge.value)}</span>:null}</span>
    <em>{fmt(need)} {badgeUnit(badge,need)}</em>
    <small>{tierLore[i]}</small>
   </li>;
  })}</ol>
 </details>;
}

/** The twenty ranks grouped by era, with how many of your badges have reached each one. */
function RankStrip({list}:{list:Badge[]}){
 return <div className="rank-strip" role="group" aria-label={'Los '+TIER_COUNT+' rangos de las insignias'}>
  {eraNames.map((era,e)=>{
   const from=eraStarts[e],to=e+1<eraStarts.length?eraStarts[e+1]:TIER_COUNT;
   return <section key={era} className="rank-era">
    <h3>{era}</h3>
    <ol>{tierNames.slice(from,to).map((name,k)=>{
     const tier=from+k,reached=list.filter(b=>b.tier>=tier).length;
     return <li key={name} className={reached?'reached':'unreached'} title={tierLore[tier]}>
      <TierMark tier={tier}/>
      <b>{name}</b>
      <small>{reached?reached+(reached===1?' insignia':' insignias'):'Ninguna aún'}</small>
     </li>;
    })}</ol>
   </section>;
  })}
 </div>;
}

export function BadgeGrid({list}:{list:Badge[]}){
 const earned=list.filter(b=>b.tier>=0).length,levels=list.reduce((n,b)=>n+b.tier+1,0);
 return <section className="badges" aria-labelledby="badges-title">
  <div className="section-heading"><h2 id="badges-title">Insignias NEXUS<span className="red">.</span></h2><span className="mono">{earned} DE {list.length} DESBLOQUEADAS · {fmt(levels)} DE {fmt(list.length*TIER_COUNT)} NIVELES</span></div>
  <RankStrip list={list}/>
  <div className="badge-grid">{list.map(b=><article key={b.id} className={'badge-card'+(b.tier<0?' locked':'')}>
   <Emblem badge={b}/>
   <div className="badge-body">
    <span className="badge-tier"><i style={{background:colorOf(b.tier)}}/>{b.tierName||'Bloqueada'}<span className="badge-rank">{b.tier+1}/{TIER_COUNT}</span></span>
    <h3>{b.name}</h3>
    <p>{b.description}</p>
    <strong>{fmt(b.value)} <small>{badgeUnit(b,b.value)}</small></strong>
    <Pips badge={b}/>
    {b.next!==null?<>
     <span className="badge-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.progress*100)} aria-label={'Progreso hacia '+b.name+' '+tierNames[b.tier+1]}><i style={{width:b.progress*100+'%'}}/></span>
     <small className="badge-next">Siguiente: {tierNames[b.tier+1]} con {fmt(b.next)} · faltan {fmt(b.next-b.value)}</small>
    </>:<small className="badge-next">Nivel máximo alcanzado</small>}
    <Ladder badge={b}/>
   </div>
  </article>)}</div>
 </section>;
}

/** One line on the home page: the badge closest to its next tier. */
export function BadgeTeaser({badge,open}:{badge:Badge|null;open:()=>void}){
 if(!badge||badge.next===null)return null;
 return <button className="badge-teaser" onClick={open}>
  <Emblem badge={badge} size={44}/>
  <span><small>PRÓXIMA INSIGNIA · NIVEL {badge.tier+2} DE {TIER_COUNT}</small><b>{badge.name} {tierNames[badge.tier+1]}</b><em>{badge.next-badge.value===1?'Te falta':'Te faltan'} {fmt(badge.next-badge.value)} {badgeUnit(badge,badge.next-badge.value)} · llevas {fmt(badge.value)}</em></span>
  <span className="badge-teaser-meter" aria-hidden="true"><i style={{width:badge.progress*100+'%'}}/></span>
  <ArrowUpRight size={16}/>
 </button>;
}
