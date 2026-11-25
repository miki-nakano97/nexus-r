'use client';
import {useState} from 'react';
import type {LibraryItem} from '../model';
export default function GroupEditor({items,save,close}:{items:LibraryItem[];save:(name:string,items:LibraryItem[])=>Promise<void>;close:()=>void}){
 const [name,setName]=useState(''),[selected,setSelected]=useState<string[]>([]),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const visible=items.filter(x=>(x.media.title+' '+x.personal.group).toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')));
 return <form className="a-panel" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await save(name,items.filter(x=>selected.includes(x.media.id)));close();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><fieldset disabled={busy}>
 <h2>Agrupar temporadas</h2><p className="a-muted">Selecciona las temporadas que ya tienes en tu biblioteca. Compartirán una portada y un nombre, conservando sus episodios, notas y valoraciones.</p>
 <label>Partir de un grupo existente<select value="" onChange={e=>{const group=e.target.value;if(group){setName(group);setSelected(items.filter(x=>x.personal.group.toLocaleLowerCase('es')===group.toLocaleLowerCase('es')).map(x=>x.media.id));}}}><option value="">Seleccionar grupo…</option>{[...new Set(items.map(x=>x.personal.group).filter(Boolean))].map(g=><option key={g}>{g}</option>)}</select></label>
 <label>Nombre del anime o grupo<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)} list="existing-anime-groups" placeholder="Ej.: Attack on Titan"/></label>
 <datalist id="existing-anime-groups">{[...new Set(items.map(x=>x.personal.group).filter(Boolean))].map(g=><option key={g} value={g}/>)}</datalist>
 <label>Buscar temporadas<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Busca por título o grupo…"/></label>
 <button type="button" onClick={()=>setSelected([...new Set([...selected,...visible.map(x=>x.media.id)])])}>Seleccionar resultados ({visible.length})</button>
 <button type="button" onClick={()=>setSelected([])}>Limpiar selección</button>
 <div className="a-season-picker">{visible.map(x=><label className="a-check" key={x.media.id}><input type="checkbox" checked={selected.includes(x.media.id)} onChange={e=>setSelected(e.target.checked?[...selected,x.media.id]:selected.filter(id=>id!==x.media.id))}/><span>{x.media.title}<small className="a-muted"> · {x.personal.watched}/{x.media.episodes??'?'} episodios{x.personal.group&&' · Grupo actual: '+x.personal.group}</small></span></label>)}</div>
 {!visible.length&&<p>No hay temporadas que coincidan. Añádelas primero desde Explorar anime.</p>}
 {error&&<p role="alert" className="a-error">{error}</p>}
 <div className="a-actions"><button className="a-button" disabled={selected.length<2||!name.trim()} type="submit">{busy?'Agrupando…':`Agrupar ${selected.length} temporadas`}</button><button type="button" onClick={close}>Cancelar</button></div>
 </fieldset></form>;
}
