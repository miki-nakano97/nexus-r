'use client';
import {useEffect,useRef} from 'react';
import {Sparkles,X} from 'lucide-react';
import {ranks,type NexusLevel} from './lib/level';

const fmt=(n:number)=>Math.round(n).toLocaleString('es-ES');

/** Level number inside a progress ring towards the next level. */
export function LevelRing({level,progress,size=132}:{level:number;progress:number;size?:number}){
 const r=44,c=2*Math.PI*r;
 return <span className="level-ring" style={{width:size,height:size}} aria-hidden="true">
  <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r={r} className="level-track"/><circle cx="50" cy="50" r={r} className="level-fill" strokeDasharray={c} strokeDashoffset={c*(1-Math.max(0,Math.min(1,progress)))}/></svg>
  <span><small>NIVEL</small><b>{level}</b></span>
 </span>;
}

export function LevelPanel({data}:{data:NexusLevel}){
 const sources=data.sources.filter(s=>s.count>0||s.id==='missions');
 return <section className="level-panel" aria-labelledby="level-title">
  <div className="section-heading"><h2 id="level-title">Nivel NEXUS<span className="red">.</span></h2><span className="mono">{fmt(data.xp)} XP EN TOTAL</span></div>
  <div className="level-card">
   <LevelRing level={data.level} progress={data.progress}/>
   <div className="level-main">
    <span className="eyebrow">RANGO</span>
    <strong>{data.rank}</strong>
    <p>Te faltan {fmt(data.next-data.xp)} XP para el nivel {data.level+1}{data.nextRank?' · '+data.nextRank[1]+' en el nivel '+data.nextRank[0]:''}.</p>
    <span className="level-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(data.progress*100)} aria-label={'Progreso hacia el nivel '+(data.level+1)}><i style={{width:data.progress*100+'%'}}/></span>
    <ol className="rank-ladder" aria-label="Rangos">{ranks.map(([from,name],i)=>{const next=ranks[i+1]?.[0]??Infinity;const current=data.level>=from&&data.level<next;return <li key={name} className={(data.level>=from?'reached':'')+(current?' current':'')} aria-current={current?'step':undefined}>{name}<small>{from}</small></li>;})}</ol>
   </div>
   <table className="xp-table"><caption>De dónde sale tu XP</caption>
    <thead><tr><th scope="col">Fuente</th><th scope="col">Cantidad</th><th scope="col">XP</th></tr></thead>
    <tbody>{sources.map(s=><tr key={s.id}><th scope="row">{s.label}<small>{s.each} XP cada uno</small></th><td>{fmt(s.count)}</td><td>{fmt(s.xp)}</td></tr>)}</tbody>
   </table>
  </div>
 </section>;
}

/** Sidebar: level and rank under the name, with a thin XP bar. */
export function SidebarLevel({data,open,name='Jugador'}:{data:NexusLevel;open:()=>void;name?:string}){
 return <button className="owner owner-level" onClick={open} aria-label={'Nivel '+data.level+', '+data.rank+'. Ver tu nivel'}>
  <div className="avatar" style={{['--lv' as string]:Math.round(data.progress*100)+'%'}}>{(name.trim().charAt(0)||'N').toUpperCase()}<span>{data.level}</span></div>
  <div><b>{name}</b><small>NIVEL {data.level} · {data.rank.toUpperCase()}</small><i className="owner-xp"><b style={{width:data.progress*100+'%'}}/></i></div>
 </button>;
}

/** A short celebration when the level goes up; it closes by itself. */
export function LevelUp({level,rank,newRank,close}:{level:number;rank:string;newRank:boolean;close:()=>void}){
 const latest=useRef(close);latest.current=close;
 useEffect(()=>{const t=window.setTimeout(()=>latest.current(),6500);return()=>clearTimeout(t);},[level]);
 return <div className="level-up" role="status">
  <Sparkles size={22}/>
  <span><small>¡SUBES DE NIVEL!</small><b>Nivel {level}</b>{newRank&&<em>Nuevo rango: {rank}</em>}</span>
  <button aria-label="Cerrar aviso de nivel" onClick={close}><X size={16}/></button>
 </div>;
}
