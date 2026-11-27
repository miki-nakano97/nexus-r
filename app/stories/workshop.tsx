'use client';
import {useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Bold,BookOpen,Download,Eye,Feather,Flame,Heading2,Italic,Maximize2,Minimize2,Minus,PenLine,Plus,Target,Trash2} from 'lucide-react';
import type {Entry} from '../lib/model';
import {request,download} from '../anime/client';
import {relativeDay} from '../lib/activity';
import ColumnChart from '../column-chart';
import {Prose} from './chapter-reader';
import {chapterStatuses,countWords,readingMinutes,formatWords,manuscript,fileName,writingStats,lastDays,DEFAULT_GOAL,type ChapterMeta,type Chapter,type ChapterStatus,type WritingSummary} from '../lib/writing';

const fmt=(n:number)=>n.toLocaleString('es-ES');
const GOAL_KEY='nexus-writing-goal';
function readGoal(){try{const n=Number(localStorage.getItem(GOAL_KEY));return Number.isInteger(n)&&n>=50&&n<=20000?n:DEFAULT_GOAL;}catch{return DEFAULT_GOAL;}}
const dayLabel=(day:string)=>new Date(day+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});

/** A ring that fills with today's words against the daily goal. */
export function GoalRing({value,goal,size=74}:{value:number;goal:number;size?:number}){
 const p=Math.min(1,goal?value/goal:0),r=size/2-6,c=2*Math.PI*r;
 return <span className={'goal-ring'+(p>=1?' done':'')} style={{width:size,height:size}} role="meter" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(value,goal)} aria-label={'Objetivo de hoy: '+fmt(value)+' de '+fmt(goal)+' palabras'}>
  <svg viewBox={'0 0 '+size+' '+size} aria-hidden="true"><circle cx={size/2} cy={size/2} r={r} className="goal-track"/><circle cx={size/2} cy={size/2} r={r} className="goal-fill" strokeDasharray={c} strokeDashoffset={c*(1-p)} transform={'rotate(-90 '+size/2+' '+size/2+')'}/></svg>
  <b>{p>=1?'✓':Math.round(p*100)+'%'}</b>
 </span>;
}

type SaveState='idle'|'dirty'|'saving'|'saved'|'error'|'conflict';
const stateText:Record<SaveState,string>={idle:'Sin cambios',dirty:'Cambios sin guardar…',saving:'Guardando…',saved:'Guardado',error:'No se ha podido guardar',conflict:'Conflicto de versiones'};

function ChapterEditor({meta,index,count,goal,today,back,go,saved,removed}:{meta:ChapterMeta;index:number;count:number;goal:number;today:number;back:()=>void;go:(by:number)=>void;saved:(c:ChapterMeta,delta:number)=>void;removed:()=>void}){
 const [doc,setDoc]=useState<Chapter|null>(null),[title,setTitle]=useState(''),[body,setBody]=useState(''),[status,setStatus]=useState<ChapterStatus>('Borrador');
 const [state,setState]=useState<SaveState>('idle'),[error,setError]=useState(''),[conflict,setConflict]=useState<Chapter|null>(null),[focus,setFocus]=useState(false),[preview,setPreview]=useState(false),[savedAt,setSavedAt]=useState<number|null>(null);
 const area=useRef<HTMLTextAreaElement>(null),rev=useRef(0),last=useRef({title:'',body:'',status:'Borrador' as ChapterStatus}),savedWords=useRef(0),openWords=useRef(0);
 const timer=useRef<number|undefined>(undefined),inflight=useRef<Promise<boolean>|null>(null),again=useRef(false),current=useRef({title:'',body:'',status:'Borrador' as ChapterStatus});
 current.current={title,body,status};
 const counted=useDeferredValue(body);
 const words=useMemo(()=>countWords(counted),[counted]);
 useEffect(()=>{let live=true;request<{chapter:Chapter}>('/api/chapters?id='+meta.id).then(({chapter})=>{if(!live)return;setDoc(chapter);setTitle(chapter.title);setBody(chapter.body);setStatus(chapter.status);rev.current=chapter.revision;last.current={title:chapter.title,body:chapter.body,status:chapter.status};savedWords.current=openWords.current=chapter.words;setState('idle');}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[meta.id]);
 const changed=()=>{const c=current.current,l=last.current;return c.title!==l.title||c.body!==l.body||c.status!==l.status;};
 async function save(force=false):Promise<boolean>{
  if(!doc)return true;
  if(inflight.current){again.current=true;return inflight.current;}
  if(!force&&!changed()){return true;}
  // `raw` is what is on screen (compared on the next keystroke); `snapshot` is what the server stores.
  const raw={...current.current},snapshot={title:raw.title.trim()||'Sin título',body:raw.body,status:raw.status};
  setState('saving');setError('');
  const run=(async()=>{
   try{
    const r=await fetch('/api/chapters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save',id:doc.id,revision:rev.current,...snapshot}),signal:AbortSignal.timeout(25000)});
    const data=await r.json().catch(()=>({})) as {chapter?:ChapterMeta&Partial<Chapter>;error?:string};
    if(r.status===409&&data.chapter){setConflict(data.chapter as Chapter);setState('conflict');return false;}
    if(!r.ok||!data.chapter){setError(data.error||'No se ha podido guardar. Tu texto sigue aquí; se reintentará.');setState('error');return false;}
    rev.current=data.chapter.revision;last.current=raw;
    const delta=data.chapter.words-savedWords.current;savedWords.current=data.chapter.words;setSavedAt(Date.now());
    saved(data.chapter,delta);
    setState(changed()?'dirty':'saved');
    return true;
   }catch{setError('Sin conexión con NEXUS-R. Tu texto sigue aquí; se reintentará.');setState('error');return false;}
   finally{inflight.current=null;}
  })();
  inflight.current=run;
  const ok=await run;
  if(again.current){again.current=false;return save();}
  return ok;
 }
 // Autosave a moment after typing stops; failed saves retry every 10 s.
 useEffect(()=>{if(!doc||state==='conflict')return;if(!changed()){if(state==='dirty')setState('saved');return;}setState(s=>s==='saving'?s:'dirty');window.clearTimeout(timer.current);timer.current=window.setTimeout(()=>void save(),1200);return()=>window.clearTimeout(timer.current);},[title,body,status,doc]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(state!=='error')return;const t=window.setTimeout(()=>void save(),10000);return()=>window.clearTimeout(t);},[state]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save(true);}if(e.key==='Escape'&&focus){e.preventDefault();e.stopPropagation();setFocus(false);}};
  const warn=(e:BeforeUnloadEvent)=>{if(changed()||inflight.current){e.preventDefault();e.returnValue='';}};
  window.addEventListener('keydown',key,true);window.addEventListener('beforeunload',warn);
  return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('beforeunload',warn);};
 });// eslint-disable-line react-hooks/exhaustive-deps
 // Leaving the editor (another tab, another story) never drops the last words: a final save goes out.
 const docRef=useRef<Chapter|null>(null),conflictRef=useRef(false);
 docRef.current=doc;conflictRef.current=state==='conflict';
 useEffect(()=>()=>{
  const d=docRef.current,raw=current.current,l=last.current;
  if(!d||conflictRef.current||(raw.title===l.title&&raw.body===l.body&&raw.status===l.status))return;
  window.clearTimeout(timer.current);
  // After a save that is still on its way, so the revision is the one it leaves behind.
  const send=()=>fetch('/api/chapters',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:raw.body.length<60000,body:JSON.stringify({action:'save',id:d.id,revision:rev.current,title:raw.title.trim()||'Sin título',body:raw.body,status:raw.status})}).catch(()=>undefined);
  void (inflight.current?inflight.current.then(send):send());
 },[]);
 useEffect(()=>{if(!focus)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';area.current?.focus();return()=>{document.body.style.overflow=old;};},[focus]);
 async function leave(then:()=>void){window.clearTimeout(timer.current);if(await save())then();}
 function wrap(before:string,after=before){
  const t=area.current;if(!t)return;const s=t.selectionStart,e=t.selectionEnd,sel=body.slice(s,e)||'texto';
  const next=body.slice(0,s)+before+sel+after+body.slice(e);setBody(next);
  requestAnimationFrame(()=>{t.focus();t.setSelectionRange(s+before.length,s+before.length+sel.length);});
 }
 function insert(text:string){const t=area.current;if(!t)return;const s=t.selectionStart;const next=body.slice(0,s)+text+body.slice(t.selectionEnd);setBody(next);requestAnimationFrame(()=>{t.focus();t.setSelectionRange(s+text.length,s+text.length);});}
 function heading(){const t=area.current;if(!t)return;const s=body.lastIndexOf('\n',t.selectionStart-1)+1;const line=body.slice(s);setBody(line.startsWith('## ')?body.slice(0,s)+line.slice(3):body.slice(0,s)+'## '+line);requestAnimationFrame(()=>t.focus());}
 function keys(e:React.KeyboardEvent){if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();if(k==='b'){e.preventDefault();wrap('**');}if(k==='i'){e.preventDefault();wrap('*');}}
 const session=words-openWords.current,live=Math.max(0,today+(words-savedWords.current));
 if(error&&!doc)return <div className="forge-editor"><p className="story-error" role="alert">{error}</p><button onClick={back}><ArrowLeft size={16}/> Volver al Taller</button></div>;
 if(!doc)return <p className="forge-note" role="status">Abriendo el capítulo…</p>;
 return <div className={'forge-editor'+(focus?' forge-focus':'')}>
  <div className="forge-editor-top">
   <button onClick={()=>void leave(back)} disabled={state==='saving'}><ArrowLeft size={16}/> Taller</button>
   <span className="forge-crumb">Capítulo {index+1} de {count}</span>
   <span className={'forge-save '+state} role="status" aria-live="polite">{stateText[state]}{state==='saved'&&savedAt?' · '+new Date(savedAt).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}):''}</span>
   <button onClick={()=>setFocus(f=>!f)} aria-pressed={focus} title="Modo concentración (Esc para salir)">{focus?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {focus?'Salir':'Concentración'}</button>
  </div>
  {state==='conflict'&&conflict&&<div className="forge-conflict" role="alert"><p><b>Este capítulo ha cambiado en otra pestaña</b> (guardado {relativeDay(conflict.updated)}, {formatWords(conflict.words)}). Elige qué versión se queda.</p>
   <div><button onClick={()=>{setTitle(conflict.title);setBody(conflict.body);setStatus(conflict.status);rev.current=conflict.revision;last.current={title:conflict.title,body:conflict.body,status:conflict.status};savedWords.current=conflict.words;setConflict(null);setState('saved');}}>Usar la versión guardada</button>
   <button className="story-primary" onClick={()=>{rev.current=conflict.revision;setConflict(null);void save(true);}}>Conservar la mía</button></div></div>}
  {error&&doc&&<p className="story-error" role="alert">{error}</p>}
  <div className="forge-meta">
   <label className="forge-title"><span className="story-sr">Título del capítulo</span><input value={title} maxLength={160} placeholder="Título del capítulo" onChange={e=>setTitle(e.target.value)}/></label>
   <label><span className="story-sr">Estado</span><select value={status} onChange={e=>setStatus(e.target.value as ChapterStatus)}>{chapterStatuses.map(s=><option key={s}>{s}</option>)}</select></label>
  </div>
  <div className="forge-toolbar" role="toolbar" aria-label="Formato">
   <button type="button" onClick={()=>wrap('**')} title="Negrita (Ctrl+B)" aria-label="Negrita"><Bold size={15}/></button>
   <button type="button" onClick={()=>wrap('*')} title="Cursiva (Ctrl+I)" aria-label="Cursiva"><Italic size={15}/></button>
   <button type="button" onClick={heading} title="Subtítulo" aria-label="Subtítulo"><Heading2 size={15}/></button>
   <button type="button" onClick={()=>insert('\n\n***\n\n')} title="Cambio de escena" aria-label="Cambio de escena"><Minus size={15}/></button>
   <span/>
   <button type="button" aria-pressed={preview} onClick={()=>setPreview(p=>!p)}>{preview?<PenLine size={15}/>:<Eye size={15}/>} {preview?'Escribir':'Vista previa'}</button>
  </div>
  {preview?<div className="forge-preview"><Prose body={body}/></div>:
   <textarea ref={area} className="forge-text" value={body} spellCheck lang="es" aria-label={'Texto de '+(title||'este capítulo')} placeholder={'Empieza a escribir…\n\n**negrita**, *cursiva*, ## subtítulo y *** para un cambio de escena.'} onChange={e=>setBody(e.target.value)} onKeyDown={keys} onBlur={()=>{if(changed())void save();}}/>}
  <div className="forge-status">
   <span><b>{fmt(words)}</b> {words===1?'palabra':'palabras'}</span>
   <span>{readingMinutes(words)} min de lectura</span>
   <span className={session>0?'up':session<0?'down':''}>{session>0?'+':''}{fmt(session)} en esta sesión</span>
   <span className="forge-today"><Target size={14} aria-hidden="true"/> Hoy {fmt(live)} / {fmt(goal)}<i style={{width:Math.min(100,live/goal*100)+'%'}}/></span>
  </div>
  {!focus&&<div className="forge-nav">
   <button disabled={index===0||state==='saving'} onClick={()=>void leave(()=>go(-1))}><ArrowLeft size={15}/> Anterior</button>
   <details className="forge-manage"><summary>Gestionar capítulo</summary><button className="story-danger" onClick={()=>{if(!confirm('¿Borrar «'+(title||'este capítulo')+'»? Se borrará su texto ('+formatWords(words)+') de forma permanente. Esta acción no se puede deshacer.'))return;window.clearTimeout(timer.current);void request('/api/chapters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:doc.id})}).then(()=>{last.current=current.current;removed();}).catch(e=>setError((e as Error).message));}}><Trash2 size={14}/> Borrar capítulo</button></details>
   <button disabled={index>=count-1||state==='saving'} onClick={()=>void leave(()=>go(1))}>Siguiente <ArrowRight size={15}/></button>
  </div>}
 </div>;
}

/** El Taller: the chapters of one story, writing stats and the editor. */
export default function Workshop({story,summary,changed,read}:{story:Entry;summary:WritingSummary|null;changed:()=>void;read:()=>void}){
 const [chapters,setChapters]=useState<ChapterMeta[]|null>(null),[open,setOpen]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[goal,setGoal]=useState(DEFAULT_GOAL),[todayExtra,setTodayExtra]=useState(0);
 useEffect(()=>{setGoal(readGoal());},[]);
 useEffect(()=>{let live=true;request<{chapters:ChapterMeta[]}>('/api/chapters?story='+encodeURIComponent(story.id)).then(r=>{if(live)setChapters(r.chapters);}).catch(e=>{if(live){setError((e as Error).message);setChapters([]);}});return()=>{live=false;};},[story.id]);
 const stats=useMemo(()=>writingStats(summary?.log||[]),[summary]);
 useEffect(()=>setTodayExtra(0),[summary]);
 const days=useMemo(()=>lastDays(summary?.log||[],30),[summary]);
 const total=(chapters||[]).reduce((n,c)=>n+c.words,0);
 const today=stats.today+todayExtra;
 async function create(){setBusy(true);setError('');try{const r=await request<{chapter:ChapterMeta}>('/api/chapters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',story:story.id})});setChapters(c=>[...(c||[]),r.chapter]);setOpen(r.chapter.id);changed();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function shift(id:string,by:-1|1){setBusy(true);setError('');try{const r=await request<{moved:boolean;order?:string[]}>('/api/chapters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'move',id,by})});if(r.order)setChapters(c=>r.order!.map((x,k)=>({...c!.find(m=>m.id===x)!,position:k+1})));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function exportAll(){setBusy(true);setError('');try{const r=await request<{chapters:Chapter[]}>('/api/chapters?story='+encodeURIComponent(story.id)+'&full=1');download(fileName(story.title)+'.md',manuscript(story,r.chapters),'text/markdown;charset=utf-8');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function setDailyGoal(n:number){const v=Math.max(50,Math.min(20000,Math.round(n)||DEFAULT_GOAL));setGoal(v);try{localStorage.setItem(GOAL_KEY,String(v));}catch{/* private mode */}}
 const index=chapters?chapters.findIndex(c=>c.id===open):-1;
 if(chapters&&index>=0)return <ChapterEditor key={open!} meta={chapters[index]} index={index} count={chapters.length} goal={goal} today={today}
  back={()=>setOpen(null)} go={by=>setOpen(chapters[index+by]?.id||null)} removed={()=>{setChapters(c=>c!.filter(x=>x.id!==open));setOpen(null);changed();}}
  saved={(c,delta)=>{setChapters(list=>list!.map(x=>x.id===c.id?c:x));if(delta)setTodayExtra(n=>n+Math.max(0,delta));changed();}}/>;
 return <section className="forge-workshop" aria-labelledby="forge-title">
  <div className="story-heading"><div><span className="story-kicker">LA FORJA · TALLER</span><h2 id="forge-title"><Feather size={22} aria-hidden="true"/> Escribe {story.title}</h2><p>Capítulos que se guardan solos mientras escribes. Tus palabras cuentan para tu nivel, tus misiones y tus insignias.</p></div>
   <div className="story-actions"><button className="story-primary" disabled={busy||!chapters} onClick={()=>void create()}><Plus size={17}/> Nuevo capítulo</button></div></div>
  {error&&<p className="story-error" role="alert">{error}</p>}
  <div className="forge-stats">
   <article><span>Palabras</span><strong>{fmt(total)}</strong><small>{readingMinutes(total)} min de lectura</small></article>
   <article><span>Capítulos</span><strong>{fmt(chapters?.length||0)}</strong><small>{(chapters||[]).filter(c=>c.status==='Terminado').length} terminados</small></article>
   <article className="forge-goal"><GoalRing value={today} goal={goal}/><span><span>Hoy</span><strong>{fmt(today)}</strong><label><small>objetivo diario</small><input type="number" min={50} max={20000} step={50} value={goal} onChange={e=>setDailyGoal(Number(e.target.value))} aria-label="Objetivo diario de palabras"/></label></span></article>
   <article><span><Flame size={13} aria-hidden="true"/> Racha</span><strong>{fmt(stats.streak)}</strong><small>{stats.streak===1?'día escribiendo':'días seguidos escribiendo'}</small></article>
  </div>
  {chapters===null?<p className="forge-note" role="status">Cargando capítulos…</p>:!chapters.length?<div className="forge-empty"><Feather size={36} aria-hidden="true"/><h3>La primera página te espera</h3><p>Crea un capítulo y empieza a escribir. Se guarda solo, palabra a palabra, y puedes descargar el manuscrito completo cuando quieras.</p><button className="story-primary" disabled={busy} onClick={()=>void create()}><Plus size={17}/> Escribir el capítulo 1</button></div>:<>
   <ol className="forge-chapters">{chapters.map((c,i)=><li key={c.id}>
    <span className="forge-n">{String(i+1).padStart(2,'0')}</span>
    <button className="forge-open" onClick={()=>setOpen(c.id)}><b>{c.title}</b><small>{formatWords(c.words)} · {relativeDay(c.updated)}</small></button>
    <span className={'forge-chip s-'+chapterStatuses.indexOf(c.status)}>{c.status}</span>
    <span className="forge-order"><button aria-label={'Subir '+c.title} disabled={busy||i===0} onClick={()=>void shift(c.id,-1)}><ArrowUp size={14}/></button><button aria-label={'Bajar '+c.title} disabled={busy||i===chapters.length-1} onClick={()=>void shift(c.id,1)}><ArrowDown size={14}/></button></span>
    <button className="forge-write" onClick={()=>setOpen(c.id)}><PenLine size={14}/> Escribir</button>
   </li>)}</ol>
   <div className="forge-tools"><button onClick={read}><BookOpen size={16}/> Leer los capítulos</button><button disabled={busy} onClick={()=>void exportAll()}><Download size={16}/> Descargar manuscrito (.md)</button></div>
  </>}
  {(summary?.log.length||0)>0&&<ColumnChart id={'forge-days-'+story.id} title="Tus últimos 30 días" subtitle="Palabras escritas en La Forja, todas tus historias" format={formatWords} axisFormat={fmt} tableHeader={['Día','Palabras']}
   columns={days.map((d,i)=>({key:d.day,label:dayLabel(d.day),axisLabel:i%7===6?dayLabel(d.day):'',value:d.words}))}/>}
 </section>;
}
