'use client';
import {useEffect,useRef,useState} from 'react';
import {Trophy,X,Pause,Play,SkipBack,SkipForward,Maximize2,ArrowUpRight} from 'lucide-react';
import type {Entry} from './lib/model';
import {achievementCount,formatDuration} from './lib/activity';
import {heroCandidates} from './lib/artwork';
import Picture from './picture';
import {sfx} from './lib/sound';

const SLIDE_MS=7000;

/** Full-screen slideshow of the 100 % games: wide art, title and numbers. Arrows, Space and Esc work. */
export default function Cinema({games,close,open}:{games:Entry[];close:()=>void;open:(e:Entry)=>void}){
 const [index,setIndex]=useState(0),[paused,setPaused]=useState(false);
 const closeButton=useRef<HTMLButtonElement>(null);
 const total=games.length,game=games[index%Math.max(1,total)];
 const go=(step:number)=>setIndex(i=>(i+step+total)%total);
 useEffect(()=>{closeButton.current?.focus();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});};},[]);
 useEffect(()=>{if(paused||total<2)return;const t=window.setTimeout(()=>go(1),SLIDE_MS);return()=>clearTimeout(t);},[index,paused,total]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.stopPropagation();close();}
   else if(e.key==='ArrowRight'){e.preventDefault();go(1);}
   else if(e.key==='ArrowLeft'){e.preventDefault();go(-1);}
   else if(e.key===' '&&(e.target as HTMLElement).tagName!=='BUTTON'){e.preventDefault();setPaused(p=>!p);}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[total,close]);
 useEffect(()=>{if(index>0||total>1)sfx.whoosh();},[index]);// eslint-disable-line react-hooks/exhaustive-deps
 // Warm the next slide's banner.
 useEffect(()=>{const next=games[(index+1)%Math.max(1,total)];if(next?.appid){const img=new Image();img.src=heroCandidates(next.cover,next.appid)[0];}},[index,games,total]);
 if(!game)return null;
 const a=game.achievements;
 return <div className="cinema" role="dialog" aria-modal="true" aria-label="Modo cine: tus juegos al 100 %">
  <div className="cinema-slide" key={game.id}>
   <span className="cinema-art" aria-hidden="true"><Picture src={game.cover} title={game.title} appid={game.platform==='Steam'?game.appid:undefined} variant="hero"/></span>
   <span className="cinema-shade" aria-hidden="true"/>
   <div className="cinema-text" aria-live="polite">
    <span className="cinema-kicker"><Trophy size={15}/> 100 %{a?' · '+achievementCount(a.total):''}</span>
    <h2>{game.title}</h2>
    <p>{formatDuration(game.hours)} jugadas · {index+1} de {total}</p>
    <button className="outline" onClick={()=>open(game)}>ABRIR FICHA <ArrowUpRight size={15}/></button>
   </div>
  </div>
  <div className="cinema-controls">
   <button aria-label="Anterior" onClick={()=>go(-1)}><SkipBack size={18}/></button>
   <button aria-label={paused?'Reanudar':'Pausar'} onClick={()=>setPaused(p=>!p)}>{paused?<Play size={18}/>:<Pause size={18}/>}</button>
   <button aria-label="Siguiente" onClick={()=>go(1)}><SkipForward size={18}/></button>
   <button aria-label="Pantalla completa" onClick={()=>void document.documentElement.requestFullscreen?.().catch(()=>{})}><Maximize2 size={17}/></button>
   <button ref={closeButton} aria-label="Salir del modo cine" onClick={close}><X size={18}/></button>
  </div>
  <div className="cinema-progress" aria-hidden="true"><i key={index+':'+paused} className={paused?'paused':''} style={{animationDuration:SLIDE_MS+'ms'}}/></div>
 </div>;
}
