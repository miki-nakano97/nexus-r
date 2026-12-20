import {type CSSProperties} from 'react';

export function Countdown({beat,count}:{beat:number;count:number}){
 return <div className="duel-intro">
  <div className="intro-sparks" aria-hidden="true">{Array.from({length:42},(_,i)=>
   <i key={i} style={{'--angle':i*137.5+'deg','--delay':-(i%13)*.11+'s','--travel':(34+i%6*5)+'vmin'} as CSSProperties}/>)}</div>
  <div className="intro-orbit" aria-hidden="true">
   <svg viewBox="0 0 300 300" fill="none" stroke="currentColor">
    <circle cx="150" cy="150" r="141" opacity=".34"/>
    <circle cx="150" cy="150" r="126" strokeWidth="5" strokeDasharray="1 7.247"/>
    <circle cx="150" cy="150" r="111"/>
    <path d="M150 31 269 150 150 269 31 150Z" opacity=".45"/>
    {Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+45*i+' 150 150)'} d="M150 2 157 15 150 39 143 15Z" fill="#121728"/>)}
   </svg>
   <b key={beat}>{beat}</b>
  </div>
  <div className="intro-legend">Selección de campeones</div>
  <small>{count} {count===1?'jugador':'jugadores'}</small>
 </div>;
}
