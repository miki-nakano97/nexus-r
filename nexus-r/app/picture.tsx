'use client';
import {useEffect,useRef,useState} from 'react';
import {artworkCandidates,heroCandidates} from './lib/artwork';
function ImageSequence({candidates,title}:{candidates:string[];title:string}){
 const [index,setIndex]=useState(0),[attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 const ref=useRef<HTMLImageElement>(null);
 const fail=()=>{setLoaded(false);setFailed(true);};
 useEffect(()=>{
  const img=ref.current;
  if(img?.complete){if(img.naturalWidth>0)setLoaded(true);else fail();}
 },[index,attempt]);
 useEffect(()=>{
  if(!failed)return;
  const timer=setTimeout(()=>{
   setFailed(false);setLoaded(false);
   if(attempt<1)setAttempt(attempt+1);else{setAttempt(0);setIndex(index+1);}
  },1000);
  return()=>clearTimeout(timer);
 },[failed,index,attempt]);
 return index<candidates.length?<><div className="image-loading" aria-hidden="true" hidden={loaded}>{failed?'Reintentando portada…':'Cargando portada…'}</div><img key={candidates[index]+':'+attempt} ref={ref} src={candidates[index]} alt={title} loading="lazy" decoding="async" style={{opacity:loaded?1:0}} onLoad={()=>{setFailed(false);setLoaded(true);}} onError={fail}/></>:<div className="placeholder"><span>N/R</span><small>{title||'TU PRÓXIMO UNIVERSO'}</small><small>Sin portada disponible</small></div>;
}
export default function Picture({src,title,appid,variant='cover'}:{src:string;title:string;appid?:number;variant?:'cover'|'hero'}){
 const candidates=variant==='hero'?heroCandidates(src,appid):artworkCandidates(src,appid);
 return <ImageSequence key={JSON.stringify(candidates)} candidates={candidates} title={title}/>;
}

