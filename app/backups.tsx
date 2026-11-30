'use client';
import {useEffect,useState} from 'react';
import {ShieldCheck,LoaderCircle,FolderOpen,TriangleAlert,Check,ArrowRight} from 'lucide-react';

/**
 * Copias de seguridad automáticas (build/backup-plugin.ts y scripts/copias.mjs). Solo existen en el
 * servidor local: en un móvil emparejado responden 403 y en internet 404, y entonces no se enseña nada.
 */
type Backup={name:string;created:string;bytes:number;files:number;reason:string;bunker:boolean};
export type BackupState={carpeta:string;porDefecto:boolean;conservar:number;enCurso:boolean;copias:Backup[];ultimoError:string|null;ultimoIntento:string|null};
const headers={'x-nexus':'1'};
export async function readBackups():Promise<BackupState|null>{
 try{const r=await fetch('/__nexus/copias/estado',{headers,cache:'no-store'});return r.ok?await r.json() as BackupState:null;}catch{return null;}
}
const mb=(b:number)=>b>=1048576?(b/1048576).toLocaleString('es-ES',{maximumFractionDigits:1})+' MB':Math.max(1,Math.round(b/1024))+' KB';
const when=(iso:string)=>new Date(iso).toLocaleString('es-ES',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export function daysSince(iso:string|undefined,now=Date.now()){return iso?Math.floor((now-Date.parse(iso))/86400000):Infinity;}

/** Archivo: aviso solo si algo va mal (falló la última o hace más de 3 días de la última buena). */
export function backupProblem(s:BackupState|null,now=Date.now()){
 if(!s)return null;
 const last=s.copias[0]?.created;
 if(s.ultimoError&&(!last||(s.ultimoIntento&&s.ultimoIntento>last)))return 'La última copia de seguridad falló: '+s.ultimoError;
 const d=daysSince(last,now);
 if(d>3)return last?'Tu última copia de seguridad es de hace '+d+' días.':'Todavía no hay ninguna copia de seguridad de tus datos.';
 return null;
}

export function BackupWarning({open}:{open:()=>void}){
 const [state,setState]=useState<BackupState|null>(null);
 useEffect(()=>{void readBackups().then(setState);},[]);
 const problem=backupProblem(state);
 if(!problem)return null;
 return <div className="notice error backup-warning" role="status"><span><TriangleAlert size={16}/> {problem}</span><button className="outline" onClick={open}>Revisar copias <ArrowRight size={14}/></button></div>;
}

export default function BackupsBox(){
 const [state,setState]=useState<BackupState|null|'none'>(null);
 const [busy,setBusy]=useState(''),[folder,setFolder]=useState(''),[editing,setEditing]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('');
 useEffect(()=>{void readBackups().then(s=>setState(s??'none'));},[]);
 async function post(path:string,body?:unknown){
  const r=await fetch('/__nexus/copias/'+path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json() as BackupState&{error?:string};
  if(!r.ok)throw new Error(data.error||'No se pudo completar.');
  return data;
 }
 async function act(kind:'ahora'|'carpeta'|'abrir'){
  setBusy(kind);setError('');setNote('');
  try{
   if(kind==='ahora'){setState(await post('ahora'));setNote('Copia hecha y comprobada.');}
   else if(kind==='carpeta'){setState(await post('carpeta',{carpeta:folder}));setEditing(false);setNote('Las próximas copias irán a esa carpeta.');}
   else await post('abrir');
  }catch(e){setError((e as Error).message);}
  finally{setBusy('');}
 }
 if(state===null||state==='none')return null;
 const last=state.copias[0];
 return <section className="backups-box">
  <h3><ShieldCheck size={18}/> Copias de seguridad automáticas</h3>
  <p>NEXUS copia tus datos solo: al arrancar y cada día que esté abierto. Se guardan tu base de datos, tus portadas, tus PDF y tus imágenes, la clave de tu Steam y, si lo usas, Bunker Diario. Se conservan las {state.conservar} más recientes.</p>
  <p className={'backup-last'+(backupProblem(state)?' bad':'')}>{last?<><Check size={15}/> Última copia: <b>{when(last.created)}</b> · {mb(last.bytes)}</>:<><TriangleAlert size={15}/> Todavía no hay copias</>}</p>
  {state.ultimoError&&<p className="form-error">Último intento fallido: {state.ultimoError}</p>}
  <div className="backup-folder"><span>CARPETA</span><code>{state.carpeta}</code></div>
  {state.porDefecto&&<p className="hint">Están en tus Documentos. Para estar a salvo si se estropea el disco, elige un disco externo o una carpeta que se sincronice con tu nube.</p>}
  {editing?<form className="backup-edit" onSubmit={e=>{e.preventDefault();void act('carpeta');}}>
   <label>NUEVA CARPETA (VACÍA = LA DE SIEMPRE)<input value={folder} onChange={e=>setFolder(e.target.value)} placeholder="D:\Copias\NEXUS" spellCheck={false}/></label>
   <div className="backup-actions"><button className="outline" disabled={!!busy}>{busy==='carpeta'?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} Guardar</button><button type="button" className="outline" onClick={()=>setEditing(false)}>Cancelar</button></div>
  </form>:<div className="backup-actions">
   <button className="primary" disabled={!!busy||state.enCurso} onClick={()=>void act('ahora')}>{busy==='ahora'||state.enCurso?<LoaderCircle className="spin" size={16}/>:<ShieldCheck size={16}/>} {busy==='ahora'?'COPIANDO…':'HACER UNA COPIA AHORA'}</button>
   <button className="outline" disabled={!!busy} onClick={()=>void act('abrir')}><FolderOpen size={15}/> Abrir carpeta</button>
   <button className="outline" onClick={()=>{setFolder(state.porDefecto?'':state.carpeta);setEditing(true);}}>Cambiar carpeta</button>
  </div>}
  {note&&<p className="notice" role="status">{note}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
  {state.copias.length>0&&<details className="backup-list"><summary>Ver las {state.copias.length} copias</summary><ul>{state.copias.map(b=><li key={b.name}><span>{when(b.created)}</span><small>{b.reason==='manual'?'a mano':'automática'} · {mb(b.bytes)}{b.bunker?' · con Bunker Diario':''}</small></li>)}</ul></details>}
  <p className="hint">Para volver a una copia: cierra NEXUS y, en la carpeta de NEXUS, haz clic derecho en <code>scripts\restaurar-copia.ps1</code> → Ejecutar con PowerShell. Lo que tengas ahora no se borra: se aparta con la fecha.</p>
 </section>;
}
