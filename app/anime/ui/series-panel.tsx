'use client';
import {useState} from 'react';
import {type LibraryItem,type Series,states} from '../model';
import {request} from '../client';
import {Art} from './common';
export default function SeriesPanel({series,items,saveSeries,save,remove,busy}:{series:Series;items:LibraryItem[];saveSeries:(s:Series)=>Promise<void>;save:(i:LibraryItem)=>Promise<void>;remove:(i:LibraryItem)=>Promise<void>;busy:boolean}){
 const [edit,setEdit]=useState(false),[draft,setDraft]=useState(series),[error,setError]=useState(''),[pending,setPending]=useState(false);
 async function run(fn:()=>Promise<void>){setPending(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setPending(false);}}
 const locked=busy||pending;
 const ordered=[...items].sort((a,b)=>a.personal.seasonOrder-b.personal.seasonOrder||a.media.title.localeCompare(b.media.title,'es',{numeric:true}));
 return <section className="a-series-panel a-panel"><div className="a-reading-section-title"><h2>Temporadas y obras</h2><button disabled={locked} className="a-button secondary" onClick={()=>{setDraft(series);setEdit(!edit);}}>{edit?'Cancelar':'Editar anime y portada'}</button></div>
 <p className="a-muted">{items.reduce((n,x)=>n+x.personal.watched,0)} / {items.some(x=>x.media.episodes===null)?'?':items.reduce((n,x)=>n+x.media.episodes!,0)} episodios vistos en total.</p>
 {error&&<p role="alert" className="a-error">{error}</p>}
 {edit&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{await saveSeries(draft);setEdit(false);});}}><fieldset disabled={locked}>
 <label>Título del anime<input required maxLength={300} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <label>Sinopsis general<textarea rows={4} maxLength={20000} value={draft.synopsis} onChange={e=>setDraft({...draft,synopsis:e.target.value})}/></label>
 <label>Portada · enlace HTTPS<input value={draft.poster} onChange={e=>setDraft({...draft,poster:e.target.value})}/></label>
 <label>Subir portada · PNG, JPG o WebP<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(!f)return;void run(async()=>{if(f.size>20*1024*1024)throw new Error('La imagen supera 20 MB.');const data=new FormData();data.append('file',f);data.append('purpose','image');const r=await request<{url:string}>('/api/files',{method:'POST',body:data});setDraft(d=>({...d,poster:r.url}));});}}/></label>
 <div className="a-cover-options">{items.filter(x=>x.media.poster).map(x=><button type="button" key={x.media.id} aria-label={'Usar portada de '+x.media.title} aria-pressed={draft.poster===x.media.poster} onClick={()=>setDraft({...draft,poster:x.media.poster})}><Art src={x.media.poster} alt={x.media.title}/></button>)}</div>
 {draft.poster&&<div className="a-cover-preview"><Art src={draft.poster} alt="Vista previa"/></div>}
 <button className="a-button" type="submit">Guardar ficha principal</button></fieldset></form>}
 {(['season','movie','special'] as const).map(kind=>{const list=ordered.filter(x=>x.personal.seasonKind===kind);return !!list.length&&<details key={kind} open><summary>{kind==='season'?'Temporadas':kind==='movie'?'Películas':'Especiales'} · {list.length}</summary><div className="a-inline-seasons">{list.map(x=><SeasonRow key={x.media.id+':'+x.revision} item={x} busy={locked} save={i=>run(()=>save(i))} remove={()=>{if(confirm('¿Eliminar '+x.media.title+' y su progreso?'))void run(()=>remove(x));}}/>)}</div></details>;})}
 </section>;
}
function SeasonRow({item,busy,save,remove}:{item:LibraryItem;busy:boolean;save:(i:LibraryItem)=>Promise<void>;remove:()=>void}){
 const [editing,setEditing]=useState(false),[x,setX]=useState(item);
 return <article><div className="a-inline-season-title"><b>{item.media.title}</b><small>{item.personal.watched}/{item.media.episodes??'?'} ep. · {item.personal.status}</small></div><div className="a-inline-actions"><button disabled={busy} onClick={()=>{setX(item);setEditing(!editing);}}>{editing?'Cancelar':'Editar'}</button><button disabled={busy||item.media.episodes===null||item.personal.status==='Completado'} onClick={()=>void save({...item,personal:{...item.personal,status:'Completado'}})}>Completar</button></div>
 {editing&&<form onSubmit={e=>{e.preventDefault();void save(x);}}><fieldset disabled={busy}><div className="a-form-row"><label>Nombre<input required value={x.media.title} maxLength={300} onChange={e=>setX({...x,media:{...x.media,title:e.target.value}})}/></label><label>Tipo<select value={x.personal.seasonKind} onChange={e=>setX({...x,personal:{...x.personal,seasonKind:e.target.value as typeof x.personal.seasonKind}})}><option value="season">Temporada</option><option value="movie">Película</option><option value="special">Especial</option></select></label><label>Orden<input type="number" min="0" max="10000" value={x.personal.seasonOrder} onChange={e=>setX({...x,personal:{...x.personal,seasonOrder:Number(e.target.value)}})}/></label><label>Total de episodios<input type="number" min="0" max="100000" value={x.media.episodes??''} onChange={e=>setX({...x,media:{...x.media,episodes:e.target.value===''?null:Number(e.target.value)}})}/></label><label>Vistos<input type="number" min="0" max={x.media.episodes??100000} value={x.personal.watched} onChange={e=>setX({...x,personal:{...x.personal,watched:Number(e.target.value)}})}/></label><label>Estado<select value={x.personal.status} onChange={e=>setX({...x,personal:{...x.personal,status:e.target.value as typeof x.personal.status}})}>{states.map(s=><option key={s}>{s}</option>)}</select></label></div><div className="a-actions"><button type="submit" className="a-button">Guardar temporada</button><button type="button" className="a-danger" onClick={remove}>Eliminar temporada</button></div></fieldset></form>}
 </article>;
}
