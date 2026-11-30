'use client';
import {useState} from 'react';
import {Clapperboard,Plus,Search,X,LoaderCircle,Heart,Eye,EyeOff,Star,Trash2,RotateCcw,ExternalLink,PencilLine,Check} from 'lucide-react';
import Picture from './picture';
import type {Entry} from './lib/model';
import type {CatalogMovie,MovieDetail} from './movies/catalog';
import {info,isSeen,viewings,movieStats,filterMovies,sortMovies,movieFromCatalog,blankMovie,inArchive,runtime,today,movieFilters,movieSorts,type MovieFilter,type MovieSort} from './lib/movies';

const fmt=(n:number)=>n.toLocaleString('es-ES',{maximumFractionDigits:1});
const longDay=(d:string)=>new Date(d+'T00:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'});

async function call<T>(url:string,init?:RequestInit):Promise<T>{
 let r:Response;
 try{r=await fetch(url,{...init,signal:AbortSignal.timeout(60000)});}catch{throw new Error('No se pudo contactar con NEXUS-R. Comprueba que el servidor siga abierto.');}
 const data=await r.json().catch(()=>({})) as T&{error?:string};
 if(!r.ok)throw new Error(r.status===401?'Tu sesión ha terminado. Vuelve a entrar en NEXUS-R.':data.error||'No se pudo completar la operación.');
 return data;
}
const saveEntry=(e:Entry)=>call<{entry:Entry}>('/api/entries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(e)}).then(d=>d.entry);

function MovieCard({e,open}:{e:Entry;open:()=>void}){
 const m=info(e),seen=isSeen(e);
 return <button className={'movie-card'+(seen?'':' pending')} onClick={open} aria-label={e.title+(m.year?' ('+m.year+')':'')+(seen?'':', por ver')}>
  <div className="movie-poster"><Picture src={e.cover} title={e.title}/>{!seen&&<span className="movie-ribbon">POR VER</span>}{m.favorite&&<span className="movie-fav" aria-hidden="true"><Heart size={14}/></span>}</div>
  <b>{e.title}</b>
  <small>{[m.year,runtime(m.minutes)].filter(Boolean).join(' · ')||'Película'}</small>
  {e.rating>0&&<span className="movie-rating"><Star size={12}/>{fmt(e.rating)}</span>}
  {viewings(e)>1&&<span className="movie-again">{viewings(e)} VECES</span>}
 </button>;
}

/** Search Wikidata, preview the film, then save it as seen or as watchlist. */
function AddMovie({movies,close,saved,manual}:{movies:Entry[];close:()=>void;saved:(e:Entry)=>void;manual:()=>void}){
 const [q,setQ]=useState(''),[results,setResults]=useState<CatalogMovie[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[detail,setDetail]=useState<MovieDetail|null>(null);
 async function search(ev:React.FormEvent){ev.preventDefault();if(q.trim().length<2||busy)return;setBusy('search');setError('');setDetail(null);
  try{setResults((await call<{results:CatalogMovie[]}>('/api/movies/catalog?q='+encodeURIComponent(q.trim()))).results);}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function pick(m:CatalogMovie){if(busy)return;setBusy(m.qid);setError('');
  try{setDetail((await call<{movie:MovieDetail}>('/api/movies/catalog?id='+m.qid)).movie);}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function add(seen:boolean){if(!detail||busy)return;setBusy('save');setError('');
  try{saved(await saveEntry(movieFromCatalog(detail,seen)));close();}catch(e){setError((e as Error).message);setBusy('');}}
 const already=detail?inArchive(movies,detail.qid):null;
 return <div className="overlay" onKeyDown={e=>{if(e.key==='Escape')close();}}><section className="modal movie-add" role="dialog" aria-modal="true" aria-labelledby="movie-add-title">
  <button className="close" aria-label="Cerrar" onClick={close}><X/></button>
  <div className="eyebrow">PELÍCULAS · CATÁLOGO WIKIDATA</div>
  <h2 id="movie-add-title">Añadir película<span className="movie-dot">.</span></h2>
  <form className="movie-search" onSubmit={search} role="search">
   <Search size={17} aria-hidden="true"/>
   <input autoFocus value={q} onChange={e=>setQ(e.target.value)} placeholder="Título de la película (por ejemplo, El laberinto del fauno)" aria-label="Buscar película"/>
   <button className="primary" disabled={!!busy||q.trim().length<2}>{busy==='search'?<LoaderCircle className="spin" size={16}/>:'BUSCAR'}</button>
  </form>
  {error&&<p className="form-error" role="alert">{error}</p>}
  {detail?<div className="movie-preview">
   <div className="movie-preview-poster"><Picture src={detail.poster} title={detail.title}/></div>
   <div>
    <button className="link-back" onClick={()=>setDetail(null)}>← Volver a los resultados</button>
    <h3>{detail.title}</h3>
    {detail.original&&detail.original!==detail.title&&<p className="movie-original">{detail.original}</p>}
    <p className="movie-meta">{[detail.year,runtime(detail.minutes),detail.country].filter(Boolean).join(' · ')}</p>
    {detail.director&&<p><span className="mono">DIRECCIÓN</span> {detail.director}</p>}
    {detail.genres.length>0&&<p className="movie-genres">{detail.genres.map(g=><span key={g}>{g}</span>)}</p>}
    {detail.cast.length>0&&<p><span className="mono">REPARTO</span> {detail.cast.join(', ')}</p>}
    {detail.synopsis&&<p className="movie-synopsis">{detail.synopsis}</p>}
    {already?<p className="hint">Ya está en tu archivo como «{already.title}».</p>:<div className="movie-actions">
     <button className="primary" disabled={!!busy} onClick={()=>void add(true)}><Eye size={16}/> LA HE VISTO</button>
     <button className="outline" disabled={!!busy} onClick={()=>void add(false)}><Plus size={16}/> QUIERO VERLA</button>
    </div>}
   </div>
  </div>:results&&<ul className="movie-results">
   {results.length===0&&<li className="empty-line">No he encontrado películas con ese título. Prueba con el título original o añádela a mano.</li>}
   {results.map(m=>{const own=inArchive(movies,m.qid);return <li key={m.qid}><button onClick={()=>void pick(m)} disabled={!!busy}>
    <span className="movie-thumb"><Picture src={m.poster} title={m.title}/></span>
    <span><b>{m.title}{m.year&&<small> ({m.year})</small>}</b><em>{m.description||(m.original&&m.original!==m.title?m.original:'Película')}</em>{own&&<i className="movie-own"><Check size={12}/> En tu archivo</i>}</span>
    {busy===m.qid&&<LoaderCircle className="spin" size={16}/>}
   </button></li>;})}
  </ul>}
  <footer className="movie-add-foot"><span>Datos de Wikidata y pósters de Wikipedia. Las consultas van despacio a propósito para no saturar el catálogo.</span><button className="link-back" onClick={manual}>No la encuentro: añadir a mano</button></footer>
 </section></div>;
}

/** The film card: your rating, favourite, every viewing and notes; catalog data editable by hand. */
function MovieModal({movie,close,saved,removed}:{movie:Entry;close:()=>void;saved:(e:Entry)=>void;removed:(id:string)=>void}){
 const isNew=!movie.title;
 const [draft,setDraft]=useState<Entry>(()=>structuredClone({...movie,movie:info(movie)})),[editing,setEditing]=useState(isNew),[busy,setBusy]=useState(false),[error,setError]=useState(''),[date,setDate]=useState(today());
 const m=info(draft),seen=isSeen(draft);
 const set=(patch:Partial<Entry>)=>setDraft(d=>({...d,...patch}));
 const setM=(patch:Partial<ReturnType<typeof info>>)=>setDraft(d=>({...d,movie:{...info(d),...patch}}));
 const addView=(day:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;setM({watched:[...m.watched,day].sort()});set({status:'Completado'});};
 const dropView=(i:number)=>{const w=m.watched.filter((_,j)=>j!==i);setM({watched:w});if(!w.length)set({status:'Pendiente'});};
 async function save(){if(busy)return;if(!draft.title.trim()){setError('Escribe el título.');return;}setBusy(true);setError('');
  try{saved(await saveEntry({...draft,status:m.watched.length||draft.status==='Completado'?'Completado':'Pendiente'}));close();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function remove(){if(busy||!confirm('¿Eliminar «'+movie.title+'» de tus películas?'))return;setBusy(true);
  try{await call('/api/entries?id='+encodeURIComponent(movie.id),{method:'DELETE'});removed(movie.id);close();}catch(e){setError((e as Error).message);setBusy(false);}}
 const num=(v:string)=>v===''?null:Math.max(0,Math.round(Number(v)))||null;
 return <div className="overlay" onKeyDown={e=>{if(e.key==='Escape')close();}}><section className="modal movie-modal" role="dialog" aria-modal="true" aria-labelledby="movie-title">
  <button className="close" aria-label="Cerrar ficha" onClick={close}><X/></button>
  <div className="movie-detail">
   <div className="movie-detail-poster"><Picture src={draft.cover} title={draft.title}/></div>
   <div className="movie-detail-body">
    <div className="eyebrow">PELÍCULAS / {seen?'VISTA':'POR VER'}{m.qid&&<> · <a href={'https://www.wikidata.org/wiki/'+m.qid} target="_blank" rel="noreferrer">WIKIDATA <ExternalLink size={11}/></a></>}</div>
    {editing?<div className="movie-form">
     <label>Título<input value={draft.title} onChange={e=>set({title:e.target.value})} maxLength={160} autoFocus/></label>
     <label>Título original<input value={m.original} onChange={e=>setM({original:e.target.value})} maxLength={200}/></label>
     <div className="movie-form-row"><label>Año<input type="number" min={1870} max={2100} value={m.year??''} onChange={e=>setM({year:num(e.target.value)})}/></label><label>Minutos<input type="number" min={0} max={1500} value={m.minutes??''} onChange={e=>setM({minutes:num(e.target.value)})}/></label></div>
     <label>Dirección<input value={m.director} onChange={e=>setM({director:e.target.value})} maxLength={300}/></label>
     <label>Géneros<input value={draft.genre} onChange={e=>set({genre:e.target.value})} maxLength={100} placeholder="Drama, Ciencia ficción"/></label>
     <label>Póster (URL HTTPS)<input value={draft.cover} onChange={e=>set({cover:e.target.value.trim()})} maxLength={2000} placeholder="https://…"/></label>
     <label>Sinopsis<textarea rows={4} value={draft.synopsis} onChange={e=>set({synopsis:e.target.value})} maxLength={12000}/></label>
    </div>:<>
     <h2 id="movie-title">{draft.title}</h2>
     {m.original&&m.original!==draft.title&&<p className="movie-original">{m.original}</p>}
     <p className="movie-meta">{[m.year,runtime(m.minutes),m.country].filter(Boolean).join(' · ')}</p>
     {m.director&&<p><span className="mono">DIRECCIÓN</span> {m.director}</p>}
     {draft.genre&&<p className="movie-genres">{draft.genre.split(',').map(g=>g.trim()).filter(Boolean).map(g=><span key={g}>{g}</span>)}</p>}
     {m.cast.length>0&&<p><span className="mono">REPARTO</span> {m.cast.join(', ')}</p>}
     {draft.synopsis&&<p className="movie-synopsis">{draft.synopsis}</p>}
    </>}
    <div className="movie-personal">
     <div className="movie-rate" role="group" aria-label="Tu nota">
      <span className="mono">TU NOTA</span>
      <input type="range" min={0} max={10} step={0.5} value={draft.rating} onChange={e=>set({rating:Number(e.target.value)})} aria-label="Tu nota de 0 a 10"/>
      <b>{draft.rating>0?fmt(draft.rating):'—'}<small>/10</small></b>
     </div>
     <button className={'outline movie-fav-toggle'+(m.favorite?' on':'')} aria-pressed={m.favorite} onClick={()=>setM({favorite:!m.favorite})}><Heart size={15}/> {m.favorite?'FAVORITA':'MARCAR FAVORITA'}</button>
     <button className="outline" onClick={()=>seen?(setM({watched:[]}),set({status:'Pendiente'})):addView(today())}>{seen?<><EyeOff size={15}/> PASAR A POR VER</>:<><Eye size={15}/> LA HE VISTO HOY</>}</button>
    </div>
    <div className="movie-views">
     <h3>Visionados <span className="movie-dot">/ {m.watched.length}</span></h3>
     {m.watched.length?<ul>{m.watched.map((d,i)=><li key={d+i}><span>{longDay(d)}</span><button aria-label={'Quitar el visionado del '+longDay(d)} onClick={()=>dropView(i)}><X size={13}/></button></li>)}</ul>:<p className="hint">{seen?'Vista, sin fecha.':'Todavía en tu lista de pendientes.'}</p>}
     <div className="movie-view-add"><input type="date" value={date} max={today()} onChange={e=>setDate(e.target.value)} aria-label="Fecha del visionado"/><button className="outline" onClick={()=>addView(date)}><RotateCcw size={14}/> {seen?'LA HE VUELTO A VER':'AÑADIR VISIONADO'}</button></div>
    </div>
    <label className="movie-notes">Tus notas<textarea rows={3} value={m.notes} onChange={e=>setM({notes:e.target.value})} maxLength={6000} placeholder="Qué te pareció, con quién la viste, la escena que no olvidas…"/></label>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="movie-actions">
     <button className="primary" disabled={busy} onClick={()=>void save()}>{busy?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} GUARDAR</button>
     {!editing&&<button className="outline" onClick={()=>setEditing(true)}><PencilLine size={15}/> EDITAR DATOS</button>}
     {!isNew&&<button className="delete" disabled={busy} onClick={()=>void remove()}><Trash2 size={15}/> Eliminar</button>}
    </div>
   </div>
  </div>
 </section></div>;
}

/** `focus` opens one film's card on arrival (from search, Archivo or the galaxy); `unfocus` is called when it closes. */
export default function Movies({movies,order,signedIn,saved,removed,focus=null,unfocus}:{movies:Entry[];order:string[];signedIn:boolean;saved:(e:Entry)=>void;removed:(id:string)=>void;focus?:string|null;unfocus?:()=>void}){
 const [filter,setFilter]=useState<MovieFilter>('Todas'),[sort,setSort]=useState<MovieSort>('recent'),[query,setQuery]=useState(''),[adding,setAdding]=useState(false),[open,setOpen]=useState<Entry|null>(()=>movies.find(e=>e.id===focus)||null);
 const stats=movieStats(movies),list=sortMovies(filterMovies(movies,filter,query),sort,order);
 const heading=<div className="collection-heading"><div><div className="eyebrow">ARCHIVO / 03 · CINE</div><h1>Películas<span className="movie-dot">.</span></h1><p>Todo lo que he visto. Todo lo que me queda por ver.</p></div>
  {signedIn?<button className="primary" onClick={()=>setAdding(true)}><Plus size={18}/> AÑADIR PELÍCULA</button>:<a className="primary" href="/signin-with-chatgpt?return_to=/?s=movie">Entrar</a>}</div>;
 return <div className="movies">
  {heading}
  {movies.length>0&&<div className="movie-stats">
   <article><Eye size={17}/><strong>{fmt(stats.seen)}</strong><span>{stats.seen===1?'película vista':'películas vistas'}</span></article>
   <article><Clapperboard size={17}/><strong>{fmt(stats.pending)}</strong><span>por ver</span></article>
   <article><RotateCcw size={17}/><strong>{fmt(stats.hours)}</strong><span>horas de cine</span></article>
   <article><Star size={17}/><strong>{stats.average===null?'—':fmt(stats.average)}</strong><span>nota media</span></article>
  </div>}
  {movies.length>0&&<div className="filters"><div className="pills">{movieFilters.map(f=><button key={f} className={filter===f?'selected':''} onClick={()=>setFilter(f)}>{f}</button>)}</div>
   <div className="search-group"><select aria-label="Ordenar películas" value={sort} onChange={e=>setSort(e.target.value as MovieSort)}>{Object.entries(movieSorts).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
   <label className="search"><Search size={16} aria-hidden="true"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Título, director, actor…" aria-label="Buscar en tus películas"/></label></div></div>}
  {movies.length>0&&<div className="result-count">{list.length} {list.length===1?'PELÍCULA':'PELÍCULAS'}</div>}
  {list.length?<div className="movie-grid">{list.map(e=><MovieCard key={e.id} e={e} open={()=>setOpen(e)}/>)}</div>:
   <div className="empty"><div className="empty-glyph"><Clapperboard/></div><h2>{movies.length?'Nada con ese filtro.':'Tu cine empieza aquí.'}</h2>
    <p>{movies.length?'Prueba otro título o cambia el filtro.':'Busca cualquier película real: título, año, director, reparto, sinopsis y póster salen solos del catálogo.'}</p>
    {!movies.length&&signedIn&&<button className="outline" onClick={()=>setAdding(true)}>AÑADIR MI PRIMERA PELÍCULA</button>}</div>}
  {adding&&<AddMovie movies={movies} close={()=>setAdding(false)} saved={saved} manual={()=>{setAdding(false);setOpen(blankMovie());}}/>}
  {open&&<MovieModal key={open.id} movie={open} close={()=>{setOpen(null);unfocus?.();}} saved={saved} removed={removed}/>}
 </div>;
}
