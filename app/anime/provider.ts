import {HttpError} from '../lib/server';
import {mediaSchema,type Media,type Character} from './model';
type Resource={id:string;type:string;attributes:Record<string,any>;relationships?:Record<string,{data?:any}>};
type Payload={data:Resource|Resource[];included?:Resource[];links?:{next?:string};meta?:{count?:number}};
const cache=new Map<string,{expires:number;value:Payload}>();
let nextAllowed=0;
export async function kitsu(path:string):Promise<Payload>{
 const cached=cache.get(path);if(cached&&cached.expires>Date.now())return cached.value;
 // Reserve the next 650 ms slot synchronously and wait for it (never share pending fetch promises between Worker requests).
 // Only fail when the wait would be long: a burst of requests or a Retry-After from Kitsu.
 const now=Date.now(),slot=Math.max(now,nextAllowed);
 if(slot-now>2500)throw new HttpError(429,'El catálogo necesita una pausa. Espera unos segundos y vuelve a intentarlo.');
 nextAllowed=slot+650;
 if(slot>now){
  await new Promise(resolve=>setTimeout(resolve,slot-now));
  const ready=cache.get(path);if(ready&&ready.expires>Date.now())return ready.value;
 }
 let response:Response;
 try{response=await fetch('https://kitsu.io/api/edge/'+path,{headers:{Accept:'application/vnd.api+json'},signal:AbortSignal.timeout(12000)});}
 catch{throw new HttpError(503,'Kitsu no responde. Tu biblioteca guardada sigue disponible.');}
 if(response.status===429){nextAllowed=Date.now()+Math.min(300,Math.max(10,Number(response.headers.get('Retry-After'))||60))*1000;throw new HttpError(429,'Kitsu ha limitado las consultas. Vuelve a intentarlo en un minuto.');}
 if(!response.ok)throw new HttpError(response.status===404?404:503,'No se pudo consultar este contenido en Kitsu.');
 const value=await response.json() as Payload;
 if(!value.data)throw new HttpError(503,'El catálogo devolvió datos incompletos.');
 if(cache.size>=80)cache.delete(cache.keys().next().value!);
 cache.set(path,{value,expires:Date.now()+15*60_000});return value;
}
export function normalize(r:Resource,included:Resource[]=[]):Media{
 const a=r.attributes,ids=new Set((r.relationships?.categories?.data||[]).map((x:{id:string})=>x.id));
 return mediaSchema.parse({id:'kitsu-'+r.id,title:a.canonicalTitle||a.titles?.en_jp||a.titles?.en||'Sin título',
 original:a.titles?.ja_jp||'',english:a.titles?.en||'',synopsis:a.synopsis||'',
 poster:a.posterImage?.large||a.posterImage?.medium||'',banner:a.coverImage?.small||'',
 genres:included.filter(x=>x.type==='categories'&&ids.has(x.id)).map(x=>x.attributes.title).slice(0,40),
 format:a.subtype||'',year:a.startDate?Number(a.startDate.slice(0,4)):null,episodes:a.episodeCount??null,
 minutes:a.episodeLength??null,score:a.averageRating?Math.round(Number(a.averageRating))/10:null,
 airing:a.status||'',nextRelease:a.nextRelease||null});
}
export async function catalog(params:URLSearchParams){
 const id=params.get('id');
 if(id){
  if(!/^\d{1,10}$/.test(id))throw new HttpError(400,'Identificador de anime no válido.');
  const p=await kitsu(`anime/${id}?include=categories,mediaRelationships.destination`);
  const media=normalize(p.data as Resource,p.included);
  const related=(p.included||[]).filter(x=>x.type==='anime').map(x=>normalize(x,p.included));
  return {media,related};
 }
 const page=Math.max(1,Math.min(500,Number(params.get('page'))||1));
 const q=(params.get('q')||'').trim().slice(0,120);
 const qs=new URLSearchParams({'page[limit]':'20','page[offset]':String((Math.floor(page)-1)*20),include:'categories'});
 if(q)qs.set('filter[text]',q);
 const sorts:Record<string,string>={popular:'popularityRank',score:'-averageRating',newest:'-startDate',oldest:'startDate',title:'canonicalTitle'};
 qs.set('sort',sorts[params.get('sort')||'popular']||sorts.popular);
 const format=params.get('format');if(format&&['TV','movie','OVA','ONA','special','music'].includes(format))qs.set('filter[subtype]',format);
 const year=params.get('year');if(year&&/^\d{4}$/.test(year))qs.set('filter[year]',year);
 const status=params.get('airing');if(status&&['current','finished','upcoming','tba','unreleased'].includes(status))qs.set('filter[status]',status);
 const genre=params.get('genre');if(genre&&/^[a-z-]{1,50}$/.test(genre))qs.set('filter[categories]',genre);
 const p=await kitsu('anime?'+qs);
 return {items:(p.data as Resource[]).map(x=>normalize(x,p.included)),hasNext:!!p.links?.next,page};
}
export async function characters(id:string):Promise<Character[]>{
 if(!/^\d{1,10}$/.test(id))throw new HttpError(400,'Identificador no válido.');
 const p=await kitsu(`anime/${id}/characters?include=character&page[limit]=20`);
 return (p.included||[]).filter(x=>x.type==='characters').map(x=>({id:'kitsu-'+x.id,name:x.attributes.canonicalName||x.attributes.name||'Sin nombre',image:x.attributes.image?.original||'',description:(x.attributes.description||'').slice(0,12000),anime:''}));
}
