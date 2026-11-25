'use client';
import {useState} from 'react';
import {ArrowUpRight,Heart,Plus,Star} from 'lucide-react';
import {title,type Media,type LibraryItem,type Prefs} from '../model';
export function Art({src,alt,banner=false}:{src:string;alt:string;banner?:boolean}){
 const [failed,setFailed]=useState('');
 return src&&failed!==src?<img className={banner?'a-banner':'a-art'} src={src} alt={alt} loading="lazy" decoding="async" onError={()=>setFailed(src)}/>:<div className={banner?'a-banner a-placeholder':'a-art a-placeholder'}><span>未</span><small>{alt||'Sin imagen disponible'}</small></div>;
}
export function Empty({title,children}:{title:string;children?:React.ReactNode}){return <div className="a-empty"><span>まだ</span><h3>{title}</h3><p>{children}</p></div>;}
export function Skeleton(){return <div className="a-grid" aria-label="Cargando catálogo" role="status">{Array.from({length:8},(_,i)=><div key={i} className="a-skeleton"/>)}</div>;}
export function PosterCard({media,item,prefs,seasons,composition,onOpen}:{composition?:string;media:Media;item:LibraryItem;prefs:Prefs;seasons:number;onOpen:()=>void}){
 const name=title(media,prefs.language);
 const rating=item.personal.rating??media.score;
 return <article className="a-poster-card"><button className="a-poster-open" onClick={onOpen} aria-label={'Abrir '+name}>
  <Art src={media.poster} alt={name}/>
  <span className="a-poster-top"><span className={'a-badge a-state-'+item.personal.status.replaceAll(' ','-')}>{item.personal.status}</span>{item.personal.favorite&&<Heart size={16} fill="currentColor" aria-label="Favorito"/>}</span>
  <span className="a-poster-caption">
   <span className="a-poster-meta">{composition||(seasons>1?`${seasons} temporadas`:[media.format,media.year].filter(Boolean).join(' · '))}</span>
   <strong>{name}</strong>
   <span className="a-poster-stats"><span>{item.personal.watched} / {media.episodes??'?'} ep.</span>{rating!=null&&<span title={item.personal.rating!=null?'Tu puntuación':'Puntuación de Kitsu'}><Star size={12}/>{rating.toFixed(1)}<span className="sr-only">{item.personal.rating!=null?' · tú':' · Kitsu'}</span></span>}</span>
  </span>
 </button></article>;
}
export function Card({media,item,prefs,onOpen,onAdd}:{media:Media;item?:LibraryItem;prefs:Prefs;onOpen:()=>void;onAdd?:()=>void}){
 return <article className="a-card"><button className="a-card-cover" onClick={onOpen} aria-label={'Abrir '+title(media,prefs.language)}><Art src={media.poster} alt={title(media,prefs.language)}/><span className="a-card-shade"/>{item&&<span className={'a-badge a-state-'+item.personal.status.replaceAll(' ','-')}>{item.personal.status}</span>}<span className="a-card-arrow"><ArrowUpRight size={18}/></span>{item?.personal.favorite&&<Heart className="a-heart" size={17} fill="currentColor"/>}</button><div className="a-card-info"><small>{media.format||'ANIME'} · {media.year||'Fecha sin confirmar'}</small><button className="a-card-title" onClick={onOpen}>{title(media,prefs.language)}</button><div className="a-card-foot"><span><Star size={13}/>{item?.personal.rating!=null?item.personal.rating.toFixed(1)+' · tú':media.score!=null?media.score.toFixed(1)+' · Kitsu':'Sin nota'}</span>{item?<small>{item.personal.watched} / {media.episodes??'?'} ep.</small>:onAdd&&<button aria-label={'Añadir '+media.title+' a pendientes'} onClick={onAdd}><Plus size={17}/></button>}</div>{item&&<progress max={media.episodes||Math.max(1,item.personal.watched)} value={item.personal.watched}/>}</div></article>;
}
export function Head({eyebrow,title,description,children}:{eyebrow:string;title:string;description?:string;children?:React.ReactNode}){return <header className="a-heading"><div><span className="a-eyebrow">{eyebrow}</span><h1>{title}<span>.</span></h1>{description&&<p>{description}</p>}</div>{children}</header>;}
