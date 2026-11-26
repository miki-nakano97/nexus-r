import {env} from 'cloudflare:workers';
import {z} from 'zod';
import {entrySchema, type Entry} from './model';
const statsSchema=z.object({playerstats:z.object({success:z.literal(true),steamID:z.string().optional(),achievements:z.array(z.object({apiname:z.string().min(1),achieved:z.union([z.literal(0),z.literal(1)])})).max(20000)})});
const schemaSchema=z.object({game:z.object({availableGameStats:z.object({achievements:z.array(z.object({name:z.string().min(1)})).max(20000).optional()})})});
class SteamReadError extends Error{
 constructor(public status:number,public retryAfter?:number){super(status===403?'Steam restringe estos datos':status===429?'Límite temporal de Steam':'Steam no responde');}
}
const retryAfter=(r:Response)=>Number(r.headers.get('Retry-After'))||undefined;
// Per-user pause after a 429. Only plain timestamps are shared between requests.
const limitedUntil=new Map<string,number>();
async function readUrl(url:URL){
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(5000)});
   if(!r.ok)throw new SteamReadError(r.status,retryAfter(r));
   return await r.json();
  }catch(error){
   if(error instanceof SteamReadError && error.status<500)throw error;
   if(attempt===1)throw new SteamReadError(503);
   await new Promise(resolve=>setTimeout(resolve,300));
  }
 }
}
async function read(method:string,version:string,key:string,steamId:string,appid:number){
 const url=new URL('https://api.steampowered.com/ISteamUserStats/'+method+'/'+version+'/');
 url.search=new URLSearchParams({key,steamid:steamId,appid:String(appid),l:'spanish'}).toString();
 return readUrl(url);
}
async function storeConfirmsNoAchievements(appid:number){
 const url=new URL('https://store.steampowered.com/api/appdetails');
 url.search=new URLSearchParams({appids:String(appid),l:'english'}).toString();
 const raw=await readUrl(url);
 const item=z.object({success:z.literal(true),data:z.object({
  steam_appid:z.literal(appid),name:z.string().min(1),
  categories:z.array(z.object({id:z.number().int()})).default([]),
  achievements:z.object({total:z.number().int().nonnegative()}).optional(),
 })}).safeParse(z.record(z.string(),z.unknown()).safeParse(raw).data?.[String(appid)]);
 return item.success&&!item.data.data.categories.some(c=>c.id===22)&&(!item.data.data.achievements||item.data.data.achievements.total===0);
}
async function communityAchievements(steamId:string,appid:number,names:string[]){
 const url=new URL('https://steamcommunity.com/profiles/'+steamId+'/stats/'+appid+'/?xml=1');
 const r=await fetch(url,{signal:AbortSignal.timeout(5000)});
 if(r.status===429)throw new SteamReadError(429,retryAfter(r));
 if(!r.ok)throw new Error('Steam Community no disponible');
 const xml=await r.text();
 if(xml.length>8*1024*1024||!xml.trimEnd().endsWith('</playerstats>')||!xml.includes('<privacyState>public</privacyState>')||!xml.includes('<steamID64>'+steamId+'</steamID64>')||!xml.includes('https://steamcommunity.com/app/'+appid+']]></gameLink>'))throw new Error('Steam no proporciona los logros del jugador');
 const matches=[...xml.matchAll(/<achievement closed="([01])">([\s\S]*?)<\/achievement>/g)];
 const values=new Map(matches.map(m=>[m[2].match(/<apiname><!\[CDATA\[([\s\S]*?)\]\]><\/apiname>/)?.[1]?.toLowerCase(),m[1]]));
 const canonical=names.map(n=>n.toLowerCase());
 if(new Set(canonical).size!==names.length||values.size!==matches.length||values.size!==names.length||canonical.some(n=>!values.has(n)))throw new Error('Respuesta de Steam Community incompleta');
 return {unlocked:canonical.filter(n=>values.get(n)==='1').length,total:names.length,source:'community' as const};
}
async function checkAchievements(key:string,steamId:string,appid:number){
 const raw=await read('GetSchemaForGame','v2',key,steamId,appid);
 const schema=schemaSchema.safeParse(raw);
 if(!schema.success){
  // An empty/absent stats catalogue alone is not proof of zero achievements.
  const emptyCatalogue=z.object({game:z.object({availableGameStats:z.undefined().optional()})}).safeParse(raw);
  if(emptyCatalogue.success&&await storeConfirmsNoAchievements(appid))return {unlocked:0,total:0,source:'store' as const};
  throw new Error('Catálogo de logros no disponible');
 }
 const names=(schema.data.game.availableGameStats.achievements||[]).map(a=>a.name);
 if(new Set(names).size!==names.length)throw new Error('Catálogo de logros inconsistente');
 if(!names.length)return {unlocked:0,total:0,source:'stats' as const};
 try{
  const stats=statsSchema.parse(await read('GetPlayerAchievements','v1',key,steamId,appid)).playerstats;
  if(stats.steamID&&stats.steamID!==steamId)throw new Error();
  const values=new Map(stats.achievements.map(a=>[a.apiname,a.achieved]));
  if(values.size!==stats.achievements.length||values.size!==names.length||names.some(n=>!values.has(n)))throw new Error();
  return {unlocked:names.filter(n=>values.get(n)===1).length,total:names.length,source:'stats' as const};
 }catch(error){
  if(error instanceof SteamReadError&&error.status===429)throw error;
  // This endpoint lists unlocked achievements only. Require identity and a concrete array.
  try{
  const fallback=z.object({playerstats:z.object({
   steamID:z.literal(steamId),gameName:z.string().min(1),
   achievements:z.array(z.object({name:z.string().min(1),achieved:z.union([z.literal(0),z.literal(1)])})).max(20000),
  })}).safeParse(await read('GetUserStatsForGame','v2',key,steamId,appid));
  if(!fallback.success)throw new Error('Steam no proporciona los logros del jugador');
  const values=fallback.data.playerstats.achievements;
  if(new Set(values.map(a=>a.name)).size!==values.length||values.some(a=>!names.includes(a.name)))throw new Error('Logros del jugador inconsistentes');
  return {unlocked:values.filter(a=>a.achieved===1).length,total:names.length,source:'stats' as const};
  }catch(fallbackError){if(fallbackError instanceof SteamReadError&&fallbackError.status===429)throw fallbackError;return communityAchievements(steamId,appid,names);}
 }
}
export async function syncAchievements(user:string,key:string,steamId:string,force=false,retryFailed=false){
 if(retryFailed)await env.DB!.prepare("UPDATE records SET data=json_set(data,'$.achievements.nextCheckAt','1970-01-01T00:00:00.000Z') WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam' AND json_extract(data,'$.achievements.state')='unavailable'").bind(user).run();
 if(force)await env.DB!.prepare("UPDATE records SET data=json_set(data,'$.achievements.nextCheckAt','1970-01-01T00:00:00.000Z') WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam' AND json_type(data,'$.achievements')='object'").bind(user).run();
 const rows=await env.DB!.prepare("SELECT data FROM records WHERE user=? AND kind=?").bind(user,'game').all<{data:string}>();
 const games=rows.results.map(r=>entrySchema.safeParse(JSON.parse(r.data))).filter(r=>r.success).map(r=>r.data!);
 const due=games.filter(e=>e.platform==='Steam'&&e.appid&&(!e.achievements||e.achievements.steamId!==steamId||Date.parse(e.achievements.nextCheckAt)<=Date.now()||(e.achievements.state==='verified'&&e.achievements.hours!==e.hours)));
 due.sort((a,b)=>Date.parse(a.achievements?.checkedAt||'1970-01-01')-Date.parse(b.achievements?.checkedAt||'1970-01-01'));
 const batch=due.slice(0,8);let verified=0,unavailable=0,limited=0;
 const pausedUntil=limitedUntil.get(user)||0;
 if(pausedUntil>Date.now())return {checked:0,remaining:due.length,verified,unavailable,rateLimitedUntil:new Date(pausedUntil).toISOString()};
 async function check(e:Entry){
  if(limited)return;
  const old=e.achievements?.steamId===steamId?e.achievements:null;
  const now=new Date().toISOString();
  let result:NonNullable<Entry['achievements']>={steamId,state:'unavailable',unlocked:old?.unlocked||0,total:old?.total||0,checkedAt:now,nextCheckAt:new Date(Date.now()+30*60*1000).toISOString(),hours:e.hours};
  try{
   const verifiedResult=await checkAchievements(key,steamId,e.appid!);
   result={...result,...verifiedResult,state:'verified',nextCheckAt:new Date(Date.now()+6*60*60*1000).toISOString()};
   verified++;
  }catch(error){
   // A rate limit says nothing about this game: keep its previous result and pause the queue instead.
   if(error instanceof SteamReadError&&error.status===429){
    limited=Math.max(limited,Date.now()+Math.min(300,Math.max(1,error.retryAfter??120))*1000);
    limitedUntil.set(user,limited);return;
   }
   result.reason=error instanceof Error&&error.name==='Error'?error.message.slice(0,160):'No se ha podido verificar';unavailable++;
  }
  // Only merge the server-owned field; preserve notes and avoid restoring a deleted game.
  await env.DB!.prepare("UPDATE records SET data=json_set(data,'$.achievements',json(?)) WHERE user=? AND id=? AND kind='game' AND json_extract(data,'$.platform')='Steam' AND json_extract(data,'$.appid')=? AND EXISTS (SELECT 1 FROM steam_connections WHERE user=? AND steam_id=?)")
   .bind(JSON.stringify(result),user,e.id,e.appid!,user,steamId).run();
  // History: compare only two verified readings of the same account, so a first check or a
  // recovered failure never shows the whole past as "new" achievements.
  const gained=old?.state==='verified'&&result.state==='verified'?result.unlocked-old.unlocked:0;
  if(gained>0){
   const perfect=result.total>0&&result.unlocked===result.total;
   for(const kind of perfect?['achievements','perfect']:['achievements'])
    await env.DB!.prepare("INSERT INTO game_activity (user,id,game,title,kind,at,since,delta,total,source) SELECT ?,?,?,?,?,?,?,?,?,'steam' WHERE EXISTS (SELECT 1 FROM records WHERE user=? AND id=? AND kind='game')")
     .bind(user,crypto.randomUUID(),e.id,e.title,kind,now,old!.checkedAt,kind==='perfect'?result.total:gained,result.unlocked,user,e.id).run();
  }
 }
 for(let i=0;i<batch.length;i+=4)await Promise.all(batch.slice(i,i+4).map(check));
 const checked=verified+unavailable;
 return {checked,remaining:Math.max(0,due.length-checked),verified,unavailable,...(limited?{rateLimitedUntil:new Date(limited).toISOString()}:{})};
}




