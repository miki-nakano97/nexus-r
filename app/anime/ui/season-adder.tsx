'use client';
import {useEffect,useState} from 'react';
import {mediaSchema,type Media,type LibraryItem} from '../model';
import {request} from '../client';
import {Art} from './common';

export default function SeasonAdder({related,library,add,busy}:{related:Media[];library:LibraryItem[];add:(m:Media)=>Promise<void>;busy:boolean}){
 const [query,setQuery]=useState(''),[results,setResults]=useState<Media[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[pending,setPending]=useState(false);
 useEffect(()=>{
  if(!query.trim()){setResults([]);setLoading(false);return;}
  const c=new AbortController();setLoading(true);
  const timer=setTimeout(()=>{request<{items:Media[]}>('/api/anime/catalog?'+new URLSearchParams({q:query,page:'1'}),{signal:c.signal}).then(r=>{setResults(r.items);setError('');}).catch(e=>{if(!c.signal.aborted)setError(e.message);}).finally(()=>{if(!c.signal.aborted)setLoading(false);});},450);
  return()=>{clearTimeout(timer);c.abort();};
 },[query]);
 async function insert(m:Media){setPending(true);setError('');try{await add(m);}catch(e){setError((e as Error).message);}finally{setPending(false);}}
 const disabled=busy||pending;
 return <details className="a-season-adder"><summary>Añadir temporada</summary>
 <p className="a-muted">Se guardará dentro de esta ficha, con su propio seguimiento.</p>
 <label>Buscar temporada<input placeholder="Nombre del anime o de la temporada…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {error&&<p className="a-error" role="alert">{error}</p>}
 {loading?<p role="status">Buscando…</p>:<div className="a-related">{(query.trim()?results:related).map(m=>{
  const exists=library.some(x=>x.media.id===m.id);
  return <button key={m.id} disabled={disabled||exists} onClick={()=>void insert(m)}><Art src={m.poster} alt=""/><span>{m.title}<small>{m.format} · {m.episodes??'?'} episodios · {exists?'Ya está en tu biblioteca':'Añadir a esta ficha'}</small></span></button>;
 })}</div>}
 {!loading&&query.trim()&&!results.length&&<p className="a-muted">Sin resultados. Puedes crear la temporada manualmente.</p>}
 <details><summary>Crear temporada manual</summary><form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);void insert(mediaSchema.parse({id:'local-'+crypto.randomUUID(),title:f.get('title'),episodes:f.get('episodes')?Number(f.get('episodes')):null}));}}>
 <fieldset disabled={disabled}><label>Nombre<input name="title" required maxLength={300} placeholder="Temporada 2"/></label><label>Episodios<input name="episodes" type="number" min="0" max="100000" placeholder="Si los conoces"/></label><button type="submit" className="a-button">Añadir a esta ficha</button></fieldset>
 </form></details>
 </details>;
}
