'use client';
import {useState} from 'react';
import {CheckCheck} from 'lucide-react';
import type {LibraryItem} from '../model';
import {isComplete,type CompletionInput} from '../completion';
export default function CompleteButton({items,complete,disabled=false,label}:{items:LibraryItem[];complete:(items:CompletionInput)=>Promise<void>;disabled?:boolean;label?:string}){
 const [expanded,setExpanded]=useState(false),[totals,setTotals]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const missing=items.filter(x=>x.media.episodes===null),done=items.length>0&&items.every(isComplete);
 async function run(){setBusy(true);setError('');try{await complete(items.map(x=>({id:x.media.id,revision:x.revision,...(x.media.episodes===null?{total:Number(totals[x.media.id])}:{})})));setExpanded(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const valid=missing.every(x=>totals[x.media.id]?.trim()!==''&&totals[x.media.id]!==undefined&&Number.isInteger(Number(totals[x.media.id]))&&Number(totals[x.media.id])>=x.personal.watched&&Number(totals[x.media.id])<=100000);
 return <div className="a-complete-control"><button type="button" className="a-button secondary" disabled={disabled||busy||done||!items.length} onClick={()=>{if(items.length>1||missing.length)setExpanded(!expanded);else void run();}}><CheckCheck size={16}/>{busy?'Completando…':done?(items.length>1?'Todas las temporadas completadas':label?.includes('temporada')?'Temporada completada':'Completado'):label||(items.length>1?'Completar anime entero':'Completar anime')}</button>
 {expanded&&<div className="a-complete-preview"><p>Se completarán <b>{items.length} {items.length===1?'temporada':'temporadas'}</b> y se guardarán sus episodios como vistos.</p><ul>{items.map(x=><li key={x.media.id}>{x.media.title} · {x.media.episodes??'total pendiente'} episodios</li>)}</ul>
 {missing.length>0&&<p>Faltan totales en el catálogo. Indícalos para poder completar todos los capítulos.</p>}
 {missing.map(x=><label key={x.media.id}>Total de episodios de {x.media.title}<input type="number" min={x.personal.watched} max={100000} step="1" value={totals[x.media.id]??''} disabled={busy} onChange={e=>setTotals({...totals,[x.media.id]:e.target.value})}/></label>)}
 <div className="a-actions"><button type="button" className="a-button" disabled={busy||disabled||!valid} onClick={()=>void run()}>Completar y guardar</button><button type="button" disabled={busy} onClick={()=>setExpanded(false)}>Cancelar</button></div></div>}
 {error&&<p className="a-error" role="alert">{error}</p>}</div>;
}
