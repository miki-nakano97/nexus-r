'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Smartphone,QrCode,Trash2,LoaderCircle,Check,X,ExternalLink} from 'lucide-react';
import {encodeQR,qrPath} from './lib/qr';

/**
 * Conexiones → Móvil. Habla con el portero de `build/mobile-access.ts` (`/__nexus/movil/*`),
 * que solo responde a este PC. En un móvil emparejado responde 403; en el sitio publicado, 404.
 */
type Device={id:string;name:string;created:string;lastSeen:string|null};
type Status={listening:boolean;tailscale:string|null;port:number;devices:Device[]};
type View={kind:'loading'}|{kind:'none'}|{kind:'phone'}|{kind:'ready';status:Status};
type Pairing={code:string;url:string;expires:number;before:number};

const headers={'x-nexus':'1'};
async function readStatus():Promise<View>{
 try{
  const r=await fetch('/__nexus/movil/estado',{headers,cache:'no-store'});
  if(r.status===403)return {kind:'phone'};
  if(!r.ok)return {kind:'none'};
  return {kind:'ready',status:await r.json() as Status};
 }catch{return {kind:'none'};}
}
const shortDate=(iso:string|null)=>iso?new Date(iso).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'nunca';
export const formatCode=(code:string)=>code.slice(0,4)+'-'+code.slice(4);

export function QrImage({text,label}:{text:string;label:string}){
 const {d,size}=useMemo(()=>qrPath(encodeQR(text)),[text]);
 return <svg className="qr-image" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff"/><path d={d} fill="#0e1016"/></svg>;
}

export default function MobilePairing(){
 const [view,setView]=useState<View>({kind:'loading'});
 const [pairing,setPairing]=useState<Pairing|null>(null),[paired,setPaired]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState<string|null>(null);
 const [now,setNow]=useState(()=>Date.now());
 const pairingRef=useRef<Pairing|null>(null);
 useEffect(()=>{pairingRef.current=pairing;},[pairing]);

 function apply(next:View){
  setView(next);
  const p=pairingRef.current;
  if(p&&next.kind==='ready'&&next.status.devices.length>p.before){
   setPaired(next.status.devices[next.status.devices.length-1].name);setPairing(null);
  }
 }
 useEffect(()=>{void readStatus().then(apply);},[]);
 // Mientras el QR está a la vista: cuenta atrás y comprobación cada 3 s de si el móvil ya entró.
 useEffect(()=>{
  if(!pairing)return;
  const tick=window.setInterval(()=>setNow(Date.now()),1000);
  const poll=window.setInterval(()=>{void readStatus().then(apply);},3000);
  return()=>{window.clearInterval(tick);window.clearInterval(poll);};
 },[pairing]);

 async function start(){
  if(view.kind!=='ready')return;
  setBusy(true);setError('');setPaired(null);
  try{
   const r=await fetch('/__nexus/movil/codigo',{method:'POST',headers});
   const data=await r.json() as {code?:string;url?:string;expires?:number;error?:string};
   if(!r.ok||!data.code||!data.url||!data.expires)throw new Error(data.error||'No se pudo crear el código.');
   setNow(Date.now());
   setPairing({code:data.code,url:data.url,expires:data.expires,before:view.status.devices.length});
  }catch(e){setError(e instanceof Error?e.message:'No se pudo crear el código.');}
  finally{setBusy(false);}
 }
 async function revoke(id:string){
  setBusy(true);setError('');
  try{
   const r=await fetch('/__nexus/movil/revocar?id='+encodeURIComponent(id),{method:'POST',headers});
   if(!r.ok&&r.status!==404)throw new Error(((await r.json()) as {error?:string}).error||'No se pudo quitar.');
   setConfirm(null);apply(await readStatus());
  }catch(e){setError(e instanceof Error?e.message:'No se pudo quitar.');}
  finally{setBusy(false);}
 }

 if(view.kind==='loading'||view.kind==='none')return null;
 if(view.kind==='phone')return <div className="psn-box mobile-box"><h3><Smartphone size={20}/> Móvil</h3><p>Estás en un móvil emparejado. Los móviles se emparejan y se quitan desde NEXUS en el PC.</p></div>;

 const {status}=view,left=pairing?Math.max(0,Math.ceil((pairing.expires-now)/1000)):0;
 const expired=pairing!==null&&left===0;
 const address=status.tailscale?`http://${status.tailscale}:${status.port}`:null;
 return <div className="psn-box mobile-box">
  <h3><Smartphone size={20}/> Móvil</h3>
  <span className={'tag'+(status.tailscale&&status.listening?' tag-on':'')}>{!status.tailscale?'TAILSCALE NO CONECTADO':!status.listening?'ACCESO MÓVIL DESACTIVADO':'LISTO · TAILSCALE '+status.tailscale}</span>
  {!status.tailscale?<>
   <p>Abre NEXUS en el móvil, en casa o fuera, a través de <b>Tailscale</b>: una red privada y cifrada solo entre tus dispositivos. No hace falta abrir puertos del router.</p>
   <ol className="mobile-steps"><li>Instala Tailscale en este PC y en el móvil y entra con la misma cuenta en los dos.</li><li>En la carpeta de NEXUS, ejecuta <code>scripts\activar-movil.ps1</code> (pide permiso de administrador una vez).</li><li>Vuelve aquí y pulsa «Emparejar un móvil».</li></ol>
   <a className="text-link" href="https://tailscale.com/download" target="_blank" rel="noreferrer">Descargar Tailscale <ExternalLink size={13}/></a>
  </>:!status.listening?<>
   <p>Tailscale está conectado. Falta abrir NEXUS a tus dispositivos: en la carpeta de NEXUS, ejecuta <code>scripts\activar-movil.ps1</code>. Añade una regla al cortafuegos que solo deja entrar a Tailscale y reinicia NEXUS.</p>
  </>:<>
   <p>Cada móvil se empareja una vez con un QR que caduca a los 5 minutos. Sin emparejar, nadie entra aunque esté en tu Tailscale. Funciona mientras este PC esté encendido.</p>
   {address&&<p className="hint">Dirección para el móvil: <code>{address}</code></p>}
   {pairing&&!expired?<div className="pair-card" aria-live="polite">
    <QrImage text={pairing.url} label="Código QR para emparejar el móvil"/>
    <div><b>Escanéalo con la cámara del móvil</b><p>O abre <code>{address}</code> en el móvil y escribe el código:</p><strong className="pair-code">{formatCode(pairing.code)}</strong><small>Caduca en {Math.floor(left/60)}:{String(left%60).padStart(2,'0')} · sirve una sola vez</small><button className="outline" onClick={()=>setPairing(null)}><X size={14}/> Cancelar</button></div>
   </div>:<button className="primary full" disabled={busy} onClick={()=>void start()}>{busy?<LoaderCircle className="spin" size={18}/>:<QrCode size={18}/>} {expired?'EL CÓDIGO CADUCÓ · CREAR OTRO':'EMPAREJAR UN MÓVIL'}</button>}
   {paired&&<p className="notice" role="status"><span><Check size={15}/> Emparejado: {paired}. Ya puedes usar NEXUS en el móvil.</span></p>}
  </>}
  {status.devices.length>0&&<><h4 className="mobile-list-title">Móviles emparejados ({status.devices.length})</h4><ul className="mobile-devices">{status.devices.map(d=><li key={d.id}><span><b>{d.name}</b><small>Última visita: {shortDate(d.lastSeen)}</small></span>{confirm===d.id?<span className="mobile-confirm"><button className="delete" disabled={busy} onClick={()=>void revoke(d.id)}><Trash2 size={14}/> Quitar</button><button className="outline" onClick={()=>setConfirm(null)}>No</button></span>:<button className="delete" aria-label={'Quitar '+d.name} onClick={()=>setConfirm(d.id)}><Trash2 size={14}/> Quitar</button>}</li>)}</ul></>}
  {error&&<p className="form-error" role="alert">{error}</p>}
 </div>;
}
