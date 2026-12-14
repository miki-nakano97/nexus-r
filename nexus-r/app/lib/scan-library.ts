export type ScanBatch={checked:number;remaining:number;unavailable:number;rateLimitedUntil?:string};
export type ScanProgress={checked:number;remaining:number;unavailable:number;total:number;rateLimitedUntil?:string};
// Force only the first batch. Each following request consumes the persisted queue.
export async function scanLibrary(
 request:(force:boolean)=>Promise<ScanBatch>,
 onProgress:(progress:ScanProgress)=>Promise<void>,
 full:boolean,
 pause:()=>Promise<void>=()=>new Promise(resolve=>setTimeout(resolve,300)),
){
 let checked=0,unavailable=0,total=0,first=true;
 while(true){
  const batch=await request(full&&first);
  if(!Number.isInteger(batch.checked)||!Number.isInteger(batch.remaining)||!Number.isInteger(batch.unavailable)||batch.checked<0||batch.remaining<0||batch.unavailable<0||batch.unavailable>batch.checked)throw new Error('La respuesta de sincronización está incompleta.');
  checked+=batch.checked;unavailable+=batch.unavailable;total=Math.max(total,checked+batch.remaining);
  const progress:ScanProgress={checked,remaining:batch.remaining,unavailable,total,...(batch.rateLimitedUntil?{rateLimitedUntil:batch.rateLimitedUntil}:{})};
  await onProgress(progress);
  // Steam asked for a pause: stop here; the automatic queue resumes after the pause.
  if(!full||!batch.remaining||batch.rateLimitedUntil)return progress;
  if(!batch.checked)throw new Error('Steam no ha permitido avanzar. Vuelve a sincronizar en unos minutos.');
  first=false;await pause();
 }
}

