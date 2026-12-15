'use client';
import {useMemo,useState} from 'react';
import {Network,Plus,Trash2} from 'lucide-react';
import type {Entry} from '../lib/model';
import {relationGraph,relationKinds,relationStyle,relationsOf,type Relation,type RelationKind} from '../lib/forge';
import {isBeing} from '../lib/album';

type Character=Entry['characters'][number];
const W=800,H=560;

/** The cast as a web: one colour and line style per kind of relation, a legend that filters, and a list view. */
export function RelationsMap({story,open}:{story:Entry;open:(index:number)=>void}){
 const relations=story.relations||[];
 const [hidden,setHidden]=useState<Set<RelationKind>>(new Set()),[focus,setFocus]=useState<string|null>(null);
 const shown=useMemo(()=>relations.filter(r=>!hidden.has(r.kind)),[relations,hidden]);
 const graph=useMemo(()=>relationGraph(story.characters,shown,W,H),[story.characters,shown]);
 const all=useMemo(()=>relationGraph(story.characters,relations,W,H),[story.characters,relations]);
 const indexOf=(id:string)=>story.characters.findIndex(c=>c.id===id);
 if(!relations.length)return <div className="story-empty forge-empty"><Network size={36} aria-hidden="true"/><h2>Todavía no hay relaciones</h2><p>En Editar historia, en la sección Relaciones, une a dos personajes: aliados, mentores, rivales, familia, amor o enemigos.</p></div>;
 const near=(id:string)=>!focus||focus===id||shown.some(r=>(r.a===focus&&r.b===id)||(r.b===focus&&r.a===id));
 const selected=focus?story.characters.find(c=>c.id===focus):null;
 return <section className="forge-relations" aria-labelledby="forge-relations-title">
  <div className="story-heading"><div><span className="story-kicker">LA FORJA · RELACIONES</span><h2 id="forge-relations-title"><Network size={21} aria-hidden="true"/> Mapa de personajes</h2><p>{relations.length===1?'1 relación':relations.length+' relaciones'} entre {all.nodes.length} personajes. Pasa por un personaje para ver solo sus lazos.</p></div></div>
  <ul className="forge-legend" aria-label="Tipos de relación (pulsa para mostrar u ocultar)">{all.counts.filter(k=>k.count).map(k=>{const s=relationStyle[k.kind];const off=hidden.has(k.kind);return <li key={k.kind}><button aria-pressed={!off} onClick={()=>setHidden(h=>{const n=new Set(h);if(off)n.delete(k.kind);else n.add(k.kind);return n;})}><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash} strokeLinecap="round"/></svg>{k.count===1?s.label:s.plural}<b>{k.count}</b></button></li>;})}</ul>
  <div className="forge-graph">
   <svg viewBox={'0 0 '+graph.width+' '+graph.height} role="img" aria-label={'Mapa de relaciones de '+story.title+'. La lista completa está debajo.'} onPointerLeave={()=>setFocus(null)}>
    <defs>{graph.nodes.map(n=><clipPath key={n.id} id={'clip-'+n.id}><circle cx={n.x} cy={n.y} r={n.degree>2?34:28}/></clipPath>)}</defs>
    {graph.edges.map((e,i)=>{const s=relationStyle[e.kind];const on=!focus||e.a===focus||e.b===focus;return <g key={i} className={'forge-edge'+(on?'':' dim')}>
     <path d={e.path} stroke="#0d0b10" strokeWidth={7} fill="none"/>
     <path d={e.path} stroke={s.color} strokeWidth={3} strokeDasharray={s.dash} strokeLinecap="round" fill="none"/>
     {e.label&&(graph.edges.length<=24||(focus&&on))&&<text x={e.mid.x} y={e.mid.y-6} textAnchor="middle" className="forge-edge-label">{e.label}</text>}
    </g>;})}
    {graph.nodes.map(n=>{const r=n.degree>2?34:28;return <g key={n.id} className={'forge-node'+(near(n.id)?'':' dim')+(n.antagonist?' antagonist':'')} onPointerEnter={()=>setFocus(n.id)} onClick={()=>{const i=indexOf(n.id);if(i>=0)open(i);}} role="button" tabIndex={0} aria-label={n.name+(n.antagonist?', antagonista':'')+': abrir ficha'} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const i=indexOf(n.id);if(i>=0)open(i);}}} onFocus={()=>setFocus(n.id)}>
     <circle cx={n.x} cy={n.y} r={r+4} className="forge-node-ring"/>
     <circle cx={n.x} cy={n.y} r={r} className="forge-node-bg"/>
     {n.image?<image href={n.image} x={n.x-r} y={n.y-r} width={r*2} height={r*2} preserveAspectRatio="xMidYMid slice" clipPath={'url(#clip-'+n.id+')'}/>:<text x={n.x} y={n.y+8} textAnchor="middle" className="forge-node-initial">{(n.name.trim()||'?').slice(0,1).toUpperCase()}</text>}
     <text x={n.x} y={n.y+r+20} textAnchor="middle" className="forge-node-name">{n.name.length>22?n.name.slice(0,21)+'…':n.name}</text>
    </g>;})}
   </svg>
   {selected&&<div className="forge-graph-card" role="status"><b>{selected.name}</b>{relationsOf(selected.id!,story.characters,relations).map((r,i)=><span key={i}><i style={{background:relationStyle[r.kind].color}}/>{relationStyle[r.kind].label} de {r.name}{r.note?' · '+r.note:''}</span>)}</div>}
  </div>
  {graph.loners.length>0&&<p className="forge-note">Sin relaciones todavía: {graph.loners.map(c=>c.name).join(', ')}.</p>}
  <details className="activity-table"><summary>Ver como lista</summary><table><thead><tr><th scope="col">Personaje</th><th scope="col">Relación</th><th scope="col">Con</th><th scope="col">Nota</th></tr></thead><tbody>{relations.map((r,i)=><tr key={i}><td>{story.characters.find(c=>c.id===r.a)?.name||'—'}</td><td>{relationStyle[r.kind].label}</td><td>{story.characters.find(c=>c.id===r.b)?.name||'—'}</td><td>{r.note||'—'}</td></tr>)}</tbody></table></details>
 </section>;
}

/** Edit mode: add, change or remove relations between the story's characters. */
export function RelationsEditor({characters,relations,change}:{characters:Character[];relations:Relation[];change:(r:Relation[])=>void}){
 const cast=characters.filter(c=>c.id&&isBeing(c));
 const patch=(i:number,v:Partial<Relation>)=>change(relations.map((r,n)=>n===i?{...r,...v}:r));
 const add=()=>{if(cast.length<2)return;change([...relations,{a:cast[0].id!,b:cast[1].id!,kind:'aliado',note:''}]);};
 const name=(c:Character)=>c.name.trim()||'Sin nombre';
 return <section className="story-character-editor forge-relations-editor">
  <div className="story-heading"><div><h2>Relaciones</h2><p>{relations.length} {relations.length===1?'lazo':'lazos'} entre tus personajes. Aparecen en el mapa de la pestaña Relaciones.</p></div><button type="button" disabled={cast.length<2||relations.length>=300} onClick={add}><Plus size={15}/> Añadir relación</button></div>
  {cast.length<2?<p className="forge-note">Añade al menos dos personajes para poder relacionarlos.</p>:!relations.length?<p className="forge-note">Une a dos personajes: «Élan · Rival · Noct».</p>:
  <ol className="forge-rel-list">{relations.map((r,i)=><li key={i}>
   <label><span className="story-sr">Personaje</span><select value={r.a} onChange={e=>patch(i,{a:e.target.value})}>{cast.map(c=><option key={c.id} value={c.id}>{name(c)}</option>)}</select></label>
   <label><span className="story-sr">Tipo de relación</span><select value={r.kind} onChange={e=>patch(i,{kind:e.target.value as RelationKind})} style={{borderColor:relationStyle[r.kind].color}}>{relationKinds.map(k=><option key={k} value={k}>{relationStyle[k].label}</option>)}</select></label>
   <label><span className="story-sr">Con</span><select value={r.b} onChange={e=>patch(i,{b:e.target.value})}>{cast.map(c=><option key={c.id} value={c.id} disabled={c.id===r.a}>{name(c)}</option>)}</select></label>
   <label className="forge-rel-note"><span className="story-sr">Nota</span><input maxLength={300} value={r.note} placeholder="Nota (opcional)" onChange={e=>patch(i,{note:e.target.value})}/></label>
   <button type="button" className="story-danger" aria-label="Quitar relación" onClick={()=>change(relations.filter((_,n)=>n!==i))}><Trash2 size={14}/></button>
   {r.a===r.b&&<small className="forge-warn">Elige dos personajes distintos: esta relación no se guardará.</small>}
  </li>)}</ol>}
 </section>;
}
