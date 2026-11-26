import {env} from 'cloudflare:workers';
import {authorize,failure,HttpError} from '../../lib/server';
type Artwork={bytes:Uint8Array;type:string;expires:number};
/** header: the store capsule (460×215). hero: the wide library banner (1920×620), used by spotlights and game pages. */
type Variant='header'|'hero';
// Only completed values may be shared across Worker requests. Never share I/O promises.
const images=new Map<string,Artwork>();let imageBytes=0;let storeBlockedUntil=0;
const failedUntil=new Map<string,number>();
function remember(id:string,image:Artwork){
 const old=images.get(id);if(old){imageBytes-=old.bytes.length;images.delete(id);}
 while(imageBytes+image.bytes.length>24*1024*1024&&images.size){const key=images.keys().next().value!;imageBytes-=images.get(key)!.bytes.length;images.delete(key);}
 images.set(id,image);imageBytes+=image.bytes.length;return image;
}
function allowed(value:unknown):value is string{
 if(typeof value!=='string')return false;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(/(^|\.)steamstatic\.com$/.test(u.hostname)||/(^|\.)akamaihd\.net$/.test(u.hostname));}catch{return false;}
}
async function download(url:string):Promise<Artwork|null>{
 try{
  const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(6000)});
  if(!r.ok||Number(r.headers.get('content-length')||0)>5*1024*1024)return null;
  const reader=r.body?.getReader();if(!reader)return null;
  const chunks:Uint8Array[]=[];let length=0;
  while(true){const n=await reader.read();if(n.done)break;length+=n.value.length;if(length>5*1024*1024){await reader.cancel();return null;}chunks.push(n.value);}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const type=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'image/webp':null;
  return type?{bytes,type,expires:Date.now()+7*86400000}:null;
 }catch{return null;}
}
async function headerCandidates(id:number){
 let current:string|undefined;
 try{
  if(Date.now()<storeBlockedUntil)throw new Error('Store cooldown');
  const r=await fetch('https://store.steampowered.com/api/appdetails?appids='+id,{signal:AbortSignal.timeout(6000)});
  if(r.status===403||r.status===429)storeBlockedUntil=Date.now()+120000;
  if(r.ok){const raw=await r.json() as Record<string,{success?:boolean;data?:{header_image?:string}}>;
   const value=raw[String(id)]?.success?raw[String(id)].data?.header_image:undefined;if(allowed(value))current=value;}
 }catch{}
 return [current,'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+id+'/header.jpg','https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+id+'/library_600x900.jpg'];
}
// The store API does not list library heroes; the public CDN paths are tried directly.
const heroCandidates=(id:number)=>['https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/'+id+'/library_hero.jpg','https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+id+'/library_hero.jpg'];

async function getImage(id:number,variant:Variant){
 const memo=variant+':'+id;
 const cached=images.get(memo);if(cached&&cached.expires>Date.now())return cached;
 let fallback:Artwork|undefined=cached;
 // The header key predates variants; keep it so existing cached covers stay valid.
 const key=variant==='header'?'steam-art/v1/'+id:'steam-art/hero/v1/'+id;
 if(env.BUCKET){try{const stored=await env.BUCKET.get(key);if(stored){
  const bytes=new Uint8Array(await new Response(stored.body).arrayBuffer());
  fallback={bytes,type:stored.httpMetadata?.contentType||'image/jpeg',expires:Number(stored.customMetadata?.expires)||0};
  if(fallback.expires>Date.now())return remember(memo,fallback);
 }}catch{}}
 if((failedUntil.get(memo)||0)>Date.now())return fallback||null;
 const candidates=(variant==='header'?await headerCandidates(id):heroCandidates(id)).filter((v):v is string=>!!v);
 for(const url of [...new Set(candidates)]){
  const image=await download(url);if(!image)continue;
  if(env.BUCKET){try{await env.BUCKET.put(key,image.bytes,{httpMetadata:{contentType:image.type},customMetadata:{expires:String(image.expires)}});}catch{}}
  return remember(memo,image);
 }
 if(failedUntil.size>1000)failedUntil.clear();failedUntil.set(memo,Date.now()+(variant==='hero'?6*3600000:120000));
 if(fallback)return remember(memo,{...fallback,expires:Date.now()+120000});
 return null;
}
export async function GET(req:Request){
 try{
  await authorize(req);
  const params=new URL(req.url).searchParams;
  const value=params.get('appid')||'';
  if(!/^[1-9]\d{0,9}$/.test(value))throw new HttpError(400,'Identificador de juego no válido.');
  const raw=params.get('variant')||'header';
  if(raw!=='header'&&raw!=='hero')throw new HttpError(400,'Tipo de imagen no válido.');
  const variant:Variant=raw;
  // Companion editions use the base game's artwork when Steam has no separate image.
  const companion:Record<number,number>={1537710:1194630,700580:252490};
  let image=await getImage(Number(value),variant);const base=companion[Number(value)];let source=Number(value);
  if(!image&&base){image=await getImage(base,variant);source=base;}
  if(!image)return new Response(null,{status:variant==='header'&&Date.now()<storeBlockedUntil?503:404,headers:{'Cache-Control':'private, no-store','Retry-After':'120'}});
  return new Response(new Uint8Array(image.bytes).buffer,{headers:{'Content-Type':image.type,'Content-Length':String(image.bytes.length),'Cache-Control':'private, max-age=86400','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Artwork-Appid':String(source)}});
 }catch(error){return failure(error);}
}
