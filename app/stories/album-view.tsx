'use client';
import {useMemo,useState,type CSSProperties} from 'react';
import {Star,Users,Swords,Skull,Trophy,Sparkles,PawPrint,Gem,MapPin,BookMarked,Film,type LucideIcon} from 'lucide-react';
import type {Entry} from '../lib/model';
import {album,isBeing,sectionFor,sectionOf,type AlbumRole} from '../lib/album';
import {relationsOf,relationStyle} from '../lib/forge';
import {momentsOf} from '../lib/moments';
import {CharacterProfile} from './character-forms';
import CharacterCard from './character-card';

/** Icono de cada sección: también es el marcador de las fichas sin imagen. */
export const albumIcons:Record<AlbumRole,LucideIcon>={character:Star,ally:Users,antagonist:Swords,demon:Skull,tournament:Trophy,variant:Sparkles,creature:PawPrint,object:Gem,place:MapPin};
export type AlbumFocus={index:number;form:number};

function Picture({src,title,role}:{src:string;title:string;role:AlbumRole}){
 const [failed,setFailed]=useState('');const Icon=albumIcons[role];
 return src&&failed!==src?<img src={src} alt={title} loading="lazy" onError={()=>setFailed(src)}/>:<div className="album-placeholder" aria-hidden="true"><Icon size={38}/></div>;
}

/** El álbum de una historia: nueve secciones, búsqueda y la ficha de cada carta. */
export default function AlbumView({story,focus=null,start=null,openMoment}:{story:Entry;focus?:AlbumFocus|null;start?:AlbumRole|null;openMoment?:(id:string)=>void}){
 const [query,setQuery]=useState(''),[only,setOnly]=useState<AlbumRole|null>(start),[open,setOpen]=useState<AlbumFocus|null>(focus),[card,setCard]=useState(false);
 const sections=useMemo(()=>album(story.characters,query),[story.characters,query]);
 const total=sections.reduce((n,s)=>n+s.cards.length,0);
 const opened=open?story.characters[open.index]:undefined;
 if(open&&opened){
  const ties=opened.id&&isBeing(opened)?relationsOf(opened.id,story.characters,story.relations||[]):[];
  const scenes=opened.id&&isBeing(opened)?momentsOf(story,opened.id):[];
  const back=only?sectionFor(only)!.label:'Álbum';
  return <div className="album-profile" style={{'--album-accent':sectionOf(opened).accent} as CSSProperties}>
   <CharacterProfile key={open.index+':'+open.form} character={opened} initialForm={open.form} backLabel={back} back={()=>{setOpen(null);setCard(false);}} extra={<button className="story-primary" onClick={()=>setCard(true)}><Sparkles size={16}/> {isBeing(opened)?'Carta de personaje':'Carta de la ficha'}</button>}/>
   {ties.length>0&&<section className="forge-ties"><h3>Relaciones</h3><ul>{ties.map((t,i)=><li key={i}><i style={{background:relationStyle[t.kind].color}}/>{relationStyle[t.kind].label} de <b>{t.name}</b>{t.note&&<small> · {t.note}</small>}</li>)}</ul></section>}
   {scenes.length>0&&<section className="forge-ties moment-ties"><h3>Momentos</h3><div className="moment-strip">{scenes.map(m=><button key={m.id} type="button" onClick={()=>openMoment?.(m.id)} aria-label={'Ver el momento «'+m.title+'»'}>{m.poster?<img src={m.poster} alt="" loading="lazy"/>:<span><Film size={22} aria-hidden="true"/></span>}<b>{m.title}</b></button>)}</div></section>}
   {card&&<CharacterCard character={opened} story={story} close={()=>setCard(false)}/>}
  </div>;
 }
 const shown=sections.filter(s=>only?s.section.role===only:s.cards.length>0);
 const empty=query||only?[]:sections.filter(s=>!s.cards.length);
 return <section className="album" aria-labelledby="album-title">
  <div className="story-heading"><h2 id="album-title"><BookMarked size={20}/> Álbum</h2><label><span className="story-sr">Buscar en el álbum</span><input type="search" value={query} placeholder="Buscar personaje, objeto, lugar…" onChange={e=>setQuery(e.target.value)}/></label></div>
  <nav className="album-chips" aria-label="Secciones del álbum">
   <button type="button" aria-pressed={only===null} onClick={()=>setOnly(null)}>Todo <b>{total}</b></button>
   {sections.map(({section,cards})=>{const Icon=albumIcons[section.role];return <button type="button" key={section.role} aria-pressed={only===section.role} style={{'--album-accent':section.accent} as CSSProperties} onClick={()=>setOnly(only===section.role?null:section.role)}><Icon size={15} aria-hidden="true"/> {section.label} <b>{cards.length}</b></button>;})}
  </nav>
  {!story.characters.length?<p className="story-empty">El álbum está vacío. Añade personajes, objetos y lugares desde Editar historia.</p>:query&&!total?<p className="album-none" role="status">Nada en el álbum coincide con «{query}».</p>:shown.map(({section,cards})=>{const Icon=albumIcons[section.role];return <section key={section.role} className="album-section" style={{'--album-accent':section.accent} as CSSProperties} aria-labelledby={'album-'+section.role}>
   <h3 id={'album-'+section.role}><Icon size={18} aria-hidden="true"/> {section.label} <small>{cards.length===1?'1 ficha':cards.length+' fichas'}</small></h3>
   {!cards.length?<p className="album-none">{query?'Nada coincide en esta sección.':'Todavía no hay fichas aquí. Añádelas desde Editar historia.'}</p>:<div className="story-character-grid">{cards.map(c=>{const owner=story.characters[c.index];const role=c.form>=0?'variant':sectionOf(owner).role;return <article key={c.key}><button className="story-character-card album-card" onClick={()=>{setOpen({index:c.index,form:c.form});window.scrollTo({top:0});}}><div><Picture src={c.image} title={c.name} role={role}/></div><h3>{c.name}</h3><small>{c.detail}</small><span>Abrir ficha →</span></button></article>;})}</div>}
  </section>;})}
  {empty.length>0&&story.characters.length>0&&<p className="album-none">Sin fichas todavía: {empty.map(s=>s.section.label).join(' · ')}. Puedes añadirlas desde Editar historia.</p>}
 </section>;
}
