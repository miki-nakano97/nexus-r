'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,ArrowUpRight,Check,Palette,Send,Sparkles,X} from 'lucide-react';
import {colors,defaults,widgets,type Preferences} from './lib/preferences';
import {questions,isIntent,type Intent} from './lib/intents';
import {answer,type Answer,type Sources} from './lib/assistant';
import type {Target} from './lib/feed';

export type Panel='settings'|'ai';
type Props={initial:Panel;prefs:Preferences;update:(p:Preferences)=>boolean;close:()=>void;open:(t:Target)=>void;sources:Sources;unavailable:boolean};
const names={carmesi:'Carmesí',ambar:'Ámbar',menta:'Menta',cielo:'Cielo',lila:'Lila'};
type Exchange={question:string;intent:Intent;result:Answer;model:boolean};

export default function ControlCenter({initial,prefs:p,update,close,open,sources,unavailable}:Props){
 const [tab,setTab]=useState(initial),[saved,setSaved]=useState(true);
 const [messages,setMessages]=useState<Exchange[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),request=useRef<AbortController|null>(null);
 const [pc,setPc]=useState(false);
 useEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  setPc(['127.0.0.1','localhost','[::1]'].includes(location.hostname));
  return ()=>{request.current?.abort();el.close();};
 },[]);
 function change(patch:Partial<Preferences>){setSaved(update({...p,...patch}));}
 function move(i:number,j:number){
  const order=[...p.order];
  [order[i],order[j]]=[order[j],order[i]];
  change({order});
 }
 async function ask(question:string,intent?:Intent){
  if(!question||busy||unavailable)return;
  setError('');
  const model=!intent;
  if(!intent){
   if(!pc)return;
   setBusy(true);
   const abort=new AbortController();
   request.current=abort;
   const timeout=setTimeout(()=>abort.abort(),33000);
   try{
    const response=await fetch('/__nexus/ai',{method:'POST',headers:{'Content-Type':'application/json','X-Nexus':'1'},body:JSON.stringify({question}),signal:abort.signal});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!data||typeof data!=="object"||!("intent" in data)||!isIntent(data.intent))throw Error();
    intent=data.intent;
    setInput('');
   }catch{
    setError('El modelo local no ha respondido. Puedes usar las preguntas rápidas sin IA.');
    return;
   }finally{clearTimeout(timeout);request.current=null;setBusy(false);}
  }
  const item={question,intent,result:answer(intent,sources),model};
  setMessages(old=>[item,...old].slice(0,8));
  dialog.current?.querySelector('.nx-content')?.scrollTo(0,0);
 }
 return <dialog ref={dialog} className="nx-control" aria-label="Centro de NEXUS" onCancel={close}
  onClick={e=>{if(e.target===e.currentTarget)close();}}>
 <div className="nx-frame">
  <header><div className="nx-mode">
   <button aria-pressed={tab==='settings'} onClick={()=>setTab('settings')}><Palette size={17}/>Personalizar</button>
   <button aria-pressed={tab==='ai'} onClick={()=>setTab('ai')}><Sparkles size={17}/>NEXUS AI</button>
  </div><button aria-label="Cerrar panel" onClick={close}><X size={20}/></button></header>
  <div className="nx-content" key={tab}>
  {tab==='settings'?<>
   <h2>Tu espacio<span>.</span></h2>
   <p role="status">{saved?'Los cambios se guardan en este dispositivo.':'No se pudo guardar. Los cambios solo durarán hasta recargar.'}</p>
   <h3>Color de acento</h3>
   <div className="nx-colors">{(Object.keys(colors) as (keyof typeof colors)[]).map(id=>
    <button key={id} onClick={()=>change({color:id})} aria-pressed={p.color===id}><span style={{background:colors[id]}}>{p.color===id&&<Check size={15}/>}</span>{names[id]}</button>)}</div>
   <div className="nx-options">
    <label><input type="checkbox" checked={p.minimal} onChange={()=>change({minimal:!p.minimal})}/>Modo minimalista</label>
    <label><input type="checkbox" checked={p.cover} onChange={()=>change({cover:!p.cover})}/>Mostrar la portada al entrar</label>
    <label><input type="checkbox" checked={p.large} onChange={()=>change({large:!p.large})}/>Ampliar la interfaz</label>
    <label><input type="checkbox" checked={!p.motion} onChange={()=>change({motion:!p.motion})}/>Reducir animaciones</label>
   </div>
   <h3>Orden del Archivo</h3>
   {p.order.map((id,i)=><div className="nx-row" key={id}>
    <label><input type="checkbox" checked={!p.hidden.includes(id)} onChange={()=>change({hidden:p.hidden.includes(id)?p.hidden.filter(x=>x!==id):[...p.hidden,id]})}/>{widgets[id]}</label>
    <button disabled={!i} aria-label={'Subir '+widgets[id]} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button>
    <button disabled={i===p.order.length-1} aria-label={'Bajar '+widgets[id]} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button>
   </div>)}
   <button className="nx-reset" onClick={()=>change(defaults)}>Restablecer apariencia y orden</button>
  </>:<>
   <h2>Pregunta a tu archivo<span>.</span></h2>
   <p>{pc?'Gemma interpreta tu pregunta en este PC. NEXUS calcula los resultados.':'Las preguntas rápidas funcionan aquí. Las preguntas libres requieren la aplicación del PC.'} Al cerrar se borra esta conversación.</p>
   {unavailable&&<p role="status">Esperando a que se cargue tu archivo.</p>}
   {pc&&<form onSubmit={e=>{e.preventDefault();void ask(input.trim());}}>
    <input aria-label="Pregunta" maxLength={300} value={input} onChange={e=>setInput(e.target.value)} placeholder="Escribe tu pregunta…" disabled={busy}/>
    <button aria-label="Preguntar" disabled={unavailable||busy||!input.trim()}><Send size={18}/></button>
   </form>}
   <div role="status">{busy?'Interpretando la pregunta en el PC…':error}</div>
   <details open={!messages.length}><summary>Preguntas rápidas</summary><div className="nx-quick">{(Object.keys(questions) as Intent[]).filter(id=>id!=='unknown').map(id=>
    <button key={id} disabled={busy||unavailable} onClick={()=>void ask(questions[id],id)}>{questions[id]}</button>)}</div></details>
   <div aria-live="polite">{messages.map(({question,intent,result,model},i)=><article key={messages.length-i}>
    <small>{model?'GEMMA · LOCAL':'CONSULTA DIRECTA'}</small><h3>{question}</h3>
    {model&&intent!=='unknown'&&question!==questions[intent]&&<p>Consulta interpretada · {questions[intent]}</p>}
    <strong>{result.text}</strong>
    {result.links?.map(link=><button key={link.target.id} onClick={()=>{close();open(link.target);}}>
     <span>{link.title}</span><small>{link.detail}</small><ArrowUpRight size={16}/></button>)}
   </article>)}</div>
  </>}
  </div>
 </div>
 </dialog>;
}
