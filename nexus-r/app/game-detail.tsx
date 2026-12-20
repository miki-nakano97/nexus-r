'use client';
import {ExternalLink,Settings2,Trash2,Trophy} from 'lucide-react';
import type {Entry} from './lib/model';
import {achievementLabel} from './lib/model';
import {gamingGroup} from './lib/gaming';
import {type GameEvent,gameHistory,describeEvent,formatDuration,relativeDay,startOfWeek,localDay} from './lib/activity';
import {achievementProgress} from './lib/spotlight';
import ColumnChart from './column-chart';
import {shortHours} from './gaming-activity';
import Picture from './picture';
import GameAchievements from './game-achievements';

const weekLabel=(day:string)=>new Date(day+'T00:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});

/** Hours per week for one game over the last 12 weeks. */
function weeklyHours(events:GameEvent[],game:string,now=new Date()){
 const current=startOfWeek(now);
 return Array.from({length:12},(_,i)=>{
  const start=new Date(current);start.setDate(start.getDate()-(11-i)*7);const end=new Date(start);end.setDate(end.getDate()+7);
  return {start:localDay(start),hours:events.filter(e=>e.game===game&&e.kind==='playtime'&&Date.parse(e.at)>=start.getTime()&&Date.parse(e.at)<end.getTime()).reduce((n,e)=>n+e.delta,0)};
 });
}

export default function GameDetail({entry,events,busy,edit,remove,organization}:{organization?:React.ReactNode;entry:Entry;events:GameEvent[]|null;busy:boolean;edit:()=>void;remove:()=>void}){
 const progress=achievementProgress(entry);
 const history=events?gameHistory(events,entry.id,12):[];
 const played=events?.filter(e=>e.game===entry.id&&e.kind==='playtime')||[];
 const last=played.reduce<string|null>((m,e)=>!m||e.at>m?e.at:m,null);
 const week=played.filter(e=>Date.now()-Date.parse(e.at)<7*86400000).reduce((n,e)=>n+e.delta,0);
 const weeks=weeklyHours(events||[],entry.id);
 const steam=entry.platform==='Steam'&&entry.appid;
 return <div className="game-detail">
  <header className="gd-hero">
   <span className="gd-art" aria-hidden="true"><Picture src={entry.cover} title={entry.title} appid={steam?entry.appid:undefined} variant="hero"/></span>
   <span className="gd-shade" aria-hidden="true"/>
   <div className="gd-title">
    <div className="eyebrow">{entry.platform.toUpperCase()} / {gamingGroup(entry).toUpperCase()}</div>
    <h2 id="detail-title">{entry.title}</h2>
    {entry.rating>0&&<span className="gd-rating">{entry.rating.toLocaleString('es-ES')} / 10</span>}
   </div>
  </header>
  {organization}
  <div className="gd-stats">
   <article><span>Horas totales</span><strong>{formatDuration(entry.hours)}</strong></article>
   <article><span>Esta semana</span><strong>{week>0?formatDuration(week):'—'}</strong></article>
   <article><span>Última partida</span><strong>{last?relativeDay(last):'—'}</strong></article>
   <article className="gd-achievements"><span>Logros</span>
    {progress?<><strong>{progress.percent} %{progress.percent===100&&<Trophy size={18} className="red" aria-label="Completado al 100 %"/>}</strong>
     <span className="gd-meter" role="meter" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.unlocked} aria-label="Logros desbloqueados"><i style={{width:progress.percent+'%'}}/></span>
     <small>{progress.unlocked} de {progress.total}</small></>:<small className="gd-muted">{entry.platform==='Steam'?achievementLabel(entry):'PlayStation: sin verificación de trofeos'}</small>}
   </article>
  </div>
  <div className="gd-actions">
   <button className="outline" onClick={edit}>EDITAR FICHA <Settings2 size={16}/></button>
   {steam&&<a className="outline" href={'https://store.steampowered.com/app/'+entry.appid} target="_blank" rel="noreferrer">VER EN STEAM <ExternalLink size={14}/></a>}
  </div>
  <div className="gd-columns">
   <div>
    <h3>Notas</h3>
    <p className="synopsis">{entry.synopsis||'Todavía no hay notas sobre este juego. Añádelas desde Editar ficha.'}</p>
    <h3>Historial <span className="red">/ {history.length===12?'últimos 12':history.length}</span></h3>
    {!events?<p className="hint">Cargando historial…</p>:history.length?<ul className="game-history">{history.map(e=><li key={e.id}><span>{relativeDay(e.at)}</span>{describeEvent(e)}</li>)}</ul>:<p className="hint">Todavía no hay cambios registrados en este juego. Aparecerán cuando juegues o consigas logros.</p>}
   </div>
   {played.length>0&&<ColumnChart id={'gd-weeks-'+entry.id} title="Horas por semana" subtitle="Últimas 12 semanas" format={formatDuration} axisFormat={shortHours} tableHeader={['Semana','Horas']}
    columns={weeks.map((w,i)=>({key:w.start,label:'Semana del '+weekLabel(w.start),axisLabel:i%4===3?weekLabel(w.start):'',value:w.hours}))}/>}
  </div>
  <GameAchievements entry={entry}/>
  <button className="delete" disabled={busy} onClick={remove}><Trash2 size={15}/> Eliminar ficha</button>
 </div>;
}
