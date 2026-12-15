'use client';
import {useState,type ReactNode} from 'react';
import type {Entry} from '../lib/model';
import {isBeing,sectionOf} from '../lib/album';
type Character=Entry['characters'][number];
type Form=NonNullable<Character['transformations']>[number];
function Image({src,name}:{src:string;name:string}){const [bad,setBad]=useState('');return src&&bad!==src?<img src={src} alt={name} onError={()=>setBad(src)}/>:<div className="story-placeholder">{name||'Sin imagen'}</div>;}
export function TransformationEditor({character,change,upload}:{character:Character;change:(c:Character)=>void;upload:(file:File|undefined,index:number)=>void}){
 const forms=character.transformations||[];
 const patch=(index:number,value:Partial<Form>)=>change({...character,transformations:forms.map((t,i)=>i===index?{...t,...value}:t)});
 return <section className="story-transform-editor"><div className="story-heading"><h3>Transformaciones y formas</h3><button type="button" disabled={forms.length>=30} onClick={()=>change({...character,transformations:[...forms,{name:'Nueva transformación',description:'',image:'',abilities:'',trigger:''}]})}>+ Añadir forma</button></div>
 <p>La imagen y descripción anteriores son su forma base. Cada variante pertenece a esta misma ficha.</p>
 {forms.map((t,i)=><details key={i} onInvalidCapture={e=>{e.currentTarget.open=true;}}><summary>{t.name||'Nueva transformación'}</summary><div className="story-transformation-edit"><div className="story-character-thumb"><Image src={t.image} name={t.name}/></div><div><label>Nombre de la forma<input required maxLength={100} value={t.name} onChange={e=>patch(i,{name:e.target.value})}/></label><label>Aspecto y descripción<textarea rows={3} maxLength={3000} value={t.description} onChange={e=>patch(i,{description:e.target.value})}/></label><div className="story-two"><label>Imagen de esta forma<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e.target.files?.[0],i)}/></label><label>O enlace HTTPS<input value={t.image} onChange={e=>patch(i,{image:e.target.value})}/></label></div><label>Habilidades y cambios<textarea rows={3} maxLength={3000} value={t.abilities} onChange={e=>patch(i,{abilities:e.target.value})}/></label><label>Cómo se activa / condiciones<textarea rows={2} maxLength={1500} value={t.trigger} onChange={e=>patch(i,{trigger:e.target.value})}/></label><button className="story-danger" type="button" onClick={()=>{if(confirm('¿Quitar esta transformación? La ficha del personaje se conserva.'))change({...character,transformations:forms.filter((_,n)=>n!==i)});}}>Quitar transformación</button></div></div></details>)}
 </section>;
}
export function CharacterProfile({character,back,backLabel="Álbum",extra,initialForm=-1}:{character:Character;back:()=>void;backLabel?:string;extra?:ReactNode;initialForm?:number}){
 const [selected,setSelected]=useState(initialForm);const forms=character.transformations||[],form=forms[selected];
 const section=sectionOf(character),name=form?.name||(forms.length?'Forma base':section.one),image=form?form.image||character.image:character.image;
 return <section className="story-character-profile"><div className="story-actions"><button onClick={back}>← {backLabel}</button><span>{section.one}{forms.length?' · '+(forms.length===1?'1 transformación':forms.length+' transformaciones'):''}</span>{extra}</div><h2>{character.name}</h2>
 {forms.length>0&&<nav className="story-form-tabs" aria-label="Formas del personaje"><button aria-pressed={selected===-1} onClick={()=>setSelected(-1)}>Forma base</button>{forms.map((t,i)=><button key={i} aria-pressed={selected===i} onClick={()=>setSelected(i)}>{t.name}</button>)}</nav>}
 <div className="story-character-sheet"><div><div className="story-form-image"><Image src={image} name={character.name+' · '+name}/></div>{image&&<a href={image} target="_blank" rel="noreferrer">Ver imagen completa ↗</a>}</div><div><span className="story-kicker">{name}</span><h3>{form?'Esta transformación':isBeing(character)?'Sobre el personaje':'Descripción'}</h3><p>{(form?form.description:character.description)||'Todavía no hay una descripción.'}</p>{form?.abilities&&<><h3>Habilidades y cambios</h3><p>{form.abilities}</p></>}{form?.trigger&&<><h3>Activación y condiciones</h3><p>{form.trigger}</p></>}</div></div>
 </section>;
}
