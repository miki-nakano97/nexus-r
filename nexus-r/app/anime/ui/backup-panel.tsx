'use client';
import {useState} from 'react';
import type {Archive} from '../model';
import {backupSchema} from '../backup';
import {download,request} from '../client';
type Backup=ReturnType<typeof backupSchema.parse>&{assets:Record<string,string>};
function localUrls(value:unknown):string[]{
 if(typeof value==='string')return value.startsWith('/api/files?')?[value]:[];
 if(!value||typeof value!=='object')return [];
 return Object.values(value).flatMap(localUrls);
}
function rewrite(value:unknown,urls:Record<string,string>):unknown{
 if(typeof value==='string')return urls[value]||value;
 if(Array.isArray(value))return value.map(x=>rewrite(x,urls));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,rewrite(v,urls)]));
 return value;
}
async function bundle(archive:Archive):Promise<Backup>{
 const result=backupSchema.parse({version:2,...archive,series:archive.series||[]}),assets:Record<string,string>={};let size=0;
 for(const url of new Set(localUrls(result))){
  const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw new Error('No se pudo incluir una imagen local. La copia no se ha descargado.');
  const blob=await r.blob();size+=blob.size;if(size>70*1024*1024)throw new Error('Las imágenes superan 70 MB; reduce su tamaño antes de exportar.');
  assets[url]=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('No se pudo leer una imagen.'));reader.readAsDataURL(blob);});
 }
 return {...result,assets};
}
export default function BackupPanel({archive,restore}:{archive:Archive;restore:(value:unknown)=>Promise<void>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[preview,setPreview]=useState<Backup|null>(null);
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setMessage('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const exportCopy=async(prefix='nexus-anime-completo')=>download(prefix+'-'+new Date().toISOString().replaceAll(':','-')+'.json',JSON.stringify(await bundle(archive)));
 return <section className="a-panel"><h2>Copia completa de Anime</h2><p className="a-muted">Incluye fichas, temporadas, progreso, notas, preferencias, personajes, colecciones, actividad e imágenes subidas. Las imágenes externas se conservan como enlaces.</p>
 {error&&<p className="a-error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 <button className="a-button" disabled={busy} onClick={()=>void run(async()=>{await exportCopy();setMessage('Copia preparada para descargar.');})}>{busy?'Procesando…':'Descargar copia completa'}</button>
 <label>Restaurar copia completa<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const f=e.target.files?.[0];setPreview(null);if(f)void run(async()=>{if(f.size>100*1024*1024)throw new Error('La copia supera 100 MB.');const raw=JSON.parse(await f.text()),data=backupSchema.parse(raw);const assets=raw.assets||{};if(typeof assets!=='object'||Object.keys(assets).length>1000)throw new Error('Imágenes de copia no válidas.');for(const url of new Set(localUrls(data)))if(typeof assets[url]!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(assets[url]))throw new Error('La copia no incluye todas las imágenes locales.');setPreview({...data,assets});});}}/></label>
 {preview&&<div className="a-import-preview"><p>{preview.series.length} animes · {preview.library.length} temporadas y obras · {preview.shelves.length} colecciones y rankings.</p><p>Reemplazará los datos actuales de Anime. Antes se descargará una copia de lo que tienes ahora.</p><button className="a-button" disabled={busy} onClick={()=>{if(confirm('¿Restaurar esta copia y reemplazar los datos actuales de Anime?'))void run(async()=>{await exportCopy('nexus-anime-antes-de-restaurar');const urls:Record<string,string>={};for(const url of new Set(localUrls(preview.library).concat(localUrls(preview.series),localUrls(preview.prefs),localUrls(preview.characters),localUrls(preview.shelves)))){const blob=await (await fetch(preview.assets[url])).blob();const form=new FormData();form.append('file',blob,'portada');form.append('purpose','image');urls[url]=(await request<{url:string}>('/api/files',{method:'POST',body:form})).url;}const {assets,...metadata}=preview;await restore(rewrite(metadata,urls));setPreview(null);setMessage('Copia restaurada.');});}}>Restaurar esta copia</button></div>}</section>;
}
