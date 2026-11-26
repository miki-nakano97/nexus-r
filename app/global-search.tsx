'use client';
import {useEffect,useRef,useState} from 'react';
import {Search,Gamepad2,Flame,BookOpen,X} from 'lucide-react';
import type {Entry} from './lib/model';
import type {Archive} from './anime/model';
import {searchAll,type Target} from './lib/feed';

const icons={game:Gamepad2,anime:Flame,story:BookOpen};
const worldName={game:'Gaming',anime:'Anime',story:'Historias'};

/** Search box in the top bar: games, anime and stories (with their characters) at once. "/" focuses it. */
export default function GlobalSearch({entries,anime,open}:{entries:Entry[];anime:Archive|null;open:(t:Target)=>void}){
 const [query,setQuery]=useState(''),[active,setActive]=useState(0),[focused,setFocused]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const hits=searchAll(query,entries,anime);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement;
   if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(target.tagName)&&!target.isContentEditable&&!document.querySelector('.modal')){e.preventDefault();input.current?.focus();}
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[]);
 function choose(t:Target){setQuery('');setFocused(false);input.current?.blur();open(t);}
 const show=focused&&query.trim().length>=2;
 return <div className="global-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setFocused(false);}}>
  <label><Search size={15}/><span className="sr-only">Buscar en todo NEXUS-R</span>
   <input ref={input} role="combobox" aria-expanded={show} aria-controls="global-results" aria-autocomplete="list" placeholder="Buscar en todo NEXUS-R  /" value={query}
    onFocus={()=>setFocused(true)} onChange={e=>{setQuery(e.target.value);setActive(0);}}
    onKeyDown={e=>{if(e.key==='Escape'){setQuery('');input.current?.blur();}else if(e.key==='ArrowDown'){e.preventDefault();setActive(a=>Math.min(a+1,hits.length-1));}else if(e.key==='ArrowUp'){e.preventDefault();setActive(a=>Math.max(a-1,0));}else if(e.key==='Enter'&&hits[active]){e.preventDefault();choose(hits[active].target);}}}/>
   {query&&<button type="button" aria-label="Borrar búsqueda" onClick={()=>{setQuery('');input.current?.focus();}}><X size={14}/></button>}
  </label>
  {show&&<div id="global-results" className="global-results" role="listbox" aria-label="Resultados">
   {hits.length?hits.map((h,i)=>{const Icon=icons[h.world];return <button type="button" role="option" aria-selected={i===active} key={h.key} className={i===active?'active':''} onMouseEnter={()=>setActive(i)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(h.target)}>
    <Icon size={15} aria-hidden="true"/><span><b>{h.title}</b><small>{worldName[h.world]} · {h.subtitle}</small></span></button>;}):<p>Sin resultados para «{query.trim()}».</p>}
  </div>}
 </div>;
}
