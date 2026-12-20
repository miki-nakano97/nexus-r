import {useEffect,useRef,useState,type ReactNode} from 'react';
import {X,Swords,Dices,Sparkles} from 'lucide-react';
import {positionLabel,mapLabel,champSplash,champIcon} from './catalog';
import {revealOrder,type Split,type Teams,type TeamSide} from '../lib/lol';

import {Countdown} from './countdown';
import {skinArt} from './skins';

type Art={url:string;name:string};

function Portrait({id,version,skin}:{id:string;version?:string;skin?:Art}){
 const [failed,setFailed]=useState(0);
 const sources=[skin?.url,champSplash(id),version&&champIcon(version,id)].filter(Boolean);
 const src=sources[failed];
 if(!src)return null;
 return <img className={'duel-champion'+(src.endsWith('.png')?' icon':'')} alt=""
  src={src} title={skin&&failed===0?skin.name:undefined}
  onError={()=>setFailed(n=>n+1)}/>;
}

type Props={beat?:number;skinSeed?:number;split:Split|Teams;version?:string;reroll?:(side:TeamSide,index:number)=>void;shown:number;close:()=>void;children:ReactNode;instant:boolean};

export function Duel({split,shown,close,children,instant,reroll,version,beat=0,skinSeed}:Props){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const dialog=ref.current!;
  dialog.showModal();
  return ()=>dialog.close();
 },[]);
 const order=revealOrder(split),done=shown>=order.length;
 const visible=new Set(order.slice(0,shown).map(o=>o.side+o.index));
 const sides=split.red.length?(['blue','red'] as const):(['blue'] as const);
 const last=order[shown-1],next=order[shown];
 const picks='builds' in split?split:null;
 const [art,setArt]=useState<Record<string,Art>>({});
 useEffect(()=>{
  if(!picks||!version||skinSeed===undefined)return;
  let live=true;
  for(const {champion:{id}} of [...picks.blue,...picks.red]){
   void skinArt(version,id,skinSeed).then(skin=>{
    if(!live||!skin)return;
    setArt(old=>old[id]?.url===skin.url?old:{...old,[id]:skin});
   });
  }
  return ()=>{live=false;};
 },[picks,version,skinSeed]);
 const lastName=last&&picks?.[last.side][last.index].champion.name;
 return <dialog ref={ref} className={'duel'+(picks?' duel-picks':'')+(instant?' duel-instant':'')} aria-label={picks?"Reparto de campeones":"Presentación de equipos"} onCancel={e=>{e.preventDefault();close();}}>
  <div className="duel-body">
   <button className="duel-close" aria-label="Volver a la sala" onClick={close}><X size={21}/></button>
   {beat>0?<Countdown beat={beat} count={order.length}/>:<>
   <div className="duel-title">{picks?<><Sparkles size={18}/>{done?'Campeones listos':'Campeones · '+shown+' / '+order.length}</>:<><Swords size={19}/>{mapLabel[split.map]} · {split.blue.length}{split.red.length?' vs '+split.red.length:' jugadores'}</>}</div>
   <div className={'duel-field'+(sides.length===1?' solo':'')}>
    {sides.map(side=><section className={'duel-side duel-'+side} key={side}>
     <h2>{sides.length===1?'Tu equipo':side==='blue'?'Equipo azul':'Equipo rojo'}</h2>
     {split[side].map((seat,i)=>{
      const seen=visible.has(side+i),pick=picks?.[side][i];
      const active=next?.side===side&&next.index===i;
      const title=pick?.champion.name||seat.player;
      return <div key={i} className="duel-slot">
       {seen?<div className="duel-card" key={pick?.champion.id}>
        {pick?<Portrait key={art[pick.champion.id]?.url} skin={art[pick.champion.id]} id={pick.champion.id} version={version}/>:<div className="duel-portrait" aria-hidden="true" style={{backgroundPosition:(side==='blue'?'0% ':'100% ')+i*25+'%'}}/>}
        <div className="duel-id">
         <small>{seat.position?positionLabel[seat.position]:'ARAM'}{seat.wished?' ✦':''}</small>
         <strong className={title.length>16?'long':title.length>9?'medium':''}>{title}</strong>
         {pick&&<b className="duel-player">{seat.player}</b>}
        </div>
        {pick&&done&&reroll&&<button className="duel-dice" aria-label={'Cambiar campeón de '+seat.player} title={'Cambiar campeón de '+seat.player} onClick={()=>reroll(side,i)}><Dices size={17}/></button>}
       </div>:pick?<div className={'duel-wait'+(active?' active':'')}><i aria-hidden="true"/><b>{seat.player}</b></div>:<span aria-hidden="true">◇</span>}
      </div>;
     })}
    </section>)}
    {sides.length===2&&<div className="duel-vs" aria-hidden="true"><span>VS</span></div>}
   </div>
   <div className="duel-announcement" role="status">{done?'Reparto completo':last?split[last.side][last.index].player+' · '+(lastName?lastName+' · ':'')+(last.side==='blue'?'Azul':'Rojo'):'Preparando equipos'}</div>
   {done&&split.denied.length>0&&<p>Sin su posición solicitada · {split.denied.map(d=>d.player+' ('+positionLabel[d.position]+')').join(', ')}</p>}
   {done&&split.bench.length>0&&<p>Se quedan fuera · {split.bench.join(', ')}</p>}
   </>}
   <div className="roulette-actions">{children}</div>
  </div>
 </dialog>;
}
