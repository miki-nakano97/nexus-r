import {env} from 'cloudflare:workers';
import {z} from 'zod';
import {entrySchema, type Entry} from './model';
const statsSchema=z.object({playerstats:z.object({success:z.literal(true),steamID:z.string().optional(),achievements:z.array(z.object({apiname:z.string().min(1),achieved:z.union([z.literal(0),z.literal(1)])})).max(20000)})});
const schemaSchema=z.object({game:z.object({availableGameStats:z.object({achievements:z.array(z.object({name:z.string().min(1)})).max(20000).optional()})})});
class SteamReadError extends Error{
 constructor(public status:number,public retryAfter?:number){super(status===403?'Steam restringe estos datos':status===429?'Límite temporal de Steam':'Steam no responde');}
}
const retryAfter=(r:Response)=>Number(r.headers.get('Retry-After'))||undefined;
// Achievement log. Everything below is additive: counts and verification are computed exactly as before,
// and a missing or odd field only leaves a name, icon or date empty.
export const DETAIL_VERSION=1;
export type AchievementDetail={a:string;n:string;d:string;i:string;g:string;h:0|1;u:0|1;t:number|null};
type Meta={n:string;d:string;i:string;g:string;h:0|1};
type Times=Map<string,{t:number|null;n?:string;d?:string}>;
const iconPattern=/^https:\/\/([a-z0-9-]+\.)*(steamstatic\.com|akamaihd\.net|steampowered\.com|steamcommunity\.com)\/[^\s"'<>]{1,400}$/i;
const iconUrl=(v:unknown)=>typeof v==='string'&&iconPattern.test(v)?v:'';
const text=(v:unknown,max:number)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,max):'';
const object=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const unix=(v:unknown)=>{const t=Number(v);return Number.isInteger(t)&&t>0&&t<4102444800?t:null;};
/** Names, descriptions, icons and the hidden flag from GetSchemaForGame. Never throws. */
export function schemaMeta(raw:unknown){
 const meta=new Map<string,Meta>();
 const list=object(object(object(raw)?.game)?.availableGameStats)?.achievements;
 if(Array.isArray(list))for(const item of list){const a=object(item);if(!a||typeof a.name!=='string')continue;meta.set(a.name,{n:text(a.displayName,200),d:text(a.description,600),i:iconUrl(a.icon),g:iconUrl(a.icongray),h:Number(a.hidden)===1?1:0});}
 return meta;
}
/** Unlock times (Unix seconds) and localized texts from GetPlayerAchievements. Never throws. */
export function playerTimes(raw:unknown):Times{
 const times:Times=new Map();
 const list=object(object(raw)?.playerstats)?.achievements;
 if(Array.isArray(list))for(const item of list){const a=object(item);if(!a||typeof a.apiname!=='string')continue;times.set(a.apiname,{t:unix(a.unlocktime),n:text(a.name,200),d:text(a.description,600)});}
 return times;
}
export function achievementDetail(names:string[],meta:Map<string,Meta>,achieved:(name:string)=>boolean,times:Times=new Map()):AchievementDetail[]{
 return names.map(name=>{const m=meta.get(name),p=times.get(name),u=achieved(name);return {a:name.slice(0,200),n:m?.n||p?.n||name.slice(0,200),d:p?.d||m?.d||'',i:m?.i||'',g:m?.g||'',h:m?.h||0,u:u?1:0,t:u?p?.t??null:null};});
}
/** Share of all players who have each achievement. Keyless and optional: any failure just means "unknown". */
async function globalRarity(appid:number){
 try{
  const url=new URL('https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/');
  url.search=new URLSearchParams({gameid:String(appid)}).toString();
  const r=await fetch(url,{signal:AbortSignal.timeout(5000)});
  if(!r.ok)return null;
  const parsed=z.object({achievementpercentages:z.object({achievements:z.array(z.object({name:z.string().min(1),percent:z.union([z.number(),z.string()])})).max(20000)})}).safeParse(await r.json());
  if(!parsed.success)return null;
  const map=new Map<string,number>();
  for(const a of parsed.data.achievementpercentages.achievements){const p=Number(a.percent);if(Number.isFinite(p)&&p>=0&&p<=100)map.set(a.name.toLowerCase(),Math.round(p*100)/100);}
  return map.size?map:null;
 }catch{return null;}
}
const upsertDetail="INSERT INTO steam_achievements (user,steam_id,appid,apiname,name,description,icon,icon_gray,hidden,achieved,unlocktime,percent,updated) SELECT ?,?,?,json_extract(value,'$.a'),json_extract(value,'$.n'),json_extract(value,'$.d'),json_extract(value,'$.i'),json_extract(value,'$.g'),json_extract(value,'$.h'),json_extract(value,'$.u'),json_extract(value,'$.t'),json_extract(value,'$.p'),? FROM json_each(?) WHERE EXISTS (SELECT 1 FROM steam_connections WHERE user=? AND steam_id=?) ON CONFLICT(user,steam_id,appid,apiname) DO UPDATE SET name=excluded.name,description=excluded.description,icon=excluded.icon,icon_gray=excluded.icon_gray,hidden=excluded.hidden,achieved=excluded.achieved,unlocktime=CASE WHEN excluded.achieved=1 THEN COALESCE(excluded.unlocktime,steam_achievements.unlocktime) ELSE NULL END,percent=COALESCE(excluded.percent,steam_achievements.percent),updated=excluded.updated";
/** Replaces one game's rows: achievements Steam no longer lists go away; a known date or rarity is kept when the new read lacks it. */
async function saveDetail(user:string,steamId:string,appid:number,detail:AchievementDetail[],rarity:Map<string,number>|null){
 const now=new Date().toISOString();
 const rows=detail.map(d=>({...d,p:rarity?.get(d.a.toLowerCase())??null}));
 const statements=[env.DB!.prepare('DELETE FROM steam_achievements WHERE user=? AND steam_id=? AND appid=? AND apiname NOT IN (SELECT value FROM json_each(?))').bind(user,steamId,appid,JSON.stringify(rows.map(r=>r.a)))];
 for(let i=0;i<rows.length;i+=400)statements.push(env.DB!.prepare(upsertDetail).bind(user,steamId,appid,now,JSON.stringify(rows.slice(i,i+400)),user,steamId));
 await env.DB!.batch(statements);
}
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
async function communityAchievements(steamId:string,appid:number,names:string[],meta:Map<string,Meta>){
 const url=new URL('https://steamcommunity.com/profiles/'+steamId+'/stats/'+appid+'/?xml=1');
 const r=await fetch(url,{signal:AbortSignal.timeout(5000)});
 if(r.status===429)throw new SteamReadError(429,retryAfter(r));
 if(!r.ok)throw new Error('Steam Community no disponible');
 const xml=await r.text();
 if(xml.length>8*1024*1024||!xml.trimEnd().endsWith('</playerstats>')||!xml.includes('<privacyState>public</privacyState>')||!xml.includes('<steamID64>'+steamId+'</steamID64>')||!xml.includes('https://steamcommunity.com/app/'+appid+']]></gameLink>'))throw new Error('Steam no proporciona los logros del jugador');
 const matches=[...xml.matchAll(/<achievement closed="([01])">([\s\S]*?)<\/achievement>/g)];
 const values=new Map(matches.map(m=>[m[2].match(/<apiname><!\[CDATA\[([\s\S]*?)\]\]><\/apiname>/)?.[1]?.toLowerCase(),m[1]]));
 const stamps=new Map(matches.map(m=>[m[2].match(/<apiname><!\[CDATA\[([\s\S]*?)\]\]><\/apiname>/)?.[1]?.toLowerCase(),unix(m[2].match(/<unlockTimestamp>(\d+)<\/unlockTimestamp>/)?.[1])]));
 const canonical=names.map(n=>n.toLowerCase());
 if(new Set(canonical).size!==names.length||values.size!==matches.length||values.size!==names.length||canonical.some(n=>!values.has(n)))throw new Error('Respuesta de Steam Community incompleta');
 return {unlocked:canonical.filter(n=>values.get(n)==='1').length,total:names.length,source:'community' as const,detail:achievementDetail(names,meta,n=>values.get(n.toLowerCase())==='1',new Map(names.map(n=>[n,{t:stamps.get(n.toLowerCase())??null}])))};
}
async function checkAchievements(key:string,steamId:string,appid:number){
 const raw=await read('GetSchemaForGame','v2',key,steamId,appid);
 const schema=schemaSchema.safeParse(raw);
 if(!schema.success){
  // An empty/absent stats catalogue alone is not proof of zero achievements.
  const emptyCatalogue=z.object({game:z.object({availableGameStats:z.undefined().optional()})}).safeParse(raw);
  if(emptyCatalogue.success&&await storeConfirmsNoAchievements(appid))return {unlocked:0,total:0,source:'store' as const,detail:[] as AchievementDetail[]};
  throw new Error('Catálogo de logros no disponible');
 }
 const names=(schema.data.game.availableGameStats.achievements||[]).map(a=>a.name);
 if(new Set(names).size!==names.length)throw new Error('Catálogo de logros inconsistente');
 const meta=schemaMeta(raw);
 if(!names.length)return {unlocked:0,total:0,source:'stats' as const,detail:[] as AchievementDetail[]};
 try{
  const playerRaw=await read('GetPlayerAchievements','v1',key,steamId,appid);
  const stats=statsSchema.parse(playerRaw).playerstats;
  if(stats.steamID&&stats.steamID!==steamId)throw new Error();
  const values=new Map(stats.achievements.map(a=>[a.apiname,a.achieved]));
  if(values.size!==stats.achievements.length||values.size!==names.length||names.some(n=>!values.has(n)))throw new Error();
  return {unlocked:names.filter(n=>values.get(n)===1).length,total:names.length,source:'stats' as const,detail:achievementDetail(names,meta,n=>values.get(n)===1,playerTimes(playerRaw))};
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
  const got=new Set(values.filter(a=>a.achieved===1).map(a=>a.name));
  return {unlocked:got.size,total:names.length,source:'stats' as const,detail:achievementDetail(names,meta,n=>got.has(n))};
  }catch(fallbackError){if(fallbackError instanceof SteamReadError&&fallbackError.status===429)throw fallbackError;return communityAchievements(steamId,appid,names,meta);}
 }
}
export async function syncAchievements(user:string,key:string,steamId:string,force=false,retryFailed=false){
 if(retryFailed)await env.DB!.prepare("UPDATE records SET data=json_set(data,'$.achievements.nextCheckAt','1970-01-01T00:00:00.000Z') WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam' AND json_extract(data,'$.achievements.state')='unavailable'").bind(user).run();
 if(force)await env.DB!.prepare("UPDATE records SET data=json_set(data,'$.achievements.nextCheckAt','1970-01-01T00:00:00.000Z') WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam' AND json_type(data,'$.achievements')='object'").bind(user).run();
 const rows=await env.DB!.prepare("SELECT data FROM records WHERE user=? AND kind=?").bind(user,'game').all<{data:string}>();
 const games=rows.results.map(r=>entrySchema.safeParse(JSON.parse(r.data))).filter(r=>r.success).map(r=>r.data!);
 const due=games.filter(e=>e.platform==='Steam'&&e.appid&&(!e.achievements||e.achievements.steamId!==steamId||Date.parse(e.achievements.nextCheckAt)<=Date.now()||(e.achievements.state==='verified'&&e.achievements.hours!==e.hours)||(e.achievements.state==='verified'&&e.achievements.total>0&&e.achievements.detail!==DETAIL_VERSION)));
 due.sort((a,b)=>Date.parse(a.achievements?.checkedAt||'1970-01-01')-Date.parse(b.achievements?.checkedAt||'1970-01-01'));
 const batch=due.slice(0,8);let verified=0,unavailable=0,limited=0;
 const pausedUntil=limitedUntil.get(user)||0;
 if(pausedUntil>Date.now())return {checked:0,remaining:due.length,verified,unavailable,rateLimitedUntil:new Date(pausedUntil).toISOString()};
 async function check(e:Entry){
  if(limited)return;
  const old=e.achievements?.steamId===steamId?e.achievements:null;
  const now=new Date().toISOString();
  let result:NonNullable<Entry['achievements']>={steamId,state:'unavailable',unlocked:old?.unlocked||0,total:old?.total||0,checkedAt:now,nextCheckAt:new Date(Date.now()+30*60*1000).toISOString(),hours:e.hours};
  let log:{detail:AchievementDetail[];rarity:Map<string,number>|null}|null=null;
  try{
   const {detail,...counts}=await checkAchievements(key,steamId,e.appid!);
   result={...result,...counts,state:'verified',nextCheckAt:new Date(Date.now()+6*60*60*1000).toISOString(),detail:DETAIL_VERSION,...(old?.rarityAt?{rarityAt:old.rarityAt}:{})};
   verified++;
   // Global rarity changes slowly: refresh it once a week per game.
   let rarity:Map<string,number>|null=null;
   if(detail.length&&(!old?.rarityAt||Date.now()-Date.parse(old.rarityAt)>7*86400000)){rarity=await globalRarity(e.appid!);if(rarity)result.rarityAt=now;}
   log={detail,rarity};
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
  // The log is a cache of Steam: a failed write is retried at the next review and never blocks the queue.
  if(log)try{await saveDetail(user,steamId,e.appid!,log.detail,log.rarity);}catch(error){console.error('NEXUS-R: no se pudo guardar el detalle de logros de',e.appid,error);}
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




