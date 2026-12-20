'use client';
import {ArrowDown,ArrowUp,Hourglass,Plus,Trash2} from 'lucide-react';
import type {Entry} from '../lib/model';
import {move,newId,timelineView,type WorldEvent} from '../lib/forge';
import {isBeing} from '../lib/album';

type Character=Entry['characters'][number];
const initial=(c:Character)=>(c.name.trim()||'?').slice(0,1).toUpperCase();

/** The world's history, in the order the writer set: eras, battles, births, betrayals. */
export function WorldTimeline({story,open}:{story:Entry;open:(index:number)=>void}){
 const events=timelineView(story);
 if(!events.length)return <div className="story-empty forge-empty"><Hourglass size={36} aria-hidden="true"/><h2>La historia de tu mundo empieza aquí</h2><p>En Editar historia, en la sección Cronología, añade acontecimientos: la fundación de un reino, una batalla, el día en que todo cambió.</p></div>;
 return <section className="forge-timeline" aria-labelledby="forge-timeline-title">
  <div className="story-heading"><div><span className="story-kicker">LA FORJA · CRONOLOGÍA</span><h2 id="forge-timeline-title"><Hourglass size={21} aria-hidden="true"/> Cronología del mundo</h2><p>{events.length===1?'1 acontecimiento':events.length+' acontecimientos'}, en el orden de tu historia.</p></div></div>
  <ol className="forge-events">{events.map(e=><li key={e.id}>
   <span className="forge-dot" aria-hidden="true"/>
   <div className="forge-event">
    <span className="forge-when">{e.when||'Acontecimiento '+e.n}</span>
    <h3>{e.title}</h3>
    {e.text&&<p>{e.text}</p>}
    {e.cast.length>0&&<ul className="forge-cast" aria-label="Personajes">{e.cast.map(c=><li key={c.id}><button onClick={()=>{const i=story.characters.indexOf(c);if(i>=0)open(i);}} className={c.role==='antagonist'?'antagonist':''}>{c.image?<img src={c.image} alt=""/>:<span aria-hidden="true">{initial(c)}</span>}{c.name}</button></li>)}</ul>}
   </div>
  </li>)}</ol>
 </section>;
}

/** Edit mode: events with a free-form date ("Año 312", "Era de las Sombras"), text and the characters involved. */
export function TimelineEditor({characters,timeline,change}:{characters:Character[];timeline:WorldEvent[];change:(t:WorldEvent[])=>void}){
 const cast=characters.filter(c=>c.id&&isBeing(c));
 const patch=(i:number,v:Partial<WorldEvent>)=>change(timeline.map((e,n)=>n===i?{...e,...v}:e));
 return <section className="story-character-editor forge-timeline-editor">
  <div className="story-heading"><div><h2>Cronología</h2><p>{timeline.length} {timeline.length===1?'acontecimiento':'acontecimientos'}. Ordénalos con las flechas.</p></div><button type="button" disabled={timeline.length>=200} onClick={()=>change([...timeline,{id:newId(),when:'',title:'Nuevo acontecimiento',text:'',characters:[]}])}><Plus size={15}/> Añadir acontecimiento</button></div>
  {!timeline.length?<p className="forge-note">Cada acontecimiento tiene una fecha libre, un título, un texto y los personajes que participan.</p>:
  <ol className="forge-event-edit">{timeline.map((e,i)=><li key={e.id}>
   <div className="forge-event-head">
    <label className="forge-when-edit">Cuándo<input maxLength={60} value={e.when} placeholder="Año 312, Era de las Sombras…" onChange={x=>patch(i,{when:x.target.value})}/></label>
    <label>Título<input required maxLength={120} value={e.title} onChange={x=>patch(i,{title:x.target.value})}/></label>
    <span className="forge-order"><button type="button" aria-label="Subir acontecimiento" disabled={i===0} onClick={()=>change(move(timeline,i,-1))}><ArrowUp size={14}/></button><button type="button" aria-label="Bajar acontecimiento" disabled={i===timeline.length-1} onClick={()=>change(move(timeline,i,1))}><ArrowDown size={14}/></button><button type="button" className="story-danger" aria-label="Quitar acontecimiento" onClick={()=>change(timeline.filter((_,n)=>n!==i))}><Trash2 size={14}/></button></span>
   </div>
   <label>Qué ocurre<textarea rows={3} maxLength={2000} value={e.text} onChange={x=>patch(i,{text:x.target.value})}/></label>
   {cast.length>0&&<fieldset className="forge-cast-pick"><legend>Personajes</legend>{cast.map(c=>{const on=e.characters.includes(c.id!);return <label key={c.id} className={on?'on':''}><input type="checkbox" checked={on} onChange={()=>patch(i,{characters:on?e.characters.filter(x=>x!==c.id):[...e.characters,c.id!].slice(0,30)})}/>{c.name.trim()||'Sin nombre'}</label>;})}</fieldset>}
  </li>)}</ol>}
 </section>;
}
