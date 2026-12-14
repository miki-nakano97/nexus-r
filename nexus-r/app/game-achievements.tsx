'use client';
import {useEffect,useMemo,useState} from 'react';
import {Eye,Gem} from 'lucide-react';
import type {Entry} from './lib/model';
import {AchievementIcon} from './chronicle';
import {rarityTier,formatPercent,shortDate,routeTo,spanLabel} from './lib/chronicle';

type Achievement={apiname:string;name:string;description:string;icon:string;iconGray:string;hidden:boolean;achieved:boolean;unlocktime:number|null;percent:number|null};
type Tab='pending'|'done'|'all';
const fmt=(n:number)=>n.toLocaleString('es-ES');

/** Cumulative unlocks over time: one series, step line, crosshair tooltip, first and last dates on the axis. */
function RouteChart({times,total,title}:{times:number[];total:number;title:string}){
 const points=useMemo(()=>routeTo(times),[times]);
 const [hover,setHover]=useState<number|null>(null);
 if(points.length<2)return null;
 // The SVG stretches to the panel (lines keep 2 px with non-scaling strokes); labels, dot and tooltip are HTML,
 // so the text stays readable from a phone to a wide screen.
 const t0=points[0].at,last=points.at(-1)!.at,t1=Math.max(last,t0+86400000);
 const x=(t:number)=>(t-t0)/(t1-t0)*1000,y=(n:number)=>(1-n/Math.max(1,total))*100;
 let path='M0,100';
 for(const p of points)path+='H'+x(p.at).toFixed(1)+'V'+y(p.count).toFixed(2);
 const area=path+'H1000V100Z';
 function move(e:React.PointerEvent<HTMLDivElement>){
  const box=e.currentTarget.getBoundingClientRect(),px=(e.clientX-box.left)/box.width*1000;
  let best=0;for(let i=0;i<points.length;i++)if(Math.abs(x(points[i].at)-px)<Math.abs(x(points[best].at)-px))best=i;
  setHover(best);
 }
 const h=hover===null?null:points[hover];
 return <figure className="route-chart">
  <figcaption><b>Tu ruta al 100 %</b><small>{fmt(points.length)} logros con fecha · {spanLabel((last-t0)/86400000)}</small></figcaption>
  <div className="route-plot">
   <span className="route-y top" aria-hidden="true">{fmt(total)}</span><span className="route-y bottom" aria-hidden="true">0</span>
   <div className="route-box" role="img" aria-label={'Logros acumulados en '+title+': del '+shortDate(t0)+' al '+shortDate(last)+', '+points.length+' de '+total+'.'} onPointerMove={move} onPointerLeave={()=>setHover(null)}>
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
     <line className="route-grid" x1={0} x2={1000} y1={0} y2={0}/>
     <path className="route-area" d={area}/>
     <path className="route-line" d={path}/>
     {h&&<line className="route-cross" x1={x(h.at)} x2={x(h.at)} y1={0} y2={100}/>}
    </svg>
    {h&&<><span className="route-dot" style={{left:x(h.at)/10+'%',top:y(h.count)+'%'}}/><div className="route-tip" role="tooltip" style={{left:'clamp(70px,'+x(h.at)/10+'%,calc(100% - 70px))'}}><b>{shortDate(h.at)}</b>{fmt(h.count)} de {fmt(total)}</div></>}
   </div>
   <span className="route-x left" aria-hidden="true">{shortDate(t0)}</span><span className="route-x right" aria-hidden="true">{shortDate(last)}</span>
  </div>
 </figure>;
}

/** Every achievement of a Steam game: dates, rarity and icons, with hidden ones masked until asked. */
export default function GameAchievements({entry}:{entry:Entry}){
 const a=entry.achievements;
 const steam=entry.platform==='Steam'&&!!entry.appid&&a?.state==='verified'&&a.total>0;
 const [rows,setRows]=useState<Achievement[]|null>(null),[failed,setFailed]=useState(false);
 const [tab,setTab]=useState<Tab|null>(null),[limit,setLimit]=useState(60),[revealed,setRevealed]=useState<Set<string>>(new Set());
 useEffect(()=>{
  if(!steam)return;
  const abort=new AbortController();setFailed(false);
  fetch('/api/achievements?view=game&appid='+entry.appid,{signal:abort.signal}).then(r=>r.ok?r.json() as Promise<{achievements?:Achievement[]}>:Promise.reject(new Error()))
   .then((d:{achievements?:Achievement[]})=>setRows(Array.isArray(d.achievements)?d.achievements:[])).catch(()=>{if(!abort.signal.aborted)setFailed(true);});
  return()=>abort.abort();
 },[steam,entry.appid,a?.unlocked,a?.checkedAt]);
 if(!steam)return null;
 const done=(rows||[]).filter(r=>r.achieved),pending=(rows||[]).filter(r=>!r.achieved).sort((x,y)=>(y.percent??-1)-(x.percent??-1)||x.name.localeCompare(y.name,'es'));
 const current:Tab=tab??(pending.length?'pending':'done');
 const list=current==='pending'?pending:current==='done'?done:[...done,...pending];
 const rare=done.filter(r=>r.percent!==null).sort((x,y)=>x.percent!-y.percent!)[0];
 const times=done.filter(r=>r.unlocktime).map(r=>r.unlocktime!*1000);
 return <section className="game-achievements" aria-labelledby={'ga-'+entry.id}>
  <div className="chron-head"><h3 id={'ga-'+entry.id}>Logros <span className="red">/ {fmt(a.unlocked)} de {fmt(a.total)}</span></h3>
   {rows&&rows.length>0&&<div className="year-chips" role="group" aria-label="Filtrar logros">
    {pending.length>0&&<button aria-pressed={current==='pending'} onClick={()=>{setTab('pending');setLimit(60);}}>Pendientes · {fmt(pending.length)}</button>}
    <button aria-pressed={current==='done'} onClick={()=>{setTab('done');setLimit(60);}}>Conseguidos · {fmt(done.length)}</button>
    <button aria-pressed={current==='all'} onClick={()=>{setTab('all');setLimit(60);}}>Todos</button>
   </div>}
  </div>
  {failed?<p className="chron-note">No se han podido cargar los logros de este juego.</p>:!rows?<p className="chron-note">Cargando logros…</p>:!rows.length?<p className="chron-note">El detalle de cada logro (fecha, rareza e icono) llegará con la próxima revisión de Steam.</p>:<>
   {times.length>1&&<RouteChart times={times} total={a.total} title={entry.title}/>}
   {rare&&<p className="ga-rare"><Gem size={15} aria-hidden="true"/> Tu logro más raro aquí: <b>«{rare.name}»</b>, solo lo tiene el {formatPercent(rare.percent!)} de los jugadores.</p>}
   {current==='pending'&&<p className="chron-note">Ordenados del más común al más raro: los primeros suelen ser los más fáciles.</p>}
   <ol className="ach-list">{list.slice(0,limit).map(r=>{const key=r.apiname,masked=r.hidden&&!r.achieved&&!revealed.has(key),tier=rarityTier(r.percent);return <li key={key} className={'ach-row'+(r.achieved?' done':'')}>
    <AchievementIcon appid={entry.appid!} icon={r.achieved?r.icon:r.iconGray||r.icon} locked={!r.achieved}/>
    <span className="ach-text"><b>{masked?'Logro oculto':r.name}</b>{masked?<button className="reveal" onClick={()=>setRevealed(s=>new Set(s).add(key))}><Eye size={13} aria-hidden="true"/> Mostrar (puede contener spoilers)</button>:r.description&&<small>{r.description}</small>}</span>
    <span className="ach-meta">{r.achieved&&<small>{r.unlocktime?shortDate(r.unlocktime*1000):'Conseguido'}</small>}{r.percent!==null&&tier&&<em className={'tier-chip tier-'+tier.id} title={tier.name+': lo tiene el '+formatPercent(r.percent)+' de los jugadores'}>{formatPercent(r.percent)}</em>}</span>
   </li>;})}</ol>
   {list.length>limit&&<button className="ranking-toggle" onClick={()=>setLimit(n=>n+120)}>Ver más ({fmt(list.length-limit)} restantes)</button>}
  </>}
 </section>;
}
