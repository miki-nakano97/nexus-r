import {useState} from 'react';
import {Bookmark,Trash2,Undo2} from 'lucide-react';
import {POSITIONS,MAPS,type GameMap} from './catalog';
import {TEAM_SIZES,teamLabel,wishKey,type TeamSize,type Wishes} from '../lib/lol';

type Lobby={players:string;wishes:Wishes;teams:1|2;size:TeamSize;map:GameMap};
type Group=Lobby&{name:string};
const key='nexus-lol-groups';

export function snapshot(name:string,names:string[],lobby:Lobby):Group{
 const {teams,size,map,wishes}=lobby;
 const keys=names.map(wishKey).filter(k=>POSITIONS.includes(wishes[k]));
 return {name:name.trim(),players:names.join('\n'),teams,size,map,
  wishes:Object.fromEntries(keys.map(k=>[k,wishes[k]]))};
}

function readGroups():Group[]{
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'[]');
  return saved.filter((g:Group)=>g&&typeof g.name==='string'&&typeof g.players==='string'&&
   g.wishes&&typeof g.wishes==='object'&&[1,2].includes(g.teams)&&TEAM_SIZES.includes(g.size)&&MAPS.includes(g.map));
 }catch{return [];}
}

export function Groups({names,lobby,load}:{names:string[];lobby:Lobby;load:(group:Lobby)=>void}){
 const [groups,setGroups]=useState(readGroups);
 const [name,setName]=useState(''),[notice,setNotice]=useState('');
 const [before,setBefore]=useState<Lobby|null>(null);
 const [remove,setRemove]=useState<Group|null>(null);
 const match=groups.find(g=>wishKey(g.name)===wishKey(name));
 function write(next:Group[],message:string){
  try{localStorage.setItem(key,JSON.stringify(next));}
  catch{setNotice('No se pudo guardar en este dispositivo.');return;}
  setGroups(next);setNotice(message);setRemove(null);setName('');
 }
 function apply({players,wishes,teams,size,map}:Lobby){
  load({players,wishes,teams,size,map});setRemove(null);
 }
 return <details className="squads">
  <summary><Bookmark size={15}/> Mis grupos <span>{groups.length}</span></summary>
  <p>Guarda jugadores, posiciones, mapa y formato en este dispositivo.</p>
  <form onSubmit={e=>{
   e.preventDefault();
   if(!name.trim()||!names.length)return;
   write([snapshot(name,names,lobby),...groups.filter(g=>g!==match)],name.trim()+(match?' actualizado.':' guardado.'));
  }}>
   <input aria-label="Nombre del grupo" placeholder="Nombre del grupo" maxLength={36} value={name} onChange={e=>setName(e.target.value)}/>
   <button disabled={!name.trim()||!names.length}>{match?'Actualizar':'Guardar'}</button>
  </form>
  <div role="status">{notice} {before&&<button type="button" onClick={()=>{apply(before);setName('');setBefore(null);setNotice('Sala restaurada.');}}><Undo2 size={13}/> Recuperar sala anterior</button>}</div>
  {groups.map(g=><div key={g.name} className="squad-line">
   {remove===g?<><span>¿Eliminar {g.name}?</span>
    <button type="button" onClick={()=>setRemove(null)}>Cancelar</button>
    <button type="button" onClick={()=>write(groups.filter(x=>x!==g),'Grupo eliminado.')}>Eliminar</button></>:<>
    <button type="button" className="squad-load" title={g.players.split('\n').join(', ')} onClick={()=>{
     setBefore(lobby);apply(g);setName(g.name);setNotice(g.name+' en la sala.');
    }}><b>{g.name}</b><small>{g.players.includes('\n')?g.players.split('\n').length+' jugadores':'1 jugador'} · {teamLabel(g.teams,g.size,g.map)}</small><span>Cargar</span></button>
    <button type="button" aria-label={'Eliminar '+g.name} onClick={()=>setRemove(g)}><Trash2 size={15}/></button>
   </>}
  </div>)}
 </details>;
}
