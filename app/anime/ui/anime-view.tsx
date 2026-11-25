'use client';
import {ArrowLeft,Pencil,Plus,Heart,Star} from 'lucide-react';
import {title,type Media,type LibraryItem,type Prefs} from '../model';
import type {CompletionInput} from '../completion';
import {Art} from './common';
import CompleteButton from './complete-button';

export default function AnimeView({media,item,seasons,related,prefs,edit,back,open,complete,busy,error,loading,seasonAdder,seriesPanel}:{
 seriesPanel?:React.ReactNode;seasonAdder?:React.ReactNode;media:Media;item?:LibraryItem;seasons:LibraryItem[];related:Media[];prefs:Prefs;
 edit:()=>void;back:()=>void;open:(m:Media)=>void;complete:(items:CompletionInput)=>Promise<void>;
 busy:boolean;error:string;loading:boolean;
}){
 const p=item?.personal;
 return <div className="a-reading-view">
 <div className="a-mode-bar"><button className="a-back" onClick={back}><ArrowLeft size={16}/> Biblioteca</button><div><span className="a-mode-label">Modo vista</span><button className="a-button secondary" disabled={busy} onClick={edit}>{item?<Pencil size={15}/>:<Plus size={15}/>} {item?'Editar ficha':'Añadir a biblioteca'}</button></div></div>
 <header className="a-reading-hero">
 {media.banner&&<div className="a-reading-backdrop"><Art src={media.banner} alt="" banner/></div>}
 <div className="a-reading-heading"><div className="a-reading-poster"><Art src={media.poster} alt={title(media,prefs.language)}/></div><div className="a-reading-title">
 <span className="a-reading-kicker">{media.format||'Anime'}{media.year&&' · '+media.year}</span>
 <h1>{title(media,prefs.language)}</h1>{media.original&&<p className="a-original-title" lang="ja">{media.original}</p>}
 <div className="a-reading-tags">{media.genres.slice(0,5).map(g=><span key={g}>{g}</span>)}</div>
 <div className="a-reading-status">{p&&<span className="a-badge">{p.status}</span>}{p?.favorite&&<span><Heart size={14} fill="currentColor"/> Favorito</span>}{media.score!==null&&<span><Star size={14}/> {media.score.toFixed(1)} · Kitsu</span>}</div>
 </div></div></header>
 {error&&<p role="alert" className="a-error">{error}</p>}
 {loading&&<p className="a-muted" role="status">Actualizando información…</p>}
 <div className="a-reading-layout"><div>
 <section className="a-reading-section"><h2>Sinopsis</h2><p className="a-synopsis">{media.synopsis||'Todavía no hay una sinopsis disponible.'}</p>{media.id.startsWith('kitsu-')&&<a className="a-source" href={'https://kitsu.app/anime/'+media.id.slice(6)} target="_blank" rel="noreferrer">Información de Kitsu ↗</a>}</section>
 {!seriesPanel&&seasons.length>1&&<section className="a-reading-section"><div className="a-reading-section-title"><h2>{p?.group||'Temporadas'}</h2><small>{seasons.length} temporadas</small></div><div className="a-reading-seasons">{seasons.map((s,i)=><button key={s.media.id} disabled={s.media.id===media.id} aria-current={s.media.id===media.id?'page':undefined} onClick={()=>open(s.media)}><span className="a-season-number">{String(i+1).padStart(2,'0')}</span><Art src={s.media.poster} alt=""/><span className="a-season-description"><b>{s.media.title}</b><small>{s.personal.status} · {s.personal.watched}/{s.media.episodes??'?'} episodios</small><progress value={s.personal.watched} max={s.media.episodes||Math.max(1,s.personal.watched)}/></span></button>)}</div></section>}
 {seriesPanel}{seasonAdder}
 {p?.review&&<section className="a-reading-section"><h2>{p.reviewTitle||'Mi reseña'}</h2>{p.spoiler?<details><summary>Mostrar reseña con spoilers</summary><p className="a-synopsis">{p.review}</p></details>:<p className="a-synopsis">{p.review}</p>}</section>}
 {!!related.length&&<details className="a-reading-section"><summary>Otras obras relacionadas</summary><div className="a-related">{related.map(m=><button key={m.id} onClick={()=>open(m)}><Art src={m.poster} alt=""/><span>{m.title}<small>{m.year||'—'} · {m.format}</small></span></button>)}</div></details>}
 </div><aside className="a-reading-tracker"><h2>Mi seguimiento</h2>{seriesPanel&&<p className="a-muted">{item?.media.title}</p>}{p?<><div className="a-reading-count"><strong>{p.watched}</strong><span>/ {media.episodes??'?'} episodios</span></div><progress value={p.watched} max={media.episodes||Math.max(1,p.watched)}/><dl><div><dt>Mi nota</dt><dd>{p.rating===null?'Sin puntuar':p.rating.toFixed(1)+' / 10'}</dd></div><div><dt>Duración</dt><dd>{media.minutes===null?'Sin datos':media.minutes+' min / ep.'}</dd></div>{p.started&&<div><dt>Inicio</dt><dd>{p.started}</dd></div>}{p.finished&&<div><dt>Finalización</dt><dd>{p.finished}</dd></div>}</dl>
 <CompleteButton items={[item!]} complete={complete} disabled={busy} label={seasons.length>1?'Completar esta temporada':'Completar anime'}/>
 {seasons.length>1&&<CompleteButton items={seasons} complete={complete} disabled={busy} label="Completar todas las temporadas"/>}
 {!!p.tags.length&&<div className="a-reading-tags">{p.tags.map(t=><span key={t}>{t}</span>)}</div>}
 {p.notes&&<details className="a-private-notes"><summary>Mis notas privadas</summary><p className="a-synopsis">{p.notes}</p></details>}
 </>:<><p className="a-muted">Añade este anime para guardar tu progreso y tu valoración.</p><button className="a-button" onClick={edit}><Plus size={15}/> Añadir anime</button></>}</aside></div>
 </div>;
}
