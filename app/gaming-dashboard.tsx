'use client';
import {useState} from 'react';
import type {Entry} from './lib/model';
import {formatHours,gamingGroup,gamingGroups,gamingRankings} from './lib/gaming';
export default function GamingDashboard({entries,onOpen,onFilter,filter}:{entries:Entry[];onOpen:(e:Entry)=>void;onFilter:(s:string)=>void;filter:string}){
 const [allHours,setAllHours]=useState(false),[allClosest,setAllClosest]=useState(false);
 const {mostPlayed,closest}=gamingRankings(entries);
 const unresolved=entries.filter(e=>e.platform==='Steam'&&e.achievements?.state==='unavailable');
 const pending=entries.filter(e=>e.platform==='Steam'&&(!e.achievements||e.achievements.state!=='verified')).length;
 return <section className="gaming-dashboard" aria-label="Estadísticas de Gaming">
  <div className="gaming-summary">{gamingGroups.map(group=><button key={group} className={filter===group?'selected':''} onClick={()=>onFilter(group)}><span>{group}</span><strong>{entries.filter(e=>gamingGroup(e)===group).length}</strong><small>{group==='100 %'?'Todos los logros verificados':group==='No jugados'?'Sin tiempo ni logros registrados':'Jugados, sin 100 % verificado'}</small></button>)}</div>
  <p className="gaming-note">Clasificación automática según horas y logros. {pending>0&&<>{pending} juegos con logros pendientes o no disponibles; su clasificación es provisional. </>}PlayStation usa las horas y el estado manual; no verifica el 100 %.</p>
  {unresolved.length>0&&<details className="gaming-unresolved"><summary>{unresolved.length} juegos analizados sin verificación de logros</summary><p className="gaming-note">Las horas y la clasificación siguen disponibles. Steam no aporta datos suficientes para confirmar sus logros.</p><ul>{unresolved.map(e=><li key={e.id}><button onClick={()=>onOpen(e)}>{e.title}</button><span>{e.achievements?.reason||'Datos no disponibles'}</span></li>)}</ul></details>}
  <div className="gaming-tables">
   <section><div className="ranking-heading"><h2>Más horas jugadas<span>.</span></h2><small>{mostPlayed.length} juegos</small></div>
    {mostPlayed.length?<><div className="ranking-scroll" tabIndex={0} aria-label="Tabla de horas"><table><thead><tr><th scope="col">#</th><th scope="col">Juego</th><th scope="col">Horas</th></tr></thead><tbody>{(allHours?mostPlayed:mostPlayed.slice(0,10)).map((e,i)=><tr key={e.id}><td>{i+1}</td><th scope="row"><button onClick={()=>onOpen(e)}>{e.title}<small>{e.platform} · {gamingGroup(e)}</small></button></th><td>{formatHours(e.hours)} h</td></tr>)}</tbody></table></div>{mostPlayed.length>10&&<button className="ranking-toggle" onClick={()=>setAllHours(!allHours)}>{allHours?'Ver top 10':'Ver todos ('+mostPlayed.length+')'}</button>}</>:<p className="ranking-empty">Todavía no hay horas registradas.</p>}
   </section>
   <section><div className="ranking-heading"><h2>Más cerca del 100 %<span>.</span></h2><small>STEAM</small></div>
    <p className="gaming-note">Por porcentaje de logros; en empate, menos logros pendientes. No indica la dificultad ni el tiempo restante.</p>
    {closest.length?<><div className="ranking-scroll" tabIndex={0} aria-label="Tabla de progreso de logros"><table><thead><tr><th scope="col">Juego</th><th scope="col">Progreso</th><th scope="col">Faltan</th></tr></thead><tbody>{(allClosest?closest:closest.slice(0,10)).map(e=>{const a=e.achievements!;return <tr key={e.id}><th scope="row"><button onClick={()=>onOpen(e)}>{e.title}<small>{a.unlocked} / {a.total} logros</small></button></th><td><span>{Math.floor(a.unlocked/a.total*100)} %</span><progress aria-label={'Logros de '+e.title} value={a.unlocked} max={a.total}/></td><td>{a.total-a.unlocked}</td></tr>;})}</tbody></table></div>{closest.length>10&&<button className="ranking-toggle" onClick={()=>setAllClosest(!allClosest)}>{allClosest?'Ver top 10':'Ver todos ('+closest.length+')'}</button>}</>:<p className="ranking-empty">Aparecerán juegos con logros verificados, empezados y todavía por completar.</p>}
   </section>
  </div>
 </section>;
}

