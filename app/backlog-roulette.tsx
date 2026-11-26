'use client';
import {useEffect,useRef,useState} from 'react';
import {Dices,X,ArrowUpRight} from 'lucide-react';
import type {Entry} from './lib/model';
import {achievementLabel} from './lib/model';
import {gamingGroup} from './lib/gaming';
import {formatDuration} from './lib/activity';
import {roulettePool,rouletteModes,spinSequence,spinDelays,type RouletteMode} from './lib/roulette';
import Picture from './picture';
import {artworkCandidates} from './lib/artwork';
import {sfx} from './lib/sound';
import {confetti} from './lib/confetti';

/** "¿A qué juego hoy?": a slot-machine pick from the backlog. Instant result when the system asks for less motion. */
export default function BacklogRoulette({entries,close,open}:{entries:Entry[];close:()=>void;open:(e:Entry)=>void}){
 const [mode,setMode]=useState<RouletteMode>('fresh'),[face,setFace]=useState<Entry|null>(null),[spinning,setSpinning]=useState(false),[done,setDone]=useState(false);
 const timers=useRef<number[]>([]);
 const pool=roulettePool(entries,mode);
 useEffect(()=>()=>timers.current.forEach(clearTimeout),[]);
 function spin(){
  timers.current.forEach(clearTimeout);timers.current=[];
  if(!pool.length)return;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const faces=spinSequence(pool,reduce?1:22),delays=spinDelays(faces.length);
  // Warm the browser cache so the reel shows covers, not loading labels.
  for(const f of new Set(faces)){const url=artworkCandidates(f.cover,f.platform==='Steam'?f.appid:undefined)[0];if(url){const img=new Image();img.src=url;}}
  setSpinning(true);setDone(false);
  let t=0;
  faces.forEach((f,i)=>{t+=reduce?0:delays[i];timers.current.push(window.setTimeout(()=>{setFace(f);if(i===faces.length-1){setSpinning(false);setDone(true);sfx.land();const r=document.querySelector('.roulette-reel')?.getBoundingClientRect();if(r&&!reduce)confetti({x:(r.left+r.width/2)/window.innerWidth,y:(r.top+r.height/2)/window.innerHeight,count:80});}else sfx.tick();},t));});
 }
 useEffect(()=>{setFace(null);setDone(false);},[mode]);
 return <div className="overlay"><section className="modal roulette-modal" role="dialog" aria-modal="true" aria-labelledby="roulette-title">
  <button className="close" aria-label="Cerrar la ruleta" onClick={close}><X/></button>
  <div className="eyebrow">RULETA DEL BACKLOG</div>
  <h2 id="roulette-title">¿A qué juego hoy<span className="red">?</span></h2>
  <div className="roulette-modes" role="radiogroup" aria-label="De dónde sale el juego">
   {(Object.keys(rouletteModes) as RouletteMode[]).map(m=><button key={m} role="radio" aria-checked={mode===m} className={mode===m?'selected':''} disabled={spinning} onClick={()=>setMode(m)}>
    {rouletteModes[m].label}<small>{roulettePool(entries,m).length}</small></button>)}
  </div>
  <p className="hint">{rouletteModes[mode].hint}.</p>
  <div className={'roulette-reel'+(spinning?' spinning':'')+(done?' landed':'')} aria-live="polite">
   {face?<>
    <span className="roulette-art"><Picture key={face.id} src={face.cover} title={face.title} appid={face.platform==='Steam'?face.appid:undefined}/></span>
    <span className="roulette-caption"><b>{face.title}</b><small>{gamingGroup(face)}{face.hours>0?' · '+formatDuration(face.hours):''}{face.platform==='Steam'&&face.achievements?' · '+achievementLabel(face):''}</small></span>
   </>:<span className="roulette-empty"><Dices size={46} strokeWidth={1.2}/>{pool.length?'Pulsa girar y deja que el destino elija.':'No hay juegos en este grupo.'}</span>}
  </div>
  <div className="roulette-actions">
   <button className="primary" disabled={spinning||!pool.length} onClick={spin}><Dices size={18}/> {face?'GIRAR OTRA VEZ':'GIRAR'}</button>
   {done&&face&&<button className="outline" onClick={()=>open(face)}>ABRIR FICHA <ArrowUpRight size={16}/></button>}
  </div>
 </section></div>;
}
