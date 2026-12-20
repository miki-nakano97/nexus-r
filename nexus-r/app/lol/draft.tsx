import {useEffect,useRef} from 'react';
import {Gem,Orbit,Shield,Compass,Flame,Wind,ChevronDown} from 'lucide-react';
import type {Champion} from './catalog';
import {Valley} from './astrolabe';
import {sfx} from '../lib/sound';

export type Draw={faces:Champion[];delays:number[];duration:number};

/** Match the exact reel position to each tick. The last three names fill the right edge. */
export function NameTrack({draw}:{draw:Draw}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!ref.current)return;
  const {duration,delays}=draw;
  const total=delays.reduce((a,b)=>a+b,0);
  let t=0;
  const frames=[{transform:'translateX(-300%)',offset:0}];
  const ticks:number[]=[];
  delays.forEach((delay,i)=>{
   t+=delay;
   frames.push({transform:'translateX(-'+(4+i)*100+'%)',offset:t/total});
   if(i<delays.length-1)ticks.push(window.setTimeout(()=>sfx.tick(),duration*t/total));
  });
  const animation=ref.current.animate(frames,{duration,fill:'both'});
  return ()=>{animation.cancel();ticks.forEach(clearTimeout);};
 },[draw]);
 return <div className="draft-track" aria-hidden="true">
  <ChevronDown size={20}/>
  <div ref={ref}>{draw.faces.map((c,i)=><span key={i}>{c.name}</span>)}</div>
 </div>;
}

const symbols=[Gem,Orbit,Compass,Flame,Wind,Shield];
export function Forge({name,mode}:{name?:string;mode:string}){
 return <div className="draft-forge">
  <Valley/>
  <div className="forge-seal" aria-hidden="true">
   <div className="forge-orbit">{symbols.map((Icon,i)=><i key={i} style={{transform:'rotate('+(60*i)+'deg) translateY(-98px) rotate('+(-60*i)+'deg)'}}><Icon size={20}/></i>)}</div>
   <Gem size={50} strokeWidth={1.2}/>
  </div>
  <div className="forge-text"><span className="astral-caption">Taller de builds</span>
   <h2>{name||'Campeón al azar'}</h2>
   <p>{mode==='caos'?'Mezcla libre de objetos y hechizos del mapa.':'Objetos, runas y hechizos según la clase y la posición.'}</p>
  </div>
 </div>;
}

export function Roster({count,size,sides}:{count:number;size:number;sides:number}){
 const capacity=size*sides;
 return <div className="draft-roster">
  <div><strong>{count}</strong> {count===1?'jugador':'jugadores'}<span>{count>capacity?(count-capacity)+' fuera del reparto':capacity+' plazas'}</span></div>
  <div className="draft-slots" aria-hidden="true">{Array.from({length:capacity},(_,i)=>
   <span key={i} className={(i<size?'blue':'red')+(i<(sides===1?count:Math.ceil(count/2))||i>=size&&i<size+Math.floor(count/2)?' filled':'')}/>)}</div>
 </div>;
}
