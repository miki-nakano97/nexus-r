'use client';
import {useEffect,useRef,useState} from 'react';
import {Search,Gamepad2,Flame,BookOpen,X,Zap,Clapperboard} from 'lucide-react';
import type {Entry} from './lib/model';
import type {Archive} from './anime/model';
import {searchAll,type Target} from './lib/feed';

const icons={game:Gamepad2,anime:Flame,story:BookOpen,movie:Clapperboard};
const worldName={game:'Gaming',anime:'Anime',story:'Historias',movie:'Películas'};
export type Action={id:string;label:string;hint:string;keywords?:string;run:()=>void};

const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('es');
export function matchActions(actions:Action[],query:string){
 const q=fold(query.trim());
 if(!q)return actions;
 return actions.filter(a=>fold(a.label+' '+a.hint+' '+(a.keywords||'')).includes(q));
}

/**
 * Command palette in the top bar. "/" or Ctrl/⌘+K focuses it. Empty: quick actions. Typing: matching
 * actions first, then games, anime and stories (with their characters).
 */
export default function GlobalSearch({entries,anime,open,actions}:{entries:Entry[];anime:Archive|null;open:(t:Target)=>void;actions:Action[]}){
 const [query,setQuery]=useState(''),[active,setActive]=useState(0),[focused,setFocused]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const typed=query.trim();
 const shownActions=typed.length===1?[]:matchActions(actions,query).slice(0,typed?4:actions.length);
 const hits=searchAll(query,entries,anime);
 const items=[...shownActions.map(a=>({kind:'action' as const,a})),...hits.map(h=>({kind:'hit' as const,h}))];
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement;
   const typing=['INPUT','TEXTAREA','SELECT'].includes(target.tagName)||target.isContentEditable;
   if(document.querySelector('.modal,.cinema,.universe,.recap'))return;
   if((e.key==='k'||e.key==='K')&&(e.ctrlKey||e.metaKey)){e.preventDefault();input.current?.focus();input.current?.select();return;}
   if(e.key==='/'&&!typing){e.preventDefault();input.current?.focus();}
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[]);
 function close(){setQuery('');setFocused(false);input.current?.blur();}
 function choose(i:number){const item=items[i];if(!item)return;close();if(item.kind==='action')item.a.run();else open(item.h.target);}
 const show=focused&&typed.length!==1;
 return <div className="global-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setFocused(false);}}>
  <label><Search size={15}/><span className="sr-only">Buscar o ejecutar una acción en NEXUS-R</span>
   <input ref={input} role="combobox" aria-expanded={show} aria-controls="global-results" aria-autocomplete="list" placeholder="Buscar o actuar…" value={query}
    onFocus={()=>{setFocused(true);setActive(0);}} onChange={e=>{setQuery(e.target.value);setActive(0);}}
    onKeyDown={e=>{if(e.key==='Escape'){close();}else if(e.key==='ArrowDown'){e.preventDefault();setActive(a=>Math.min(a+1,items.length-1));}else if(e.key==='ArrowUp'){e.preventDefault();setActive(a=>Math.max(a-1,0));}else if(e.key==='Enter'){e.preventDefault();choose(active);}}}/>
   {query?<button type="button" aria-label="Borrar búsqueda" onClick={()=>{setQuery('');input.current?.focus();}}><X size={14}/></button>:<kbd aria-hidden="true">Ctrl K</kbd>}
  </label>
  {show&&<div id="global-results" className="global-results" role="listbox" aria-label="Resultados y acciones">
   {shownActions.length>0&&<p className="global-group">{typed?'Acciones':'Acciones rápidas'}</p>}
   {items.map((item,i)=>{
    const common={role:'option',onMouseEnter:()=>setActive(i),onMouseDown:(e:React.MouseEvent)=>e.preventDefault(),onClick:()=>choose(i)};
    if(item.kind==='action')return <button type="button" key={'a:'+item.a.id} aria-selected={i===active} className={i===active?'active':''} {...common}><Zap size={15} aria-hidden="true"/><span><b>{item.a.label}</b><small>{item.a.hint}</small></span></button>;
    const Icon=icons[item.h.world];
    return <button type="button" key={item.h.key} aria-selected={i===active} className={(i===active?'active ':'')+(i===shownActions.length?'first-hit':'')} {...common}><Icon size={15} aria-hidden="true"/><span><b>{item.h.title}</b><small>{worldName[item.h.world]} · {item.h.subtitle}</small></span></button>;
   })}
   {typed.length>=2&&!items.length&&<p>Sin resultados para «{typed}».</p>}
  </div>}
 </div>;
}
