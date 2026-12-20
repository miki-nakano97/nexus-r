'use client';
import BackupsBox from './backups';
import {useEffect,useState} from 'react';
import {Download,Trash2,FileText,Film,LoaderCircle} from 'lucide-react';
import type {Shelves} from './lib/game-shelves';

type Orphan={key:string;url:string;size:number;uploaded:string;type:string};
const mb=(bytes:number)=>bytes<1024?bytes+' B':bytes<1048576?Math.round(bytes/1024).toLocaleString('es-ES')+' KB':(bytes/1048576).toLocaleString('es-ES',{maximumFractionDigits:1})+' MB';
const files=(n:number)=>n===1?'1 archivo':n+' archivos';

async function getJson<T>(url:string):Promise<T>{
 const r=await fetch(url,{signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw new Error(r.status===401?'Tu sesión ha terminado. Vuelve a abrir NEXUS-R.':'No se pudo leer '+url+'.');
 return r.json() as Promise<T>;
}
/** Every "/api/files?…" string anywhere in the data. */
function localUrls(value:unknown,found=new Set<string>()){
 if(typeof value==='string'){if(value.startsWith('/api/files?'))found.add(value);}
 else if(value&&typeof value==='object')for(const v of Object.values(value))localUrls(v,found);
 return found;
}
const toDataUrl=(blob:Blob)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('No se pudo leer un archivo.'));reader.readAsDataURL(blob);});

/**
 * Whole-archive copy: Gaming and Historias records, the favourites and collections of Gaming, the anime archive, gaming history,
 * the chapters written in La Forja and every uploaded file it references (as data: URLs). The Steam key is never included.
 * The videos of Momentos are listed but not embedded: a few of them would make the file too big to build in the page. They
 * are in the automatic backups.
 */
export async function buildBackup(progress:(done:number,total:number,bytes:number)=>void){
 const [entries,anime,activity,steam,writing,shelves]=await Promise.all([
  getJson<{entries:unknown[]}>('/api/entries'),getJson<Record<string,unknown>>('/api/anime/library'),
  getJson<{games:unknown[];stories:unknown[]}>('/api/activity?since=1970-01-01T00:00:00.000Z&limit=5000'),
  getJson<{configured:boolean;steamId:string|null;lastSync:string|null}>('/api/steam'),
  getJson<{chapters:unknown[];log:unknown[]}>('/api/chapters?view=export'),
  // Favourites and collections live in the profile, not in the records. If they cannot be read the copy still
  // gets made, with `shelves: null`, and the page says so: everything else is worth more than stopping here.
  getJson<Shelves>('/api/game-shelves').catch(()=>null),
 ]);
 const urls=[...localUrls({entries,anime})];
 const meta={app:'NEXUS-R',format:'copia-completa',version:1,created:new Date().toISOString(),
  steam:{configured:steam.configured,steamId:steam.steamId,lastSync:steam.lastSync,note:'La clave de Steam no se incluye: vuelve a guardarla en Conexiones tras restaurar.'},
  entries:entries.entries,shelves,anime,activity,writing};
 const parts:BlobPart[]=[JSON.stringify(meta).slice(0,-1)+',"files":{'];
 const missing:string[]=[],videos:string[]=[];let bytes=0,done=0;
 progress(0,urls.length,0);
 for(const url of urls){
  const r=await fetch(url,{signal:AbortSignal.timeout(60000)});
  if(r.ok&&r.headers.get('content-type')?.startsWith('video/')){await r.body?.cancel();videos.push(url);}
  else if(!r.ok){missing.push(url);}else{const blob=await r.blob();bytes+=blob.size;parts.push((done?',':'')+JSON.stringify(url)+':'+JSON.stringify(await toDataUrl(blob)));done++;}
  progress(done+missing.length+videos.length,urls.length,bytes);
 }
 parts.push('},"missing":'+JSON.stringify(missing)+',"videos":'+JSON.stringify(videos)+'}');
 return {blob:new Blob(parts,{type:'application/json'}),files:done,missing:missing.length,videos:videos.length,bytes,shelves:shelves!==null};
}

export default function DataCare(){
 const [backup,setBackup]=useState<{done:number;total:number;bytes:number}|null>(null),[backupBusy,setBackupBusy]=useState(false);
 const [orphans,setOrphans]=useState<Orphan[]|null>(null),[recent,setRecent]=useState(0),[selected,setSelected]=useState<Set<string>>(new Set()),[cleaning,setCleaning]=useState(false);
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 async function loadOrphans(){
  try{const r=await getJson<{orphans:Orphan[];recent:number}>('/api/files/orphans');setOrphans(r.orphans);setRecent(r.recent);setSelected(new Set(r.orphans.map(o=>o.key)));}
  catch(e){setError((e as Error).message);setOrphans([]);}
 }
 useEffect(()=>{void loadOrphans();},[]);
 async function download(){
  setBackupBusy(true);setError('');setMessage('');
  try{
   const result=await buildBackup((done,total,bytes)=>setBackup({done,total,bytes}));
   const url=URL.createObjectURL(result.blob),a=document.createElement('a');
   a.href=url;a.download='nexus-r-copia-completa-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
   setMessage('Copia preparada: '+files(result.files)+' ('+mb(result.bytes)+') y todas tus fichas.'+(result.shelves?'':' Tus favoritos y colecciones de juegos no se pudieron leer y no van en esta copia: vuelve a intentarlo.')+(result.missing?' '+files(result.missing)+' no se pudieron leer y se indican en la copia.':'')+(result.videos?' '+(result.videos===1?'El vídeo de Momentos no va':'Los '+result.videos+' vídeos de Momentos no van')+' en este archivo (pesan demasiado): están en las copias automáticas.':''));
  }catch(e){setError((e as Error).message);}
  finally{setBackupBusy(false);}
 }
 async function clean(){
  const keys=[...selected];
  if(!keys.length||!orphans)return;
  const bytes=orphans.filter(o=>selected.has(o.key)).reduce((n,o)=>n+o.size,0);
  if(!confirm('¿Eliminar definitivamente '+files(keys.length)+' ('+mb(bytes)+')? No los usa ninguna ficha y no se pueden recuperar desde NEXUS-R.'))return;
  setCleaning(true);setError('');setMessage('');
  try{
   const r=await fetch('/api/files/orphans',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({keys})});
   const data=await r.json() as {deleted?:number;kept?:number;error?:string};
   if(!r.ok)throw new Error(data.error||'No se pudo completar la limpieza.');
   setMessage((data.deleted===1?'1 archivo eliminado.':data.deleted+' archivos eliminados.')+(data.kept?' '+files(data.kept!)+' se conservan porque han vuelto a usarse o son recientes.':''));
   await loadOrphans();
  }catch(e){setError((e as Error).message);}
  finally{setCleaning(false);}
 }
 const total=orphans?.reduce((n,o)=>n+o.size,0)||0,chosen=orphans?.filter(o=>selected.has(o.key))||[];
 return <div className="data-care">
  {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
  <BackupsBox/>
  <section>
   <h3><Download size={18}/> Copia completa en un archivo</h3>
   <p>Descarga en un solo archivo todas tus fichas de Gaming, Anime e Historias, tus favoritos y colecciones de juegos, tu historial de juego y los archivos que usan (portadas, PDF e imágenes de personajes). La clave de Steam no se incluye.</p>
   <p className="hint">Guárdala fuera de esta carpeta: en otro disco o en una nube distinta.</p>
   <button className="primary full" disabled={backupBusy} onClick={()=>void download()}>{backupBusy?<LoaderCircle className="spin" size={18}/>:<Download size={18}/>} {backupBusy&&backup?'PREPARANDO '+backup.done+' / '+backup.total+' ARCHIVOS · '+mb(backup.bytes):'DESCARGAR COPIA COMPLETA'}</button>
   {backupBusy&&backup&&backup.total>0&&<progress value={backup.done} max={backup.total} aria-label="Progreso de la copia"/>}
  </section>
  <section>
   <h3><Trash2 size={18}/> Archivos sin usar</h3>
   <p>Portadas, imágenes y PDF que subiste y que ya no usa ninguna ficha, por ejemplo al sustituir una portada. Las subidas de las últimas 24 horas no aparecen, por si siguen en un formulario abierto.</p>
   {orphans===null?<p className="hint"><LoaderCircle className="spin" size={14}/> Revisando tus archivos…</p>:!orphans.length?<p className="hint">No hay archivos sin usar{recent?' (hay '+recent+' subidas recientes que se revisarán mañana)':''}. Todo está en orden.</p>:<>
    <p className="hint">{files(orphans.length)} · {mb(total)}{recent?' · '+recent+' recientes se revisarán más adelante':''}</p>
    <div className="orphan-grid">{orphans.map(o=><label key={o.key} className={selected.has(o.key)?'selected':''}>
     <input type="checkbox" checked={selected.has(o.key)} onChange={e=>setSelected(old=>{const next=new Set(old);if(e.target.checked)next.add(o.key);else next.delete(o.key);return next;})}/>
     {o.type.startsWith('image/')?<img src={o.url} alt="" loading="lazy"/>:o.type.startsWith('video/')?<span className="orphan-file"><Film size={28}/>Vídeo</span>:<span className="orphan-file"><FileText size={28}/>PDF</span>}
     <small>{mb(o.size)} · {new Date(o.uploaded).toLocaleDateString('es-ES')}</small>
    </label>)}</div>
    <button className="delete" disabled={cleaning||!chosen.length} onClick={()=>void clean()}>{cleaning?<LoaderCircle className="spin" size={15}/>:<Trash2 size={15}/>} Eliminar {chosen.length===1?'1 seleccionado':chosen.length+' seleccionados'} · {mb(chosen.reduce((n,o)=>n+o.size,0))}</button>
   </>}
  </section>
 </div>;
}
