'use client';
import type {Entry} from './lib/model';
import {type GameEvent,playtimeSummary,achievementDays,achievementCount,describeEvent,formatDuration,relativeDay} from './lib/activity';
import GameCalendar from './game-calendar';
import ColumnChart from './column-chart';

export const shortHours=(h:number)=>h.toLocaleString('es-ES',{maximumFractionDigits:h<10?1:0})+' h';
const weekLabel=(day:string)=>new Date(day+'T00:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});

export default function GamingActivity({events,entries,onOpen,platform='Todas'}:{platform?:string;events:GameEvent[]|null;entries:Entry[];onOpen:(e:Entry)=>void}){
 if(!events)return <section className="gaming-activity" aria-busy="true"><p className="gaming-note">Cargando tu historial…</p></section>;
 const s=playtimeSummary(events);
 const byId=new Map(entries.map(e=>[e.id,e]));
 const gameButton=(id:string,name:string)=>byId.has(id)?<button onClick={()=>onOpen(byId.get(id)!)}>{byId.get(id)!.title}</button>:<span>{name}</span>;
 return <section className="gaming-activity" aria-labelledby="activity-title">
  <div className="ranking-heading"><h2 id="activity-title">Tu actividad<span>.</span></h2><small>{s.first?'REGISTRADA DESDE EL '+new Date(s.first).toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'}).toUpperCase():'HISTORIAL NUEVO'}</small></div>
  <GameCalendar entries={entries} platform={platform} onOpen={onOpen}/>
  {!events.length?<div className="activity-empty"><strong>Tu historial empieza ahora.</strong><p>Steam solo informa del total de horas de cada juego. Desde hoy, NEXUS-R guarda lo que cambia entre sincronizaciones: las horas que juegues y los logros que consigas aparecerán aquí.</p></div>:<>
   <div className="activity-tiles">
    <article><span>Esta semana</span><strong>{formatDuration(s.weekHours)}</strong><small>{s.weekGames===1?'1 juego':s.weekGames+' juegos'} · últimos 7 días</small></article>
    <article><span>Últimos 30 días</span><strong>{formatDuration(s.monthHours)}</strong><small>tiempo de juego registrado</small></article>
    <article><span>Racha</span><strong>{s.streak===1?'1 día':s.streak+' días'}</strong><small>seguidos con partidas</small></article>
    <article><span>Logros nuevos</span><strong>{s.newAchievements.toLocaleString('es-ES')}</strong><small>en los últimos 30 días</small></article>
   </div>
   <div className="activity-grid">
    <ColumnChart id="weekly-title" title="Horas por semana" subtitle="Últimas 12 semanas" format={formatDuration} axisFormat={shortHours} tableHeader={['Semana','Horas']}
     columns={s.weeks.map((w,i)=>({key:w.start,label:'Semana del '+weekLabel(w.start),axisLabel:i%3===2?weekLabel(w.start):'',value:w.hours}))}/>
    <section className="activity-list" aria-labelledby="recent-title">
     <h3 id="recent-title">Jugado recientemente</h3>
     {s.recent.length?<ul>{s.recent.slice(0,8).map(r=><li key={r.game}>{gameButton(r.game,r.title)}<span>{formatDuration(r.hours)} · {relativeDay(r.last)}</span></li>)}</ul>:<p className="gaming-note">Nada en los últimos 14 días.</p>}
    </section>
   </div>
   {s.achievements.length>0&&<section className="activity-list activity-achievements" aria-labelledby="achievements-title">
    <h3 id="achievements-title">Logros recientes</h3>
    <ul>{achievementDays(s.achievements).slice(0,8).map(({event:e,gained,perfect})=><li key={e.id} className={perfect?'perfect':''}>{gameButton(e.game,e.title)}<span>{gained?("+"+achievementCount(gained)+(perfect?" · 100 % conseguido":" · "+e.total+" en total")):describeEvent(e)} · {relativeDay(e.at)}</span></li>)}</ul>
   </section>}
  </>}
  <p className="gaming-note">Las horas se anotan al sincronizar con Steam: al abrir NEXUS-R y cada 15 minutos con la web abierta. Si juegas con la web cerrada, esa sesión aparece el día que vuelves a abrirla.</p>
 </section>;
}
