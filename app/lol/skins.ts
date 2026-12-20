import {champSplash} from './catalog';

type Skin={num:number;name:string};
const cache=new Map<string,Promise<Skin[]>>();

function available(version:string,id:string){
 const key=version+'/'+id;
 let result=cache.get(key);
 if(!result){
  result=fetch('https://ddragon.leagueoflegends.com/cdn/'+encodeURIComponent(version)+'/data/es_ES/champion/'+encodeURIComponent(id)+'.json',{signal:AbortSignal.timeout(10000)})
   .then(async r=>{
    if(!r.ok)throw Error('skin catalogue');
    const skins:unknown=(await r.json() as {data?:Record<string,{skins?:unknown}>}).data?.[id]?.skins;
    if(!Array.isArray(skins))throw Error('skin data');
    return skins.filter((s):s is Skin=>s&&Number.isSafeInteger(s.num)&&s.num>0&&typeof s.name==='string');
   }).catch(()=>{cache.delete(key);return [];});
  cache.set(key,result);
 }
 return result;
}

// El número de una skin no siempre coincide con su posición en la lista.
type Art={url:string;name:string};
const loaded=new Map<string,Promise<Art|null>>();

export function skinArt(version:string,id:string,seed:number){
 const key=version+'/'+id+'/'+seed;
 const current=loaded.get(key);
 if(current)return current;
 const result=chooseArt(version,id,seed);
 if(loaded.size>=100)loaded.delete(loaded.keys().next().value!);
 loaded.set(key,result);
 return result;
}

async function chooseArt(version:string,id:string,seed:number){
 const skins=await available(version,id);
 if(!skins.length)return null;
 let hash=seed;
 for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
 const first=(hash>>>0)%skins.length;
 const alternatives=[skins[first],skins[(first+1)%skins.length],skins[0],skins[1]];
 for(const skin of new Set(alternatives)){
  if(!skin)continue;
  const url=champSplash(id,skin.num);
  const ok=await new Promise<boolean>(resolve=>{
   const picture=new Image();
   const timer=setTimeout(()=>resolve(false),3500);
   picture.onload=()=>{clearTimeout(timer);resolve(true);};
   picture.onerror=()=>{clearTimeout(timer);resolve(false);};
   picture.src=url;
  });
  if(ok)return {url,name:skin.name};
 }
 return null;
}
