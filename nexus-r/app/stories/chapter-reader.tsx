'use client';
import {Fragment,useEffect,useMemo,useState} from 'react';
import {ArrowLeft,ArrowRight,Minus,Plus,Printer} from 'lucide-react';
import type {Entry} from '../lib/model';
import {request} from '../anime/client';
import {blocks,inline,readingMinutes,formatWords,type Chapter} from '../lib/writing';

function Inline({text}:{text:string}){
 const lines=text.split('\n');
 return <>{lines.map((line,l)=><Fragment key={l}>{l>0&&<br/>}{inline(line).map((t,i)=>t.t==='b'?<strong key={i}>{t.v}</strong>:t.t==='i'?<em key={i}>{t.v}</em>:<Fragment key={i}>{t.v}</Fragment>)}</Fragment>)}</>;
}
/** The chapter text, rendered from the small Markdown of La Forja. Never uses raw HTML. */
export function Prose({body}:{body:string}){
 const list=useMemo(()=>blocks(body),[body]);
 if(!list.length)return <p className="forge-note">Este capítulo todavía está en blanco.</p>;
 return <div className="forge-prose">{list.map((b,i)=>b.type==='break'?<p key={i} className="forge-break" aria-label="Cambio de escena">⁂</p>:b.type==='h1'?<h3 key={i}><Inline text={b.text}/></h3>:b.type==='h2'?<h4 key={i}><Inline text={b.text}/></h4>:b.type==='quote'?<blockquote key={i}><Inline text={b.text}/></blockquote>:<p key={i}><Inline text={b.text}/></p>)}</div>;
}

const themes=[['night','Noche'],['sepia','Sepia'],['paper','Papel']] as const;
type Theme=typeof themes[number][0];
function stored<T>(key:string,fallback:T,valid:(v:unknown)=>boolean):T{try{const raw=localStorage.getItem(key);if(raw===null)return fallback;const v=JSON.parse(raw);return valid(v)?v as T:fallback;}catch{return fallback;}}

/** Reads the chapters written in La Forja like a book: contents, size, three backgrounds and printing to PDF. */
export default function ChapterReader({story,pdf,start=null}:{story:Entry;pdf?:()=>void;start?:string|null}){
 const [chapters,setChapters]=useState<Chapter[]|null>(null),[error,setError]=useState(''),[index,setIndex]=useState(0),[size,setSize]=useState(19),[theme,setTheme]=useState<Theme>('night'),[printing,setPrinting]=useState(false);
 useEffect(()=>{setSize(stored('nexus-read-size',19,v=>typeof v==='number'&&v>=14&&v<=28));setTheme(stored<Theme>('nexus-read-theme','night',v=>themes.some(t=>t[0]===v)));},[]);
 useEffect(()=>{let live=true;request<{chapters:Chapter[]}>('/api/chapters?story='+encodeURIComponent(story.id)+'&full=1').then(r=>{if(!live)return;setChapters(r.chapters);const jump=start?r.chapters.findIndex(c=>c.id===start):-1,at=jump>=0?jump:stored('nexus-read-'+story.id,0,v=>typeof v==='number');setIndex(Math.min(Math.max(0,at),Math.max(0,r.chapters.length-1)));}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[story.id]);
 useEffect(()=>{try{localStorage.setItem('nexus-read-'+story.id,String(index));}catch{/* private mode */}},[index,story.id]);
 useEffect(()=>{try{localStorage.setItem('nexus-read-size',String(size));localStorage.setItem('nexus-read-theme',JSON.stringify(theme));}catch{/* private mode */}},[size,theme]);
 useEffect(()=>{if(!printing)return;const done=()=>setPrinting(false);window.addEventListener('afterprint',done);const t=window.setTimeout(()=>window.print(),60);return()=>{window.clearTimeout(t);window.removeEventListener('afterprint',done);};},[printing]);
 if(error)return <p className="story-error" role="alert">{error}</p>;
 if(!chapters)return <p className="forge-note" role="status">Abriendo el libro…</p>;
 if(!chapters.length)return null;
 const c=chapters[index],total=chapters.reduce((n,x)=>n+x.words,0);
 const go=(i:number)=>{setIndex(i);document.querySelector('.forge-reader')?.scrollIntoView({behavior:'smooth',block:'start'});};
 return <section className="forge-reader" aria-label={'Lectura de '+story.title}>
  <div className="forge-reader-bar">
   <span>{chapters.length===1?'1 capítulo':chapters.length+' capítulos'} · {formatWords(total)} · {readingMinutes(total)} min</span>
   <div className="forge-reader-tools">
    <button aria-label="Letra más pequeña" disabled={size<=14} onClick={()=>setSize(s=>s-1)}><Minus size={14}/></button><span aria-live="polite">{size}px</span><button aria-label="Letra más grande" disabled={size>=28} onClick={()=>setSize(s=>s+1)}><Plus size={14}/></button>
    <span className="year-chips" role="group" aria-label="Fondo de lectura">{themes.map(([id,label])=><button key={id} aria-pressed={theme===id} onClick={()=>setTheme(id)}>{label}</button>)}</span>
    {pdf&&<button onClick={pdf}>Ver el PDF</button>}
    <button onClick={()=>setPrinting(true)}><Printer size={14}/> Imprimir o guardar en PDF</button>
   </div>
  </div>
  <div className="forge-book">
   <nav className="forge-toc" aria-label="Capítulos"><ol>{chapters.map((x,i)=><li key={x.id}><button aria-current={i===index?'true':undefined} onClick={()=>go(i)}><span>{String(i+1).padStart(2,'0')}</span>{x.title}</button></li>)}</ol></nav>
   <article className={'forge-page theme-'+theme} style={{fontSize:size}}>
    <header><small>Capítulo {index+1}</small><h2>{c.title}</h2><span>{formatWords(c.words)} · {readingMinutes(c.words)} min</span></header>
    <Prose body={c.body}/>
    <footer><button disabled={index===0} onClick={()=>go(index-1)}><ArrowLeft size={15}/> {chapters[index-1]?.title||'Anterior'}</button><button disabled={index>=chapters.length-1} onClick={()=>go(index+1)}>{chapters[index+1]?.title||'Siguiente'} <ArrowRight size={15}/></button></footer>
   </article>
  </div>
  {printing&&<div className="forge-print" aria-hidden="true"><h1>{story.title}</h1>{story.genre&&<p className="forge-print-genre">{story.genre}</p>}{chapters.map(x=><section key={x.id}><h2>{x.title}</h2><Prose body={x.body}/></section>)}</div>}
 </section>;
}
