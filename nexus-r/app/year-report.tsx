'use client';
import {useState} from 'react';
import type {Entry} from './lib/model';
import type {Archive} from './anime/model';
import {type ActivityData,achievementCount,formatDuration} from './lib/activity';
import {monthNames,reportYears,yearReport} from './lib/report';
import type {Target} from './lib/feed';
import ColumnChart from './column-chart';
import type {AchievementLog} from './lib/chronicle';
import type {WritingEvent} from './lib/writing';
import {shortHours} from './gaming-activity';

const longDate=(iso:string)=>new Date(iso).toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'});
const days=(n:number)=>n===1?'1 día':n+' días';

export default function YearReport({entries,activity,anime,log=null,writing=[],loading,open}:{entries:Entry[];activity:ActivityData|null;anime:Archive|null;log?:AchievementLog|null;writing?:WritingEvent[];loading:boolean;open:(t:Target)=>void}){
 const years=reportYears(activity,anime,undefined,log,entries);
 const [year,setYear]=useState(years[0]);
 const r=yearReport(year,entries,activity,anime,log,writing);
 const nothing=!r.gaming.hours&&!r.gaming.achievements&&!r.anime.episodes&&!r.anime.completed&&!r.stories.edited&&!r.stories.words&&!r.movies.viewings;
 return <div className="year-report">
  <div className="collection-heading"><div><div className="eyebrow">ARCHIVO / 04</div><h1>Informe {year}<span>.</span></h1><p>Tu año en NEXUS-R: lo que has jugado, visto y escrito.</p></div>
   {years.length>1&&<label className="report-year">AÑO<select value={year} onChange={e=>setYear(Number(e.target.value))}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>}</div>
  {loading?<p className="gaming-note">Preparando tu informe…</p>:<>
  <p className="gaming-note report-coverage">{r.since.achievements?'Los logros llevan su fecha real de Steam desde el '+longDate(r.since.achievements)+'. ':''}{r.since.gaming?'Las horas se registran desde el '+longDate(r.since.gaming)+'. ':'Las horas empiezan a registrarse con la próxima sincronización de Steam. '}{r.since.anime?'La actividad de anime, desde el '+longDate(r.since.anime)+'. ':''}Las horas anteriores no se reconstruyen: Steam solo da totales.</p>
  {nothing&&<div className="activity-empty"><strong>Aún no hay actividad registrada en {year}.</strong><p>Juega, avanza un anime o edita una historia y este informe empezará a llenarse.</p></div>}
  <section className="report-section" aria-labelledby="report-summary">
   <h2 id="report-summary" className="sr-only">Resumen de {year}</h2>
   <div className="activity-tiles report-tiles">
    <article><span>Horas jugadas</span><strong>{formatDuration(r.gaming.hours)}</strong><small>{r.gaming.games===1?'1 juego':r.gaming.games+' juegos'}</small></article>
    <article><span>Logros</span><strong>{r.gaming.achievements.toLocaleString('es-ES')}</strong><small>{r.gaming.perfect.length===1?'1 juego al 100 %':r.gaming.perfect.length+' juegos al 100 %'}</small></article>
    <article><span>Episodios</span><strong>{r.anime.episodes.toLocaleString('es-ES')}</strong><small>{r.anime.completed===1?'1 obra completada':r.anime.completed+' obras completadas'}</small></article>
    <article><span>Mes más activo</span><strong>{r.busiest>=0?monthNames[r.busiest]:'—'}</strong><small>{r.busiest>=0?days(r.daysPerMonth[r.busiest])+' con actividad':'sin actividad todavía'}</small></article>
   </div>
  </section>
  <div className="activity-grid">
   <ColumnChart id="report-days" title="Días con actividad" subtitle={'Por mes · '+year} format={days} axisFormat={v=>String(Math.round(v))} tableHeader={['Mes','Días']}
    columns={r.daysPerMonth.map((v,i)=>({key:String(i),label:monthNames[i],axisLabel:monthNames[i].slice(0,3),value:v}))}/>
   <section className="activity-list" aria-labelledby="report-top-games">
    <h3 id="report-top-games">Juegos con más horas</h3>
    {r.gaming.top.length?<ol>{r.gaming.top.map(g=><li key={g.game}><button onClick={()=>open({kind:'game',id:g.game})}>{g.title}</button><span>{formatDuration(g.hours)}</span></li>)}</ol>:<p className="gaming-note">Sin horas registradas en {year}.</p>}
   </section>
  </div>
  <div className="activity-grid">
   <ColumnChart id="report-hours" title="Horas jugadas" subtitle={'Por mes · '+year} format={formatDuration} axisFormat={shortHours} tableHeader={['Mes','Horas']}
    columns={r.gaming.months.map((v,i)=>({key:String(i),label:monthNames[i],axisLabel:monthNames[i].slice(0,3),value:v}))}/>
   <section className="activity-list" aria-labelledby="report-perfect">
    <h3 id="report-perfect">Juegos llevados al 100 %</h3>
    {r.gaming.perfect.length?<ul>{r.gaming.perfect.map(e=><li key={e.id} className="perfect"><button onClick={()=>open({kind:'game',id:e.game})}>{e.title}</button><span>{achievementCount(e.delta)} · {longDate(e.at)}</span></li>)}</ul>:<p className="gaming-note">Ninguno registrado en {year}.</p>}
   </section>
  </div>
  <div className="activity-grid">
   <ColumnChart id="report-episodes" title="Episodios vistos" subtitle={'Por mes · '+year} format={v=>v===1?'1 episodio':v+' episodios'} axisFormat={v=>String(Math.round(v))} tableHeader={['Mes','Episodios']}
    columns={r.anime.months.map((v,i)=>({key:String(i),label:monthNames[i],axisLabel:monthNames[i].slice(0,3),value:v}))}/>
   <section className="activity-list" aria-labelledby="report-anime">
    <h3 id="report-anime">Animes mejor valorados</h3>
    {r.anime.topRated.length?<ol>{r.anime.topRated.map(x=><li key={x.media.id}><button onClick={()=>open({kind:'anime',id:x.media.id})}>{x.media.title}</button><span>{x.personal.rating!.toLocaleString('es-ES')} / 10</span></li>)}</ol>:<p className="gaming-note">Sin animes completados y puntuados en {year}.</p>}
    {r.anime.genres.length>0&&<p className="report-genres"><b>Géneros:</b> {r.anime.genres.map(([g,n])=>g+' ('+n+')').join(' · ')}</p>}
   </section>
  </div>
  {(r.movies.viewings>0||r.totals.movies>0)&&<div className="activity-grid">
   <ColumnChart id="report-movies" title="Películas vistas" subtitle={'Por mes · '+year+' · '+(r.movies.films===1?'1 película':r.movies.films+' películas')+(r.movies.viewings>r.movies.films?', '+r.movies.viewings+' visionados':'')+' · '+r.movies.hours.toLocaleString('es-ES')+' h'} format={v=>v===1?'1 película':v+' películas'} axisFormat={v=>String(Math.round(v))} tableHeader={['Mes','Visionados']}
    columns={r.movies.months.map((v,i)=>({key:String(i),label:monthNames[i],axisLabel:monthNames[i].slice(0,3),value:v}))}/>
   <section className="activity-list" aria-labelledby="report-films">
    <h3 id="report-films">Películas mejor valoradas</h3>
    {r.movies.topRated.length?<ol>{r.movies.topRated.map(e=><li key={e.id}><button onClick={()=>open({kind:'movie',id:e.id})}>{e.title}</button><span>{e.rating.toLocaleString('es-ES')} / 10</span></li>)}</ol>:<p className="gaming-note">Sin películas vistas y puntuadas en {year}.</p>}
    {r.movies.genres.length>0&&<p className="report-genres"><b>Géneros:</b> {r.movies.genres.map(([g,n])=>g+' ('+n+')').join(' · ')}</p>}
   </section>
  </div>}
  <section className="report-section" aria-labelledby="report-totals">
   <div className="section-heading"><h2 id="report-totals">Desde siempre<span className="red">.</span></h2><span className="mono">TOTALES DE TU ARCHIVO</span></div>
   <div className="activity-tiles report-tiles">
    <article><span>Biblioteca</span><strong>{r.totals.games.toLocaleString('es-ES')}</strong><small>{shortHours(r.totals.hours)} en total · {r.totals.perfect} al 100 %</small></article>
    <article><span>Anime</span><strong>{r.totals.anime}</strong><small>series · {r.totals.episodes.toLocaleString('es-ES')} episodios vistos</small></article>
    <article><span>Historias</span><strong>{r.totals.stories}</strong><small>{r.stories.characters} personajes · {r.stories.transformations} transformaciones</small></article>
    {r.totals.movies+r.totals.watchlist>0&&<article><span>Películas</span><strong>{r.totals.movies}</strong><small>{r.totals.movies===1?'vista':'vistas'} · {r.totals.watchlist} por ver</small></article>}
    <article><span>Historias editadas</span><strong>{r.stories.edited}</strong><small>en {year}</small></article>
    <article><span>Palabras escritas</span><strong>{r.stories.words.toLocaleString('es-ES')}</strong><small>{days(r.stories.writingDays)} en La Forja</small></article>
   </div>
  </section>
  </>}
 </div>;
}
