'use client';
import {useEffect,useState} from 'react';
import {Search,SlidersHorizontal} from 'lucide-react';
import {request} from '../client';
import {Card,Empty,Head,Skeleton} from './common';
import type {Archive,Media} from '../model';
export default function Explore({archive,open,add}:{archive:Archive;open:(m:Media)=>void;add:(m:Media)=>void}){
 const [query,setQuery]=useState(''),[sort,setSort]=useState('popular'),[format,setFormat]=useState(''),[year,setYear]=useState(''),[airing,setAiring]=useState(''),[genre,setGenre]=useState('');
 const [page,setPage]=useState(1),[data,setData]=useState<{items:Media[];hasNext:boolean}>({items:[],hasNext:false}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0),[more,setMore]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();setLoading(true);setError('');
  const timer=setTimeout(()=>{request<typeof data>('/api/anime/catalog?'+new URLSearchParams({q:query,sort,format,year,airing,genre,page:String(page)}),{signal:abort.signal})
   .then(setData).catch(e=>{if(!abort.signal.aborted)setError(e.message);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});},450);
  return()=>{clearTimeout(timer);abort.abort();};
 },[query,sort,format,year,airing,genre,page,retry]);
 function change(set:(s:string)=>void,value:string){set(value);setPage(1);}
 return <><Head eyebrow="01 / DESCUBRIR" title="Tu próximo universo" description="Busca una historia que se quede contigo. Catálogo real de Kitsu."/>
 <div className="a-toolbar"><label className="a-search"><Search size={19}/><span className="sr-only">Buscar anime</span><input placeholder="Título original, inglés o alternativo…" value={query} onChange={e=>change(setQuery,e.target.value)}/></label><button className="a-button secondary" aria-expanded={more} onClick={()=>setMore(!more)}><SlidersHorizontal size={16}/> Filtros</button><label><span className="sr-only">Ordenar catálogo</span><select value={sort} onChange={e=>change(setSort,e.target.value)}><option value="popular">Popularidad</option><option value="score">Mejor puntuados</option><option value="newest">Más recientes</option><option value="oldest">Más antiguos</option><option value="title">Alfabético</option></select></label></div>
 {more&&<div className="a-filters">
 <label>Formato<select value={format} onChange={e=>change(setFormat,e.target.value)}><option value="">Todos</option>{['TV','movie','OVA','ONA','special'].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Año<input type="number" min="1900" max="2100" placeholder="Todos" value={year} onChange={e=>change(setYear,e.target.value)}/></label>
 <label>Emisión<select value={airing} onChange={e=>change(setAiring,e.target.value)}><option value="">Todas</option><option value="current">En emisión</option><option value="finished">Finalizado</option><option value="upcoming">Próximamente</option></select></label>
 <label>Género<select value={genre} onChange={e=>change(setGenre,e.target.value)}><option value="">Todos</option>{[['action','Acción'],['adventure','Aventura'],['comedy','Comedia'],['drama','Drama'],['fantasy','Fantasía'],['romance','Romance'],['science-fiction','Ciencia ficción'],['thriller','Thriller']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 </div>}
 {error?<div className="a-error" role="alert">{error}<button onClick={()=>setRetry(retry+1)}>Reintentar consulta</button></div>:loading?<Skeleton/>:data.items.length?<><div className="a-section-label"><span>{query?'RESULTADOS DE BÚSQUEDA':'EXPLORA EL CATÁLOGO'}</span><small>PÁGINA {page}</small></div><div className={'a-grid '+(archive.prefs.view==='list'?'a-list':'')}>{data.items.map(m=><Card key={m.id} media={m} item={archive.library.find(x=>x.media.id===m.id)} prefs={archive.prefs} onOpen={()=>open(m)} onAdd={()=>add(m)}/>)}</div><div className="a-pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>← Anterior</button><span>Página {page}</span><button disabled={!data.hasNext} onClick={()=>setPage(page+1)}>Siguiente →</button></div></>:<Empty title="No encontramos ese anime">Prueba con otro título o elimina algún filtro.</Empty>}
 <p className="a-source">Datos e imágenes de <a href="https://kitsu.app" target="_blank" rel="noreferrer">Kitsu</a>. Las sinopsis se muestran en el idioma facilitado por la fuente.</p></>;
}
