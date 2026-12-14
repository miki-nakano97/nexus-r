export async function request<T>(url:string,options:RequestInit={}):Promise<T>{
 let r:Response;
 try{r=await fetch(url,{...options,signal:options.signal||AbortSignal.timeout(25000)});}
 catch(e){if(options.signal?.aborted)throw e;throw new Error('No se pudo conectar. Tus datos guardados se conservan; vuelve a intentarlo.');}
 if(r.status===413)throw new Error(url.startsWith('/api/files')?'El servidor ha rechazado el tamaño del archivo. El máximo por archivo es 20 MB.':'La ficha supera el tamaño de datos permitido. Reduce el contenido antes de guardar.');
 let data:T & {error?:string};
 try{data=await r.json() as T & {error?:string};}
 catch{throw new Error(r.status===401?'Tu sesión ha terminado. Vuelve a abrir NEXUS-R.':'El servidor devolvió una respuesta inesperada. Vuelve a intentarlo; tus datos guardados se conservan.');}
 if(!r.ok)throw new Error(r.status===401?'Tu sesión ha terminado. Vuelve a abrir NEXUS-R.':data.error||'No se pudo completar la operación.');
 return data;
}
export const write=<T>(value:unknown)=>request<T>('/api/anime/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
export function download(name:string,text:string,type='application/json'){
 const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
