'use client';
import {useEffect,useRef,useState} from 'react';
import {FolderPlus,Star,X,Plus,Check,Settings2} from 'lucide-react';
import {emptyShelves,shelvesSchema,toggle,type Shelves} from './lib/game-shelves';
import type {Entry} from './lib/model';

const url='/api/game-shelves';
export function useShelves(signedIn:boolean){
 const [data,setData]=useState(emptyShelves),[active,setActive]=useState('');
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [editing,setEditing]=useState<{game?:Entry;list?:string}|null>(null);
 const lock=useRef(false);
 async function load(){
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error();
  const next=shelvesSchema.parse(await response.json());
  setData(next);setReady(true);
  setActive(id=>id==='favorites'||next.lists.some(l=>l.id===id)?id:'');
 }
 async function reload(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{await load();}catch{setError('No se pudieron cargar las colecciones.');setReady(false);}
  finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{if(signedIn)void reload();},[signedIn]);
 async function save(next:Shelves){
  if(!ready||lock.current)return false;
  lock.current=true;setBusy(true);setError('');
  try{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(next),signal:AbortSignal.timeout(12000)});
   if(!r.ok){
    if(r.status===409){await load();setEditing(null);}
    const body=await r.json() as {error?:string};
    setError(body.error||'No se guardó el cambio.');return false;
   }
   setData(shelvesSchema.parse(await r.json()));return true;
  }catch{setError('No se pudo confirmar el cambio. Vuelve a cargar las colecciones.');setReady(false);return false;}
  finally{setBusy(false);lock.current=false;}
 }
 const ids=active==='favorites'?data.favorites:data.lists.find(l=>l.id===active)?.games;
 return {data,active,setActive,ids:ids?new Set(ids):null,ready,busy,error,reload,save,editing,setEditing};
}
type Store=ReturnType<typeof useShelves>;

function Notice({s}:{s:Store}){
 return s.error?<div className="gs-error" role="alert">{s.error} <button type="button" onClick={()=>void s.reload()} disabled={s.busy}>Recargar</button></div>:null;
}
export function ShelfBar({s,games,select}:{s:Store;games:Entry[];select:(id:string)=>void}){
 const valid=new Set(games.map(g=>g.id));
 const count=(ids:string[])=>ids.filter(id=>valid.has(id)).length;
 const favorite=s.active==='favorites';
 return <>
 <div className="gs-bar" role="group" aria-label="Mis colecciones">
  <button aria-pressed={!s.active} onClick={()=>select('')}>Todos los juegos <small>{games.length}</small></button>
  <button disabled={!s.ready} aria-pressed={favorite} onClick={()=>select('favorites')}><Star size={15} fill={favorite?'currentColor':'none'}/> Favoritos <small>{count(s.data.favorites)}</small></button>
  {s.data.lists.map(l=><button key={l.id} aria-pressed={s.active===l.id} onClick={()=>select(l.id)}>{l.name} <small>{count(l.games)}</small></button>)}
  <button disabled={!s.ready||s.busy} onClick={()=>s.setEditing({})}><Plus size={16}/>Nueva colección</button>
  {s.active&&!favorite&&<button disabled={!s.ready||s.busy} onClick={()=>s.setEditing({list:s.active})}><Settings2 size={16}/>Editar colección</button>}
 </div>
 {!s.editing&&<Notice s={s}/>}
 </>;
}
export function ShelfActions({s,game,detail=false}:{s:Store;game:Entry;detail?:boolean}){
 const liked=s.data.favorites.includes(game.id);
 const n=s.data.lists.filter(l=>l.games.includes(game.id)).length;
 return <div className="gs-actions">
  <button disabled={!s.ready||s.busy} aria-pressed={liked} title={liked?'Quitar de favoritos':'Añadir a favoritos'} aria-label={'Favorito · '+game.title}
   onClick={()=>void s.save({...s.data,favorites:toggle(s.data.favorites,game.id)})}>
   <Star size={16} fill={liked?'currentColor':'none'}/>{liked?'Favorito':'Favoritos'}</button>
  <button disabled={!s.ready||s.busy} title="Organizar en colecciones" aria-label={'Colecciones · '+game.title} onClick={()=>s.setEditing({game})}>
   <FolderPlus size={16}/>Colecciones{n?' · '+n:''}</button>
  {detail&&!s.editing&&<Notice s={s}/>}
 </div>;
}
export function ShelfEditor({s,games,select}:{s:Store;games:Entry[];select:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const game=s.editing?.game;
 const list=s.data.lists.find(l=>l.id===s.editing?.list);
 const [name,setName]=useState(list?.name??''),[query,setQuery]=useState('');
 const [chosen,setChosen]=useState(list?.games??[]);
 const [memberships,setMemberships]=useState(()=>s.data.lists.filter(l=>game&&l.games.includes(game.id)).map(l=>l.id));
 const [warning,warn]=useState('');
 const visible=games.filter(g=>g.title.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'))).sort((a,b)=>a.title.localeCompare(b.title,'es',{numeric:true}));
 useEffect(()=>{const el=dialog.current!;el.showModal();return()=>el.close();},[]);
 async function submit(){
  const clean=name.trim();
  if(!game&&!clean)return warn('Escribe un nombre para tu colección.');
  if(clean&&s.data.lists.some(l=>l.id!==list?.id&&l.name.toLocaleLowerCase('es')===clean.toLocaleLowerCase('es')))return warn('Ya tienes una colección con ese nombre.');
  const lists=s.data.lists.map(l=>{
   if(game)return memberships.includes(l.id)===l.games.includes(game.id)?l:{...l,games:toggle(l.games,game.id)};
   return l.id===list?.id?{...l,name:clean,games:chosen}:l;
  });
  const create=!list&&!!clean;
  const id=create?crypto.randomUUID():'';
  if(create)lists.push({id,name:clean,games:game?[game.id]:chosen});
  if(await s.save({...s.data,lists})){
   if(create&&!game)select(id);
   s.setEditing(null);
  }
 }
 async function remove(){
  if(!list||!confirm('¿Eliminar la colección «'+list.name+'»? Los juegos se conservarán.'))return;
  if(await s.save({...s.data,lists:s.data.lists.filter(l=>l.id!==list.id)})){select('');s.setEditing(null);}
 }
 return <dialog className="gs-editor" ref={dialog} aria-labelledby="gs-title" onCancel={e=>{e.preventDefault();if(!s.busy)s.setEditing(null);}} onKeyDown={e=>e.stopPropagation()}>
 <form onSubmit={e=>{e.preventDefault();void submit();}}>
  <header><span>GAMING / COLECCIONES</span><button type="button" disabled={s.busy} aria-label="Cerrar" onClick={()=>s.setEditing(null)}><X size={20}/></button></header>
  <h2 id="gs-title">{game?.title||(list?'Editar colección':'Nueva colección')}</h2>
  <label>{game?'Crear otra colección (opcional)':'Nombre de la colección'}
   <input maxLength={48} value={name} onChange={e=>{setName(e.target.value);warn('');}} placeholder="Por ejemplo, Para jugar en compañía"/></label>
  {game?<div className="gs-options">{s.data.lists.map(l=><label key={l.id}><input type="checkbox" checked={memberships.includes(l.id)} onChange={()=>setMemberships(toggle(memberships,l.id))}/>{l.name}</label>)}</div>:<>
   <label>Juegos seleccionados · {games.filter(g=>chosen.includes(g.id)).length}<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por título"/></label>
   <div className="gs-options">{visible.length?visible.map(g=><label key={g.id}><input type="checkbox" checked={chosen.includes(g.id)} onChange={()=>setChosen(toggle(chosen,g.id))}/>{g.title}<small>{g.platform}</small></label>):<p>No hay coincidencias.</p>}</div>
  </>}
  {warning&&<p role="alert">{warning}</p>}<Notice s={s}/>
  <div className="gs-bottom">{list&&<button disabled={!s.ready||s.busy} type="button" onClick={()=>void remove()}>Eliminar colección</button>}
   <button className="primary" disabled={!s.ready||s.busy}><Check size={16}/>{s.busy?'Guardando…':'Guardar'}</button></div>
 </form></dialog>;
}
