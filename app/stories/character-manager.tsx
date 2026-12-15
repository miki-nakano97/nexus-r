'use client';
import {useState} from 'react';
import type {Entry} from '../lib/model';
import {TransformationEditor} from './character-forms';
import {ALBUM,isBeing,roleOf,sectionFor,sectionOf,type AlbumRole} from '../lib/album';
const MAX=300;
type Character=Entry['characters'][number];

export default function CharacterManager({characters,change,upload}:{characters:Character[];change:(characters:Character[])=>void;upload:(file:File|undefined,index:number,form?:number)=>void}){
 const [selected,setSelected]=useState<number|null>(null),[query,setQuery]=useState(''),[role,setRole]=useState('all'),[addRole,setAddRole]=useState<AlbumRole>('character');
 const character=selected===null?undefined:characters[selected];
 const visible=characters.map((c,index)=>({c,index})).filter(({c})=>(role==='all'||roleOf(c)===role)&&c.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 function add(kind:AlbumRole){
  if(characters.length>=MAX)return;
  change([...characters,{name:sectionFor(kind)!.fresh,description:'',image:'',role:kind}]);
  setSelected(characters.length);setQuery('');setRole('all');
 }
 function patch(value:Partial<Character>){change(characters.map((c,i)=>i===selected?{...c,...value}:c));}
 return <section className="story-character-editor">
  <div className="story-heading"><div><h2>Álbum de la historia</h2><p>{characters.length===1?'1 ficha':characters.length+' fichas'} en nueve secciones · Edita una a la vez{characters.length>=MAX?' · Has llegado al máximo de '+MAX:''}</p></div><div className="story-actions album-add"><label><span className="story-sr">Sección de la ficha nueva</span><select value={addRole} onChange={e=>setAddRole(e.target.value as AlbumRole)}>{ALBUM.map(x=><option key={x.role} value={x.role}>{x.add}</option>)}</select></label><button type="button" disabled={characters.length>=MAX} onClick={()=>add(addRole)}>+ Añadir ficha</button></div></div>
  <div className="character-workspace">
   <aside className="character-directory"><label><span className="story-sr">Buscar ficha</span><input type="search" placeholder="Buscar por nombre…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label><span className="story-sr">Filtrar fichas</span><select value={role} onChange={e=>{setRole(e.target.value);const r=sectionFor(e.target.value);if(r)setAddRole(r.role);}}><option value="all">Todas las fichas</option>{ALBUM.map(x=><option key={x.role} value={x.role}>{x.label}</option>)}</select></label>
    <div className="character-directory-list" aria-label="Fichas del álbum">{visible.map(({c,index})=><button type="button" key={index} className="character-directory-item" aria-pressed={selected===index} onClick={()=>setSelected(index)}><span className="character-initial" aria-hidden="true">{(c.name.trim()||'?').slice(0,1)}</span><span><strong>{c.name.trim()||'Sin nombre'}</strong><small>{sectionOf(c).one}{c.transformations?.length?(c.transformations.length===1?' · 1 forma':` · ${c.transformations.length} formas`):''}{!c.name.trim()?' · Falta el nombre':''}</small></span></button>)}</div>
    {!visible.length&&<p>{characters.length?'Sin coincidencias.':'Añade tu primera ficha.'}</p>}
   </aside>
   {character&&selected!==null?<div className="character-edit-panel" key={selected}>
    <div className="story-heading"><h3>{character.name||'Sin nombre'}</h3><button type="button" onClick={()=>setSelected(null)}>Cerrar ficha</button></div>
    <div className="story-two"><label>Nombre<input required maxLength={100} value={character.name} onChange={e=>patch({name:e.target.value})}/></label><label>Sección<select value={roleOf(character)} onChange={e=>patch({role:e.target.value as AlbumRole})}>{ALBUM.map(x=><option key={x.role} value={x.role}>{x.label}</option>)}</select></label></div>
    <label>Descripción y notas<textarea rows={7} maxLength={3000} value={character.description} onChange={e=>patch({description:e.target.value})}/></label>
    <div className="character-image-edit">{character.image&&<a href={character.image} target="_blank" rel="noreferrer"><img src={character.image} alt={character.name}/></a>}<div><label>Imagen<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e.target.files?.[0],selected)}/></label><label>O enlace HTTPS<input value={character.image} placeholder="https://…" onChange={e=>patch({image:e.target.value})}/></label></div></div>
    {(isBeing(character)||!!character.transformations?.length)&&<TransformationEditor character={character} change={patch} upload={(file,form)=>upload(file,selected,form)}/>}
    <div className="character-edit-footer"><small>Cambia de ficha sin perder tus cambios. Pulsa Guardar historia al terminar.</small><button type="button" className="story-danger" onClick={()=>{if(confirm('¿Quitar «'+(character.name||'Sin nombre')+'» y sus transformaciones?')){change(characters.filter((_,i)=>i!==selected));setSelected(null);}}}>Eliminar ficha</button></div>
   </div>:<div className="character-editor-empty"><h3>Tu mundo, en un solo lugar</h3><p>Selecciona una ficha para editarla o añade una nueva: personajes, aliados, antagonistas, demonios, participantes del torneo, variantes, criaturas, objetos o lugares.</p></div>}
  </div>
 </section>;
}
