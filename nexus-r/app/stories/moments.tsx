'use client';
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Clapperboard,Film,ListVideo,Pencil,Play,Plus,Trash2,Upload,X} from 'lucide-react';
import type {Entry} from '../lib/model';
import {request} from '../anime/client';
import {isBeing} from '../lib/album';
import {newId} from '../lib/forge';
import {VIDEO_LIMIT,chapterLabel,chapterName,filterCards,fitSize,formatDuration,formatTotal,kindOf,megabytes,momentCast,momentGuests,momentsView,parseGuests,posterTime,type ChapterRef,type MomentCard,type MomentFilter,type MomentKind,type Moment} from '../lib/moments';

type Character=Entry['characters'][number];
type Props={story:Entry;focus?:string|null;chapters?:ChapterRef[];save:(moments:Moment[])=>Promise<void>;openCharacter:(index:number,form?:number)=>void;readChapter:(id:string)=>void};
const initial=(c:Character)=>(c.name.trim()||'?').slice(0,1).toUpperCase();
const reducedMotion=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer=()=>typeof matchMedia==='function'&&matchMedia('(hover: hover) and (pointer: fine)').matches;
const NONCANON_NOTE='No canon: una escena de otra historia del mismo universo. No ocurre en esta.';

function Cast({card,open}:{card:MomentCard;open:(index:number,form:number)=>void}){
 const guests=card.moment.guests||[];
 if(!card.cast.length&&!guests.length)return null;
 return <ul className="moment-cast" aria-label="Quién sale">{guests.map(name=><li key={'g:'+name}><span className="moment-guest" title="Sin ficha en el álbum">{name}</span></li>)}{card.cast.map(m=><li key={m.character.id}><button type="button" className={m.character.role==='antagonist'||m.character.role==='demon'?'dark':''} onClick={()=>open(m.index,m.form)}>{(m.form>=0&&m.character.transformations![m.form].image)||m.character.image?<img src={(m.form>=0&&m.character.transformations![m.form].image)||m.character.image} alt="" loading="lazy"/>:<i aria-hidden="true">{initial(m.character)}</i>}{m.label}</button></li>)}</ul>;
}

/** Una tarjeta: la portada, la duración y, con ratón, un avance sin sonido al pasar por encima. */
function MomentTile({card,play,edit,open}:{card:MomentCard;play:()=>void;edit:()=>void;open:(index:number,form:number)=>void}){
 const {moment}=card;const [preview,setPreview]=useState(false),[ready,setReady]=useState(false),[failed,setFailed]=useState('');
 const start=moment.seconds?Math.round(moment.seconds*0.3):0;
 const kind=kindOf(moment);
 return <article className={'moment-card'+(kind==='canon'?'':' '+kind)}>
  <button type="button" className="moment-shot" aria-label={'Ver «'+moment.title+'»'+(moment.seconds?' ('+formatDuration(moment.seconds)+')':'')} onClick={play}
   onPointerEnter={e=>{if(e.pointerType==='mouse'&&finePointer()&&!reducedMotion())setPreview(true);}} onPointerLeave={()=>{setPreview(false);setReady(false);}}>
   {moment.poster&&failed!==moment.poster?<img src={moment.poster} alt="" loading="lazy" onError={()=>setFailed(moment.poster)}/>:<span className="moment-noposter" aria-hidden="true"><Film size={34}/></span>}
   {preview&&<video src={moment.video+'#t='+start} muted autoPlay loop playsInline preload="metadata" aria-hidden="true" className={ready?'on':''} onPlaying={()=>setReady(true)}/>}
   <span className="moment-play" aria-hidden="true"><Play size={22}/></span>
   {moment.seconds!==undefined&&<span className="moment-time" aria-hidden="true">{formatDuration(moment.seconds)}</span>}
   {kind!=='canon'&&<span className="moment-free">{kind==='free'?'Versión libre':'No canon'}</span>}
  </button>
  <div className="moment-info">
   <h4>{moment.title}</h4>
   {moment.text&&<p>{moment.text}</p>}
   <Cast card={card} open={open}/>
   <button type="button" className="moment-edit" aria-label={'Editar «'+moment.title+'»'} title="Editar" onClick={edit}><Pencil size={14}/></button>
  </div>
 </article>;
}

/** El reproductor a pantalla completa: ←/→ para cambiar de momento, Escape para salir. */
function Player({cards,at,go,close,continuous,setContinuous,open,read,edit}:{cards:MomentCard[];at:number;go:(i:number)=>void;close:()=>void;continuous:boolean;setContinuous:(v:boolean)=>void;open:(index:number,form:number)=>void;read:(id:string)=>void;edit:(index:number)=>void}){
 const card=cards[at],closeRef=useRef<HTMLButtonElement>(null),videoRef=useRef<HTMLVideoElement>(null);
 useEffect(()=>{const before=document.activeElement as HTMLElement|null;closeRef.current?.focus();const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=overflow;before?.focus?.();};},[]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   const t=e.target instanceof Element?e.target:null;if(t&&(t.closest('input,textarea,select')||t instanceof HTMLVideoElement))return;
   if(e.key==='Escape'&&!document.fullscreenElement){e.preventDefault();e.stopPropagation();close();}
   else if(e.key==='ArrowLeft'&&at>0){e.preventDefault();e.stopPropagation();go(at-1);}
   else if(e.key==='ArrowRight'&&at<cards.length-1){e.preventDefault();e.stopPropagation();go(at+1);}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[at,cards.length,close,go]);
 if(!card)return null;
 const {moment,chapter}=card;
 return <div className="moment-player" role="dialog" aria-modal="true" aria-labelledby="moment-player-title">
  <div className="moment-stage"><video key={moment.id} ref={videoRef} src={moment.video} poster={moment.poster||undefined} controls autoPlay playsInline onEnded={()=>{if(continuous&&at<cards.length-1)go(at+1);}}/></div>
  <aside className="moment-side">
   <div className="moment-side-top"><span>Momento {at+1} de {cards.length}</span><button ref={closeRef} type="button" onClick={close} aria-label="Cerrar el reproductor (Escape)" title="Cerrar (Escape)"><X size={18}/></button></div>
   <span className="story-kicker">{moment.noncanon?'No canon · Mismo universo':chapter?chapterLabel(chapter):'Sin capítulo'}{moment.seconds!==undefined?' · '+formatDuration(moment.seconds):''}</span>
   <h2 id="moment-player-title">{moment.title}</h2>
   {moment.noncanon?<p className="moment-free-note noncanon">{NONCANON_NOTE}</p>:moment.free&&<p className="moment-free-note">Versión libre: el vídeo se inspira en esta escena, pero en la historia no ocurre exactamente así.</p>}
   {moment.text&&<p>{moment.text}</p>}
   <Cast card={card} open={(index,form)=>{close();open(index,form);}}/>
   <div className="moment-side-actions">{chapter&&<button type="button" onClick={()=>{close();read(chapter.id);}}><BookOpen size={16}/> Leer el capítulo</button>}<button type="button" onClick={()=>{close();edit(card.index);}}><Pencil size={15}/> Editar</button></div>
   <label className="moment-check"><input type="checkbox" checked={continuous} onChange={e=>setContinuous(e.target.checked)}/> Seguir con el siguiente al terminar</label>
   <nav className="moment-nav" aria-label="Cambiar de momento"><button type="button" disabled={at===0} onClick={()=>go(at-1)}><ArrowLeft size={16}/> Anterior</button><button type="button" disabled={at===cards.length-1} onClick={()=>go(at+1)}>Siguiente <ArrowRight size={16}/></button></nav>
  </aside>
 </div>;
}

/** Sube el vídeo tal cual (sin multipart) y avisa del progreso: un vídeo puede tardar un rato. */
export function uploadVideo(file:File,progress:(fraction:number)=>void):Promise<string>{
 return new Promise((resolve,reject)=>{
  const x=new XMLHttpRequest();x.open('POST','/api/files?purpose=video');x.setRequestHeader('Content-Type','video/mp4');x.timeout=30*60*1000;
  x.upload.onprogress=e=>{if(e.lengthComputable)progress(e.loaded/e.total);};
  x.onload=()=>{let data:{url?:string;error?:string}={};try{data=JSON.parse(x.responseText);}catch{/* respuesta vacía */}
   if(x.status>=200&&x.status<300&&data.url)resolve(data.url);
   else reject(new Error(x.status===401?'Tu sesión ha terminado. Vuelve a abrir NEXUS-R.':x.status===413?'El vídeo supera '+megabytes(VIDEO_LIMIT)+'.':data.error||'No se pudo subir el vídeo.'));};
  x.onerror=()=>reject(new Error('No se pudo conectar. Vuelve a intentarlo.'));x.ontimeout=()=>reject(new Error('La subida ha tardado demasiado. Vuelve a intentarlo.'));
  x.send(file);
 });
}
/** El fotograma que se ve ahora mismo en el vídeo, como JPEG de hasta 1280 px. */
function captureFrame(video:HTMLVideoElement):Promise<Blob>{
 return new Promise((resolve,reject)=>{
  const {width,height}=fitSize(video.videoWidth,video.videoHeight);
  if(!width)return reject(new Error('El vídeo todavía no se ha cargado.'));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)return reject(new Error('No se pudo preparar la portada.'));
  ctx.drawImage(video,0,0,width,height);
  canvas.toBlob(b=>b?resolve(b):reject(new Error('No se pudo preparar la portada.')),'image/jpeg',0.86);
 });
}
const seek=(video:HTMLVideoElement,time:number)=>new Promise<void>(resolve=>{if(Math.abs(video.currentTime-time)<0.05&&video.readyState>=2)return resolve();const done=()=>{video.removeEventListener('seeked',done);resolve();};video.addEventListener('seeked',done);video.currentTime=time;});

/** Añadir o editar un momento: el vídeo, su portada (un fotograma que eliges), el capítulo, quién sale y qué ocurre. */
function Editor({story,chapters,moment,close,save,remove}:{story:Entry;chapters:ChapterRef[];moment:Moment|null;close:()=>void;save:(m:Moment)=>Promise<void>;remove:()=>Promise<void>}){
 const [title,setTitle]=useState(moment?.title||''),[chapter,setChapter]=useState(moment?.chapter||''),[text,setText]=useState(moment?.text||''),[kind,setKind]=useState<MomentKind>(moment?kindOf(moment):'canon'),[guests,setGuests]=useState((moment?.guests||[]).join(', '));
 const [cast,setCast]=useState<string[]>(moment?.characters||[]),[forms,setForms]=useState<Record<string,string>>(moment?.forms||{}),[find,setFind]=useState('');
 const [file,setFile]=useState<File|null>(null),[local,setLocal]=useState(''),[duration,setDuration]=useState(moment?.seconds||0),[frame,setFrame]=useState(0),[framed,setFramed]=useState(false);
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 const video=useRef<HTMLVideoElement>(null),dialog=useRef<HTMLDivElement>(null);
 const beings=story.characters.filter(c=>c.id&&isBeing(c));
 const q=find.trim().toLocaleLowerCase('es');
 const shown=beings.filter(c=>cast.includes(c.id!)||!q||c.name.toLocaleLowerCase('es').includes(q));
 const source=local||moment?.video||'';
 useEffect(()=>()=>{if(local)URL.revokeObjectURL(local);},[local]);
 useEffect(()=>{dialog.current?.querySelector<HTMLElement>('input,button')?.focus();const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=overflow;};},[]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();close();}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[busy,close]);
 function pick(f:File|undefined){
  setError('');if(!f)return;
  if(f.type!=='video/mp4'&&!/\.mp4$/i.test(f.name))return setError('Elige un vídeo MP4.');
  if(f.size>VIDEO_LIMIT)return setError('El vídeo ocupa '+megabytes(f.size)+'; el máximo es '+megabytes(VIDEO_LIMIT)+'.');
  setFile(f);setLocal(URL.createObjectURL(f));setFramed(true);
  if(!title.trim())setTitle(f.name.replace(/\.mp4$/i,'').replace(/[_-]+/g,' ').slice(0,120));
 }
 function loaded(v:HTMLVideoElement){
  const d=Number.isFinite(v.duration)?v.duration:0;setDuration(d);
  const t=moment?.poster&&!file?0:posterTime(d);setFrame(t);if(t)v.currentTime=t;
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;setError('');
  if(!title.trim())return setError('Escribe el título del momento.');
  if(!source)return setError('Elige el vídeo del momento.');
  try{
   let poster=moment?.poster||'';
   const v=video.current;
   if(v&&(framed||!poster)){setBusy('Preparando la portada…');await seek(v,frame);const blob=await captureFrame(v);
    const form=new FormData();form.append('file',new File([blob],'portada.jpg',{type:'image/jpeg'}));form.append('purpose','image');
    poster=(await request<{url:string}>('/api/files',{method:'POST',body:form})).url;}
   let url=moment?.video||'';
   if(file){setBusy('Subiendo el vídeo… 0 %');url=await uploadVideo(file,p=>setBusy('Subiendo el vídeo… '+Math.round(p*100)+' %'));}
   setBusy('Guardando…');
   const chosen=cast.filter(id=>beings.some(c=>c.id===id));
   const kept=Object.fromEntries(chosen.filter(id=>forms[id]).map(id=>[id,forms[id]]));
   const named=parseGuests(guests);
   const next:Moment={id:moment?.id||newId(),title:title.trim(),video:url,poster,text:text.trim(),characters:chosen,free:kind==='free',...(kind==='noncanon'?{noncanon:true}:chapter?{chapter}:{}),...(Object.keys(kept).length?{forms:kept}:{}),...(named.length?{guests:named}:{}),...(duration?{seconds:Math.round(duration*10)/10}:{})};
   await save(next);
  }catch(err){setError((err as Error).message);setBusy('');}
 }
 return <div className="moment-editor" role="dialog" aria-modal="true" aria-labelledby="moment-editor-title" ref={dialog}>
  <form onSubmit={e=>void submit(e)}><fieldset disabled={!!busy}>
   <div className="moment-editor-top"><h2 id="moment-editor-title"><Clapperboard size={20}/> {moment?'Editar momento':'Nuevo momento'}</h2><button type="button" onClick={close} aria-label="Cerrar sin guardar (Escape)"><X size={18}/></button></div>
   <div className="moment-editor-grid">
    <section className="moment-editor-media">
     {source?<video ref={video} src={source} muted playsInline preload="auto" onLoadedMetadata={e=>loaded(e.currentTarget)}/>:<div className="moment-drop"><Film size={40} aria-hidden="true"/><p>Elige un vídeo MP4 de hasta {megabytes(VIDEO_LIMIT)}.</p></div>}
     <label className="moment-file"><span><Upload size={15}/> {source?'Cambiar el vídeo':'Elegir vídeo'}</span><input type="file" accept="video/mp4,.mp4" onChange={e=>pick(e.target.files?.[0])}/></label>
     {file&&<small>{file.name} · {megabytes(file.size)}{duration?' · '+formatDuration(duration):''}</small>}
     {source&&duration>0&&<label>Portada: elige el fotograma · {formatDuration(frame)}<input type="range" min={0} max={Math.max(0,duration-0.1)} step={0.1} value={frame} onChange={e=>{const t=Number(e.target.value);setFrame(t);setFramed(true);if(video.current)video.current.currentTime=t;}}/></label>}
     {moment&&!framed&&<small>Se mantiene la portada actual mientras no muevas la barra.</small>}
    </section>
    <section>
     <label>Título<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
     <fieldset className="moment-kind"><legend>Cómo encaja en la historia</legend>
      {([['canon','Como en la historia'],['free','Versión libre: se inspira en una escena, pero no ocurre así'],['noncanon','No canon: de otra historia del mismo universo']] as [MomentKind,string][]).map(([k,label])=><label key={k} className="moment-check"><input type="radio" name="moment-kind" checked={kind===k} onChange={()=>setKind(k)}/> {label}</label>)}
     </fieldset>
     {kind!=='noncanon'&&<label>Capítulo<select value={chapter} onChange={e=>setChapter(e.target.value)}><option value="">Sin capítulo</option>{chapters.map(c=><option key={c.id} value={c.id}>{c.position}. {chapterName(c.title)}</option>)}{chapter&&!chapters.some(c=>c.id===chapter)&&<option value={chapter}>Capítulo que ya no existe</option>}</select></label>}
     <label>Qué ocurre<textarea rows={4} maxLength={2000} value={text} onChange={e=>setText(e.target.value)} placeholder="La escena en dos o tres frases."/></label>
     <label>Otros personajes, sin ficha en el álbum<input maxLength={800} value={guests} onChange={e=>setGuests(e.target.value)} placeholder="Separados por comas: Fran, Ciscou…"/></label>
     {beings.length>0&&<fieldset className="moment-cast-pick"><legend>Quién sale {cast.length?'('+cast.length+')':''}</legend>
      {beings.length>12&&<input type="search" value={find} placeholder="Buscar personaje…" aria-label="Buscar personaje" onChange={e=>setFind(e.target.value)}/>}
      <div className="forge-cast-pick">{shown.map(c=>{const on=cast.includes(c.id!);return <label key={c.id} className={on?'on':''}><input type="checkbox" checked={on} onChange={()=>setCast(on?cast.filter(x=>x!==c.id):[...cast,c.id!].slice(0,30))}/>{c.name}</label>;})}</div>
      {beings.filter(c=>cast.includes(c.id!)&&(c.transformations||[]).length).map(c=><label key={c.id} className="moment-form-pick">Forma de {c.name}<select value={forms[c.id!]||''} onChange={e=>setForms({...forms,[c.id!]:e.target.value})}><option value="">Forma base</option>{c.transformations!.map(t=><option key={t.name} value={t.name}>{t.name}</option>)}</select></label>)}
     </fieldset>}
    </section>
   </div>
   {error&&<p className="story-error" role="alert">{error}</p>}
   <div className="moment-editor-actions">
    {moment&&<button type="button" className="story-danger" onClick={()=>{if(confirm('¿Quitar «'+moment.title+'» de Momentos? El vídeo quedará en Tus datos → Archivos sin usar hasta que lo elimines.')){setBusy('Quitando…');remove().catch(err=>{setError((err as Error).message);setBusy('');});}}}><Trash2 size={15}/> Quitar momento</button>}
    <span role="status">{busy}</span>
    <button type="button" onClick={close}>Cancelar</button>
    <button type="submit" className="story-primary">{moment?'Guardar cambios':'Añadir momento'}</button>
   </div>
  </fieldset></form>
 </div>;
}

/** Momentos: las escenas de la historia en vídeo, por capítulos. */
export default function Moments({story,focus=null,chapters:given,save,openCharacter,readChapter}:Props){
 const [chapters,setChapters]=useState<ChapterRef[]|null>(given||null),[filter,setFilter]=useState<MomentFilter>({kind:'all',character:null});
 const [playing,setPlaying]=useState<number|null>(null),[continuous,setContinuous]=useState(false),[editing,setEditing]=useState<Moment|null|'new'>(null);
 useEffect(()=>{if(given)return;let live=true;request<{chapters:ChapterRef[]}>('/api/chapters?story='+encodeURIComponent(story.id)).then(r=>{if(live)setChapters(r.chapters.map(c=>({id:c.id,position:c.position,title:c.title})));}).catch(()=>{if(live)setChapters([]);});return()=>{live=false;};},[story.id,given]);
 const view=useMemo(()=>momentsView(story,chapters||[]),[story,chapters]);
 const cards=useMemo(()=>filterCards(view.cards,filter),[view.cards,filter]);
 const people=useMemo(()=>momentCast(view.cards),[view.cards]);
 const others=useMemo(()=>momentGuests(view.cards),[view.cards]);
 const focused=useRef(false);
 useEffect(()=>{if(focused.current||!focus||!chapters)return;focused.current=true;const i=view.cards.findIndex(c=>c.moment.id===focus);if(i>=0){setFilter({kind:'all',character:null});setPlaying(i);}},[focus,chapters,view.cards]);
 async function store(moments:Moment[]){await save(moments);setEditing(null);}
 const all=story.moments||[];
 const editor=editing&&<Editor story={story} chapters={chapters||[]} moment={editing==='new'?null:editing} close={()=>setEditing(null)}
  save={m=>store(all.some(x=>x.id===m.id)?all.map(x=>x.id===m.id?m:x):[...all,m])}
  remove={()=>store(all.filter(x=>x.id!==(editing as Moment).id))}/>;
 if(!view.cards.length)return <><div className="story-empty forge-empty"><Clapperboard size={36} aria-hidden="true"/><h2>Las escenas de tu historia, en vídeo</h2><p>Sube un vídeo MP4 (hasta {megabytes(VIDEO_LIMIT)}), elige en qué capítulo pasa y quién sale. Se verán aquí en el orden de la historia.</p><button className="story-primary" onClick={()=>setEditing('new')}><Plus size={17}/> Añadir momento</button></div>{editor}</>;
 const groups=view.groups.map(g=>({...g,cards:g.cards.filter(c=>cards.includes(c))})).filter(g=>g.cards.length);
 const chaptersUsed=new Set(view.cards.map(c=>c.chapter?.id).filter(Boolean)).size;
 return <section className="moments" aria-labelledby="moments-title">
  <div className="story-heading"><div><span className="story-kicker">LA FORJA · MOMENTOS</span><h2 id="moments-title"><Clapperboard size={21} aria-hidden="true"/> Momentos</h2><p>{view.cards.length===1?'1 momento':view.cards.length+' momentos'} · {formatTotal(view.seconds)} de vídeo{chaptersUsed?' · en '+(chaptersUsed===1?'1 capítulo':chaptersUsed+' capítulos'):''}{view.free?' · '+(view.free===1?'1 versión libre':view.free+' versiones libres'):''}{view.noncanon?' · '+view.noncanon+' no canon':''}</p></div>
   <div className="moment-actions"><button type="button" disabled={!cards.length} onClick={()=>{setContinuous(true);setPlaying(0);}}><ListVideo size={17}/> Verlos seguidos</button><button type="button" className="story-primary" onClick={()=>setEditing('new')}><Plus size={17}/> Añadir momento</button></div></div>
  <div className="moment-toolbar">
   <nav className="album-chips" aria-label="Filtrar momentos">
    <button type="button" aria-pressed={filter.kind==='all'} onClick={()=>setFilter({...filter,kind:'all'})}>Todos <b>{view.cards.length}</b></button>
    {view.free+view.noncanon>0&&<button type="button" aria-pressed={filter.kind==='canon'} onClick={()=>setFilter({...filter,kind:filter.kind==='canon'?'all':'canon'})}>Como en la historia <b>{view.cards.length-view.free-view.noncanon}</b></button>}
    {view.free>0&&<button type="button" aria-pressed={filter.kind==='free'} onClick={()=>setFilter({...filter,kind:filter.kind==='free'?'all':'free'})}>Versión libre <b>{view.free}</b></button>}
    {view.noncanon>0&&<button type="button" aria-pressed={filter.kind==='noncanon'} onClick={()=>setFilter({...filter,kind:filter.kind==='noncanon'?'all':'noncanon'})}>No canon <b>{view.noncanon}</b></button>}
   </nav>
   {people.length+others.length>1&&<label className="moment-who"><span className="story-sr">Filtrar por personaje</span><select value={filter.character||''} onChange={e=>setFilter({...filter,character:e.target.value||null})}><option value="">Todos los personajes</option>
    {others.length>0?<><optgroup label="Del álbum">{people.map(p=><option key={p.character.id} value={p.character.id}>{p.character.name} ({p.n})</option>)}</optgroup><optgroup label="Sin ficha en el álbum">{others.map(p=><option key={p.name} value={'guest:'+p.name}>{p.name} ({p.n})</option>)}</optgroup></>:people.map(p=><option key={p.character.id} value={p.character.id}>{p.character.name} ({p.n})</option>)}
   </select></label>}
  </div>
  {!cards.length?<p className="album-none" role="status">Ningún momento coincide con el filtro.</p>:<div className="moment-groups">{groups.map(g=><section key={g.noncanon?'noncanon':g.chapter?.id||'none'} className={'moment-group'+(g.noncanon?' noncanon':'')} style={{'--n':g.cards.length} as CSSProperties} aria-label={g.noncanon?'No canon: otras historias del mismo universo':g.chapter?chapterLabel(g.chapter):'Sin capítulo'}>
   <header><span className="moment-cap">{g.noncanon?'NO CANON':g.chapter?'CAPÍTULO '+g.chapter.position:'SIN CAPÍTULO'}</span>{g.noncanon?<h3>Mismo universo, otras historias</h3>:g.chapter&&<h3>{chapterName(g.chapter.title)}</h3>}{g.noncanon&&<p>Escenas que no ocurren en esta historia.</p>}{g.chapter&&<button type="button" onClick={()=>readChapter(g.chapter!.id)}><BookOpen size={14}/> Leer el capítulo</button>}</header>
   <div className="moment-grid">{g.cards.map(c=><MomentTile key={c.moment.id} card={c} play={()=>{setContinuous(false);setPlaying(cards.indexOf(c));}} edit={()=>setEditing(c.moment)} open={openCharacter}/>)}</div>
  </section>)}</div>}
  {playing!==null&&cards[playing]&&<Player cards={cards} at={playing} go={setPlaying} close={()=>setPlaying(null)} continuous={continuous} setContinuous={setContinuous} open={openCharacter} read={readChapter} edit={i=>setEditing(all[i])}/>}
  {editor}
 </section>;
}
