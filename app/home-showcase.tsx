'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,BookOpen,ChevronLeft,ChevronRight,Clapperboard,Flame,Gamepad2,Play,Trophy} from 'lucide-react';
import type {Entry} from './lib/model';
import type {Target} from './lib/feed';
import {achievementCount,formatDuration,relativeDay} from './lib/activity';
import {achievementProgress,type pulse,type spotlight} from './lib/spotlight';
import {beingsOf} from './lib/album';
import Picture from './picture';

/** Eases from 0 to the target once it is known; jumps straight there when the system asks for less motion. */
export function useCountUp(target:number,duration=1400){
 const [value,setValue]=useState(0);
 useEffect(()=>{
  if(typeof window==='undefined')return;
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!target){setValue(target);return;}
  let frame=0;const start=performance.now();
  const tick=(t:number)=>{const p=Math.min(1,(t-start)/duration);setValue(target*(1-Math.pow(1-p,3)));if(p<1)frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[target,duration]);
 return value;
}
/** External poster (Kitsu) with the NEXUS placeholder when it is missing or fails. */
function Poster({src,title}:{src:string;title:string}){
 const [failed,setFailed]=useState('');
 return src&&failed!==src?<img src={src} alt="" loading="lazy" onError={()=>setFailed(src)}/>:<span className="placeholder"><span>N/R</span><small>{title}</small></span>;
}
function Counter({value,label,detail,format=(n:number)=>Math.round(n).toLocaleString('es-ES')}:{value:number;label:string;detail:string;format?:(n:number)=>string}){
 const shown=useCountUp(value);
 return <article><strong aria-label={format(value)}><span aria-hidden="true">{format(shown)}</span></strong><span>{label}</span><small>{detail}</small></article>;
}

export function PulseStrip({data}:{data:ReturnType<typeof pulse>}){
 return <section className={'pulse-strip'+(data.hasMovies?' with-movies':'')} aria-label="Tu archivo en cifras">
  <Counter value={data.hours} label="Horas de juego" detail="en toda tu biblioteca" format={n=>Math.floor(n).toLocaleString('es-ES')+' h'}/>
  <Counter value={data.games} label="Juegos" detail="Steam y PlayStation"/>
  <Counter value={data.perfect} label="Al 100 %" detail="todos los logros"/>
  <Counter value={data.episodes} label="Episodios" detail="de anime vistos"/>
  <Counter value={data.series} label="Series" detail="en tu biblioteca"/>
  {data.hasMovies&&<Counter value={data.movies} label={data.movies===1?"Película":"Películas"} detail={data.movies===1?"vista":"vistas"}/>}
  <Counter value={data.characters} label="Personajes" detail="creados por ti"/>
 </section>;
}

export function Spotlight({data,open}:{data:ReturnType<typeof spotlight>;open:(t:Target)=>void}){
 const {game,anime,story,movie}=data;
 const characters=story?beingsOf(story.entry).length:0;
 if(!game&&!anime&&!story&&!movie)return null;
 const progress=game?achievementProgress(game.entry):null;
 const ep=anime?.item;const total=ep?.media.episodes??null;
 return <section className="spotlight" aria-labelledby="spotlight-title">
  <div className="section-heading"><h2 id="spotlight-title">Ahora mismo<span className="red">.</span></h2><span className="mono">LO ÚLTIMO DE CADA MUNDO</span></div>
  <div className={'spotlight-grid'+(movie?' with-movie':'')}>
   {game&&<button className="spot spot-game" onClick={()=>open({kind:'game',id:game.entry.id})}>
    <span className="spot-art" aria-hidden="true"><Picture src={game.entry.cover} title={game.entry.title} appid={game.entry.platform==='Steam'?game.entry.appid:undefined} variant="hero"/></span>
    <span className="spot-shade" aria-hidden="true"/>
    <span className="spot-body">
     <span className="spot-kicker"><Gamepad2 size={14}/> {game.lastPlayed?'ÚLTIMA PARTIDA · '+relativeDay(game.lastPlayed).toUpperCase():'TU JUEGO MÁS JUGADO'}</span>
     <strong>{game.entry.title}</strong>
     <span className="spot-meta">{formatDuration(game.entry.hours)} en total{game.weekHours>0?' · +'+formatDuration(game.weekHours)+' esta semana':''}</span>
     {progress&&<span className="spot-meter" aria-label={progress.unlocked+' de '+progress.total+' logros'}><i style={{width:progress.percent+'%'}}/><small>{progress.unlocked} / {progress.total} logros · {progress.percent} %</small></span>}
     <span className="spot-cta">Abrir ficha <ArrowUpRight size={15}/></span>
    </span>
   </button>}
   {anime&&<button className="spot spot-anime" onClick={()=>open({kind:'anime',id:anime.item.media.id})}>
    <span className="spot-poster" aria-hidden="true"><Poster src={anime.poster} title={anime.title}/></span>
    <span className="spot-body">
     <span className="spot-kicker"><Flame size={14}/> {anime.watching?'VIENDO AHORA':'TU ÚLTIMO ANIME'}</span>
     <strong>{anime.title}</strong>
     {anime.season&&<span className="spot-meta">{anime.season}</span>}
     <span className="spot-meta">{ep!.personal.status}{ep!.personal.rating!==null?' · '+ep!.personal.rating!.toLocaleString('es-ES')+' / 10':''}</span>
     {total?<span className="spot-meter" aria-label={ep!.personal.watched+' de '+total+' episodios'}><i style={{width:Math.min(100,ep!.personal.watched/total*100)+'%'}}/><small>{ep!.personal.watched} / {total} episodios</small></span>:<span className="spot-meta">{ep!.personal.watched} episodios vistos</span>}
     <span className="spot-cta">{anime.watching?'Seguir viendo':'Ver ficha'} <ArrowUpRight size={15}/></span>
    </span>
   </button>}
   {movie&&<button className="spot spot-movie" onClick={()=>open({kind:'movie',id:movie.entry.id})}>
    <span className="spot-poster" aria-hidden="true"><Picture src={movie.entry.cover} title={movie.entry.title}/></span>
    <span className="spot-body">
     <span className="spot-kicker"><Clapperboard size={14}/> {movie.seen?'TU ÚLTIMA PELÍCULA'+(movie.last?' · '+relativeDay(movie.last+'T12:00:00').toUpperCase():''):'EN TU LISTA'}</span>
     <strong>{movie.entry.title}</strong>
     <span className="spot-meta">{[movie.year,movie.director].filter(Boolean).join(' · ')||'Película'}</span>
     <span className="spot-meta">{movie.seen?(movie.entry.rating>0?movie.entry.rating.toLocaleString('es-ES')+' / 10':'Sin nota')+(movie.times>1?' · vista '+movie.times+' veces':''):'Todavía por ver'}</span>
     <span className="spot-cta">Ver ficha <ArrowUpRight size={15}/></span>
    </span>
   </button>}
   {story&&<button className="spot spot-story" onClick={()=>story.entry.pdf?window.location.assign('/stories?story='+encodeURIComponent(story.entry.id)+'&tab=read'):open({kind:'story',id:story.entry.id})}>
    <span className="spot-poster" aria-hidden="true"><Picture src={story.entry.cover} title={story.entry.title}/></span>
    <span className="spot-body">
     <span className="spot-kicker"><BookOpen size={14}/> TU HISTORIA{story.updated?' · '+relativeDay(story.updated).toUpperCase():''}</span>
     <strong>{story.entry.title}</strong>
     <span className="spot-meta">{story.entry.genre||'Historia original'} · {characters===1?'1 personaje':characters+' personajes'}</span>
     <span className="spot-meta">{story.entry.pdf?'Manuscrito listo para leer':'Sin manuscrito todavía'}</span>
     <span className="spot-cta">{story.entry.pdf?<><Play size={14}/> Seguir leyendo</>:'Abrir historia'} <ArrowUpRight size={15}/></span>
    </span>
   </button>}
  </div>
 </section>;
}

export function PerfectShelf({games,open,seeAll,cinema}:{games:Entry[];open:(t:Target)=>void;seeAll:()=>void;cinema?:()=>void}){
 const track=useRef<HTMLDivElement>(null);
 if(!games.length)return null;
 const scroll=(dir:number)=>track.current?.scrollBy({left:dir*Math.max(280,track.current.clientWidth*0.8),behavior:'smooth'});
 return <section className="perfect-shelf" aria-labelledby="perfect-title">
  <div className="section-heading"><h2 id="perfect-title"><Trophy size={20} className="red"/><span>Vitrina del 100 %<span className="red">.</span></span></h2>
   <div className="shelf-controls"><span className="mono">{games.length} JUEGOS CON TODOS SUS LOGROS</span>
    <button aria-label="Anteriores" onClick={()=>scroll(-1)}><ChevronLeft size={18}/></button><button aria-label="Siguientes" onClick={()=>scroll(1)}><ChevronRight size={18}/></button>
    {cinema&&<button className="shelf-all shelf-cinema" onClick={cinema}><Play size={13}/> Modo cine</button>}
    <button className="shelf-all" onClick={seeAll}>Ver todos <ArrowUpRight size={14}/></button></div></div>
  <div className="shelf-track" ref={track} tabIndex={0} aria-label="Juegos completados al 100 %">
   {games.slice(0,24).map(e=><button key={e.id} className="shelf-card holo" onClick={()=>open({kind:'game',id:e.id})}><span className="holo-foil" aria-hidden="true"/>
    <span className="shelf-art"><Picture src={e.cover} title={e.title} appid={e.platform==='Steam'?e.appid:undefined}/><span className="shelf-badge"><Trophy size={12}/> 100 %</span></span>
    <strong title={e.title}>{e.title}</strong>
    <small>{achievementCount(e.achievements!.total)} · {formatDuration(e.hours)}</small>
   </button>)}
  </div>
 </section>;
}
