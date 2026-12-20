'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,ChevronDown,ArrowUpRight} from 'lucide-react';
import {localDay,formatDuration,achievementCount,type GameEvent} from './lib/activity';
import {fetchYear,gameCalendar} from './lib/game-calendar';
import type {Entry} from './lib/model';

type Props={entries:Entry[];platform:string;onOpen:(game:Entry)=>void};
const dateLabel=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});
const summary=(hours:number,unlocks:number)=>formatDuration(hours)+' · '+achievementCount(unlocks);
export default function GameCalendar(props:Props){
 const [open,setOpen]=useState(false);
 return <section className="gc">
  <button className="gc-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}>
   <CalendarDays size={18}/>Calendario anual<ChevronDown size={17}/>
  </button>
  {open&&<YearView {...props}/>}
 </section>;
}

function YearView({entries,platform,onOpen}:Props){
 const now=new Date(),current=now.getFullYear(),today=localDay(now);
 const [year,setYear]=useState(current),[first,setFirst]=useState<string|null>(null);
 const [events,setEvents]=useState<GameEvent[]|null>(null),[failed,setFailed]=useState(false),[attempt,retry]=useState(0);
 const [selected,select]=useState(''),[monthIndex,setMonth]=useState<number|null>(null);
 useEffect(()=>{
  const request=new AbortController();
  setFailed(false);setEvents(null);select('');setMonth(null);
  const timeout=setTimeout(()=>request.abort(),45000);
  let live=true;
  fetchYear(year,request.signal).then(result=>{
   if(live){setFirst(result.first);setEvents(result.events);}
  }).catch(()=>{if(live)setFailed(true);}).finally(()=>clearTimeout(timeout));
  return ()=>{live=false;clearTimeout(timeout);request.abort();};
 },[year,attempt]);
 const byId=useMemo(()=>new Map(entries.map(e=>[e.id,e])),[entries]);
 const data=useMemo(()=>{
  const list=(events??[]).filter(e=>platform==='Todas'||(byId.get(e.game)?.platform??(e.source==='steam'?'Steam':'PlayStation'))===platform);
  return gameCalendar(list,year,new Date(today+'T12:00:00'));
 },[events,year,byId,platform,today]);
 const since=first?localDay(first):null;
 const start=since?Math.min(current,Number(since.slice(0,4))):current;
 const index=monthIndex??data.months.findLastIndex(m=>m.days.length>0);
 const month=data.months[index<0?(year===current?now.getMonth():0):index];
 const day=data.days.get(selected)??month.days.at(-1);
 const map=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=map.current;
  if(!el)return;
  const center=()=>{
   if(el.scrollWidth<=el.clientWidth)return;
  const cell=el.querySelector('[aria-pressed=true]')??el.children[data.grid.months[data.months.indexOf(month)].week];
  if(cell)el.scrollLeft+=cell.getBoundingClientRect().left-el.getBoundingClientRect().left-el.clientWidth/2;
  };
  const observer=new ResizeObserver(center);
  observer.observe(el);center();
  return ()=>observer.disconnect();
 },[data,month,day]);
 const pick=(date:string)=>{select(date);setMonth(Number(date.slice(5,7))-1);};
 return <div className="gc-body">
  <div className="gc-head">
   <select aria-label="Año de actividad" value={year} onChange={e=>setYear(Number(e.target.value))}>
    {Array.from({length:current-start+1},(_,i)=><option key={i}>{current-i}</option>)}
   </select>
   {events&&<span>{summary(data.hours,data.unlocks)} · {data.days.size} {data.days.size===1?'día activo':'días activos'}</span>}
  </div>
  {failed?<p role="alert">No se pudo cargar el año. <button onClick={()=>retry(attempt+1)}>Reintentar</button></p>:!events?<p role="status">Cargando actividad…</p>:!since?<p>Aún no hay registros de actividad.</p>:<>
   <div ref={map} className="gc-map" aria-label="Actividad anual por semanas">
    {data.grid.weeks.map(week=><div key={week[0].day}>{week.map(cell=>{
     const d=data.days.get(cell.day);
     if(!d)return <span key={cell.day} className={!cell.inYear||cell.future?'gc-blank':cell.day<since?'gc-early':''}/>;
     const label=dateLabel(cell.day)+' · '+summary(d.hours,d.unlocks);
     return <button key={cell.day} tabIndex={-1} type="button" className={'gc-level-'+cell.level} aria-pressed={cell.day===day?.date}
      aria-label={label} title={label} onClick={()=>pick(cell.day)}/>;
    })}</div>)}
   </div>
   <div className="gc-months" role="group" aria-label="Mes de actividad">
    {data.months.map((m,i)=><button key={i} aria-label={m.label} aria-pressed={month===m}
     disabled={localDay(new Date(year,i,1))>today||localDay(new Date(year,i+1,0))<since}
     onClick={()=>{setMonth(i);select('');}}>{m.label.slice(0,3)}</button>)}
   </div>
   <div className="gc-key"><span>Menos</span>{[1,2,3,4].map(n=><i key={n} className={'gc-level-'+n}/>)}<span>Más horas</span><span><i className="gc-level-0"/>Solo logros</span><span><i className="gc-early"/>Sin historial</span></div>
   <div className="gc-head"><strong>{month.label}</strong><span>{summary(month.hours,month.unlocks)}</span></div>
   {month.days.length?<div className="gc-days" role="group" aria-label="Días con actividad">
    {month.days.map(d=><button key={d.date} aria-label={dateLabel(d.date)} aria-pressed={day===d} onClick={()=>pick(d.date)}>{Number(d.date.slice(-2))}</button>)}
   </div>:<p>No hay actividad registrada este mes para esta selección.</p>}
   {day&&<div className="gc-detail" aria-live="polite">
    <div className="gc-head"><strong>{dateLabel(day.date)}</strong><span>{summary(day.hours,day.unlocks)}</span></div>
    {[...day.games.values()].sort((a,b)=>b.hours-a.hours||b.unlocks-a.unlocks).map(g=>{
     const entry=byId.get(g.id);
     return <div className="gc-game" key={g.id}>
      {entry?<button onClick={()=>onOpen(entry)}>{entry.title}<ArrowUpRight size={14}/></button>:<span>{g.title}</span>}
      <span>{summary(g.hours,g.unlocks)}{g.perfect?' · 100 %':''}</span>
     </div>;
    })}
   </div>}
   <p className="gaming-note">Historial desde el {new Date(first!).toLocaleDateString('es-ES')}. Cada cambio se cuenta el día en que NEXUS lo registró. Los días vacíos no tienen cambios registrados.</p>
  </>}
 </div>;
}
