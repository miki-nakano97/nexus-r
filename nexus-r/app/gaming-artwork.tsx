'use client';
import {useState,useRef,useEffect} from 'react';
import type {Entry} from './lib/model';
import {preloadImage} from './lib/preload';
import {artworkCandidates} from './lib/artwork';
export default function GamingArtwork({entries,edit}:{entries:Entry[];edit:(x:Entry)=>void}){
 const [busy,setBusy]=useState(false),[done,setDone]=useState(0),[failed,setFailed]=useState<Entry[]>([]),[total,setTotal]=useState(0);const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 async function scan(){setBusy(true);setDone(0);setFailed([]);const games=entries.filter(x=>x.kind==='game');setTotal(games.length);let index=0;
  await Promise.all(Array.from({length:3},async()=>{while(active.current&&index<games.length){const x=games[index++];let ok=false;for(const url of artworkCandidates(x.cover,x.platform==='Steam'?x.appid:undefined)){try{await preloadImage(url);ok=true;break;}catch{}}if(!active.current)return;if(!ok)setFailed(old=>[...old,x]);setDone(n=>n+1);}}));if(active.current)setBusy(false);
 }
 return <details className="artwork-review"><summary>Portadas de juegos</summary><p>Comprueba las imágenes y cambia las que no estén disponibles. Las portadas personalizadas se conservan al sincronizar.</p><button className="outline" disabled={busy} onClick={()=>void scan()}>{busy?`Revisando ${done} / ${total}…`:'Revisar portadas'}</button>{!busy&&total>0&&<p role="status">{done-failed.length} disponibles · {failed.length} sin imagen.</p>}<div>{failed.map(x=><button className="outline" key={x.id} onClick={()=>edit(x)}>{x.title} · Elegir portada</button>)}</div></details>;
}
