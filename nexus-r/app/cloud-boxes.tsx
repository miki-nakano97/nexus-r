'use client';
import {useEffect,useState} from 'react';
import {UserRound,ShieldCheck,Copy,Check,Link2,Unlink,LoaderCircle,LogOut,Trash2} from 'lucide-react';
import {DELETE_PHRASE} from './lib/cloud';

/** Conexiones → Tu cuenta y Bunker Diario (NEXUS en internet). */
type Profile={name:string;psn:string;email:string;cloud:boolean;provider?:'google'|'access'|null;owner?:boolean};
const when=(iso:string|null)=>iso?new Date(iso).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'todavía no';
async function errorOf(r:Response,fallback:string){try{return ((await r.json()) as {error?:string}).error||fallback;}catch{return fallback;}}

export function AccountBox({profile,saved,compact=false}:{profile:Profile;saved:(p:Profile)=>void;compact?:boolean}){
 const extras=profile.cloud&&!compact; // en la bienvenida solo se pide el nombre
 const [name,setName]=useState(profile.name),[psn,setPsn]=useState(profile.psn);
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState('');
 async function save(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');setNote('');
  try{
   const r=await fetch('/api/me',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,psn})});
   if(!r.ok)throw new Error(await errorOf(r,'No se pudo guardar.'));
   const p=await r.json() as Profile;saved(p);setName(p.name);setPsn(p.psn);setNote('Guardado.');
  }catch(err){setError(err instanceof Error?err.message:'No se pudo guardar.');}
  finally{setBusy(false);}
 }
 return <div className="psn-box account-box">
  <h3><UserRound size={20}/> Tu cuenta</h3>
  {extras&&profile.owner&&<span className="tag tag-on">CUENTA ORIGINAL</span>}
  {extras&&profile.email&&<p>Has entrado {profile.provider==='google'?'con Google ':''}como <b>{profile.email}</b>. Cada persona entra con su cuenta y tiene su propio NEXUS, separado de los demás: nadie más ve el tuyo.</p>}
  <form onSubmit={save} className="account-form">
   <label>TU NOMBRE<input value={name} maxLength={40} onChange={e=>setName(e.target.value)} placeholder="Cómo quieres que te llame NEXUS"/></label>
   <label>USUARIO DE PSN (OPCIONAL)<input value={psn} maxLength={16} onChange={e=>setPsn(e.target.value)} pattern="([A-Za-z][A-Za-z0-9_\-]{2,15})?" placeholder="Para enlazar tu perfil de PSNProfiles"/></label>
   <div className="account-actions"><button className="outline" disabled={busy}>{busy?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} GUARDAR</button>{note&&<span role="status">{note}</span>}
    {extras&&<a className="text-link" href="/signout-with-chatgpt"><LogOut size={13}/> Cerrar sesión</a>}</div>
  </form>
  {error&&<p className="form-error" role="alert">{error}</p>}
  {extras&&!profile.owner&&<DeleteAccount/>}
 </div>;
}

/** Borrar la cuenta entera (solo en NEXUS en internet): hay que escribir la frase para confirmar. */
export function DeleteAccount(){
 const [open,setOpen]=useState(false),[text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function remove(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{
   // Con muchos archivos el borrado va por tandas: se repite hasta que el servidor dice que ha terminado.
   for(let i=0;i<40;i++){
    const r=await fetch('/api/me',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({confirm:text.trim()})});
    if(!r.ok)throw new Error(await errorOf(r,'No se pudo borrar la cuenta.'));
    if(((await r.json()) as {done?:boolean}).done){try{localStorage.clear();}catch{/* modo privado */}window.location.assign('/signout-with-chatgpt');return;}
   }
   throw new Error('Quedan archivos por borrar. Vuelve a pulsar el botón.');
  }catch(err){setError(err instanceof Error?err.message:'No se pudo borrar la cuenta.');setBusy(false);}
 }
 if(!open)return <button type="button" className="delete account-delete" onClick={()=>setOpen(true)}><Trash2 size={14}/> Borrar mi cuenta</button>;
 return <form className="account-delete-form" onSubmit={remove}>
  <p><b>Esto borra tu NEXUS entero y no se puede deshacer:</b> tus juegos, anime, películas, historias con sus capítulos, tus archivos subidos y tu conexión con Steam. Si quieres conservar algo, descarga antes la copia completa en Tus datos.</p>
  <label>ESCRIBE «{DELETE_PHRASE}» PARA CONFIRMAR<input value={text} onChange={e=>setText(e.target.value)} autoComplete="off" spellCheck={false}/></label>
  <div className="account-actions"><button className="delete" disabled={busy||text.trim()!==DELETE_PHRASE}>{busy?<LoaderCircle className="spin" size={15}/>:<Trash2 size={15}/>} BORRAR TODO</button><button type="button" className="outline" disabled={busy} onClick={()=>{setOpen(false);setText('');setError('');}}>Cancelar</button></div>
  {error&&<p className="form-error" role="alert">{error}</p>}
 </form>;
}

/** Archivo, la primera vez: NEXUS no trae el nombre de nadie, así que cada persona pone el suyo. */
export function WelcomeCard({profile,saved}:{profile:Profile;saved:(p:Profile)=>void}){
 return <section className="welcome-card" aria-labelledby="welcome-title">
  <div className="eyebrow"><span/> PRIMERA VEZ</div>
  <h2 id="welcome-title">Bienvenido a tu NEXUS<span className="red">.</span></h2>
  <p>{profile.cloud?'Esta es tu cuenta, recién creada y vacía. Todo lo que guardes aquí es solo tuyo y lo ves desde cualquier dispositivo en el que entres: juegos, anime, películas, historias y tu disciplina.':'Todo lo que guardes aquí vive solo en este PC: juegos, anime, películas, historias y tu disciplina.'} ¿Cómo quieres que te llame?</p>
  <AccountBox compact profile={{...profile,name:profile.cloud?profile.name:''}} saved={saved}/>
 </section>;
}

type LinkState={cloud:boolean;link:{created:string;lastSync:string|null}|null;updated:string|null;live:boolean};

export function BunkerLinkBox(){
 const [state,setState]=useState<LinkState|null>(null),[key,setKey]=useState(''),[copied,setCopied]=useState(false);
 const [busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[error,setError]=useState('');
 function load(){void fetch('/api/bunker',{cache:'no-store'}).then(async r=>{if(r.ok)setState(await r.json() as LinkState);}).catch(()=>{});}
 useEffect(load,[]);
 async function act(action:'link'|'unlink'){
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/bunker',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action})});
   if(!r.ok)throw new Error(await errorOf(r,'No se pudo completar.'));
   if(action==='link')setKey(((await r.json()) as {key:string}).key);else{setKey('');setConfirm(false);}
   load();
  }catch(err){setError(err instanceof Error?err.message:'No se pudo completar.');}
  finally{setBusy(false);}
 }
 async function copy(){try{await navigator.clipboard.writeText(key);setCopied(true);window.setTimeout(()=>setCopied(false),2000);}catch{/* se puede seleccionar a mano */}}
 if(!state?.cloud)return null;
 return <div className="psn-box bunker-link-box">
  <h3><ShieldCheck size={20}/> Bunker Diario</h3>
  <span className={'tag'+(state.link?' tag-on':'')}>{state.link?(state.live?'VINCULADO · ENVIANDO':'VINCULADO'):'SIN VINCULAR'}</span>
  {state.link?<p>Tu búnker envía su resumen a NEXUS cada pocos minutos mientras el PC está encendido. Último envío: <b>{when(state.link.lastSync)}</b>. Con el PC apagado ves el último.</p>
   :<p>Vincula el Bunker Diario de tu PC (versión 2.3 o posterior) para ver tu disciplina aquí y en el móvil, también con el PC apagado.</p>}
  {key?<div className="link-key" aria-live="polite">
   <b>Tu clave de vínculo (solo se enseña ahora):</b>
   <code>{key}</code>
   <button className="outline" onClick={()=>void copy()}>{copied?<Check size={14}/>:<Copy size={14}/>} {copied?'COPIADA':'COPIAR'}</button>
   <p>En el PC, abre Bunker Diario → <b>Ajustes</b> → <b>NEXUS en internet</b>, pega la clave y pulsa Vincular. Quien tenga esta clave puede enviar datos a tu Disciplina: no la compartas.</p>
  </div>:<button className="primary full" disabled={busy} onClick={()=>void act('link')}>{busy?<LoaderCircle className="spin" size={18}/>:<Link2 size={18}/>} {state.link?'CREAR UNA CLAVE NUEVA':'VINCULAR BUNKER DIARIO'}</button>}
  {state.link&&(confirm?<span className="mobile-confirm"><button className="delete" disabled={busy} onClick={()=>void act('unlink')}><Unlink size={14}/> Desvincular y borrar la copia</button><button className="outline" onClick={()=>setConfirm(false)}>No</button></span>
   :<button className="delete" onClick={()=>setConfirm(true)}><Unlink size={14}/> Desvincular</button>)}
  {error&&<p className="form-error" role="alert">{error}</p>}
 </div>;
}
