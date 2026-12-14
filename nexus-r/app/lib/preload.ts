export function createImageQueue(load:(url:string)=>Promise<void>,progress:(done:number,total:number,failed:number)=>void,concurrency=3){
 const seen=new Set<string>(),queue:string[]=[];let active=0,done=0,failed=0,stopped=false;
 function pump(){
  while(!stopped&&active<concurrency&&queue.length){
   const url=queue.shift()!;active++;
   Promise.resolve().then(()=>load(url)).catch(()=>{failed++;}).finally(()=>{active--;done++;if(!stopped){progress(done,seen.size,failed);pump();}});
  }
 }
 return {
  add(urls:string[]){if(stopped)return;for(const url of urls)if(url&&!seen.has(url)){seen.add(url);queue.push(url);}progress(done,seen.size,failed);pump();},
  stop(){stopped=true;queue.length=0;},
 };
}
export function preloadImage(url:string):Promise<void>{
 return new Promise((resolve,reject)=>{
  const img=new Image();const timer=setTimeout(()=>{img.onload=null;img.onerror=null;img.src='';finish(false);},30000);
  function finish(ok:boolean){clearTimeout(timer);img.onload=null;img.onerror=null;ok?resolve():reject(new Error('Portada no disponible'));}
  img.onload=()=>finish(img.naturalWidth>0);img.onerror=()=>finish(false);img.decoding='async';img.src=url;
 });
}


