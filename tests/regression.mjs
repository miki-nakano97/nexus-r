import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(root,'package.json'));
const {build}=require('esbuild');
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE records (id TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(user,id))');
db.exec('CREATE TABLE steam_connections (user TEXT PRIMARY KEY,steam_id TEXT NOT NULL,encrypted_key TEXT NOT NULL,last_sync TEXT,last_attempt TEXT)');
db.exec((await import('node:fs')).readFileSync(path.join(root,'drizzle','0003_activity.sql'),'utf8'));
db.exec((await import('node:fs')).readFileSync(path.join(root,'drizzle','0004_achievements.sql'),'utf8'));
db.exec((await import('node:fs')).readFileSync(path.join(root,'drizzle','0005_writing.sql'),'utf8'));
db.exec((await import('node:fs')).readFileSync(path.join(root,'drizzle','0006_cloud.sql'),'utf8'));
const objects=new Map();let batchQueue=Promise.resolve();
globalThis.testUser='test-miki';
globalThis.testEnv={
 NEXUS_SECRET: 'ab'.repeat(32),
 DB:{
  prepare(sql){return {bind(...values){return {async first(){return db.prepare(sql).get(...values)??null},async run(){return db.prepare(sql).run(...values)},async all(){return {results:db.prepare(sql).all(...values)}}}},async all(){return {results:db.prepare(sql).all()}}};},
  // D1 runs each batch atomically; concurrent batches (four achievement checks at once) are serialized here too.
  batch(statements){const run=batchQueue.then(async()=>{db.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}});batchQueue=run.catch(()=>{});return run;}
 },
 BUCKET:{
  async put(key,bytes,meta){objects.set(key,{key,body:bytes,size:bytes.length,httpEtag:'"etag-test"',uploaded:new Date(),...meta});},
  async head(key){return objects.get(key)||null;},
  async get(key,options){const o=objects.get(key);if(!o)return null;return {...o,body:options?.range?o.body.slice(options.range.offset,options.range.offset+options.range.length):o.body};},
  async delete(key){objects.delete(key);},
  async list({prefix='',cursor}={}){const all=[...objects.values()].filter(o=>o.key?.startsWith(prefix)).sort((a,b)=>a.key.localeCompare(b.key));const start=Number(cursor||0),page=all.slice(start,start+2);return {objects:page,truncated:start+2<all.length,cursor:String(start+2)};}
 }
};
const out=path.join(root,'.sites-runtime','audit-tests');await mkdir(out,{recursive:true});
const plugin={name:'test-boundaries',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));
 b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.testEnv':'export async function getChatGPTUser(){return globalThis.testUser?{userId:globalThis.testUser}:null}',loader:'js'}));
}};
for(const name of ['game-shelves','me','entries','files','steam','health','steam-art','activity','files/orphans','achievements','chapters'])await build({entryPoints:[path.join(root,'app/api',name,'route.ts')],outfile:path.join(out,name+'.mjs'),bundle:true,platform:'node',format:'esm',plugins:[plugin],logLevel:'silent'});
const mod=async name=>import(pathToFileURL(path.join(out,name+'.mjs')).href+'?audit='+Date.now());
const entries=await mod('entries'),files=await mod('files'),steam=await mod('steam'),health=await mod('health'),art=await mod('steam-art'),activityRoute=await mod('activity');
const activity=async(query='')=>(await (await activityRoute.GET(req('/api/activity'+query))).json());
const orphans=await mod('files/orphans');
const achievementsApi=await mod('achievements');
const chaptersApi=await mod('chapters');
const req=(url,method='GET',body,headers={})=>new Request('https://nexus.test'+url,{method,headers:{...(method==='GET'||method==='HEAD'?{}:{origin:'https://nexus.test','content-type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
const list=async()=> (await (await entries.GET(req('/api/entries'))).json()).entries;
const save=entry=>entries.POST(req('/api/entries','POST',entry));
const sample={id:'anime-audit',kind:'anime',title:'  Serie española 日本語  ',seasons:[{name:' T1 ',watched:3,total:12,status:'En curso'},{name:'T2',watched:0,total:24,status:'Pendiente'}]};
const pdf=new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n');
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=','base64'));
async function upload(bytes,name='test.pdf',purpose='pdf'){
 const form=new FormData();form.append('file',new File([bytes],name));form.append('purpose',purpose);
 return files.POST(new Request('https://nexus.test/api/files',{method:'POST',headers:{origin:'https://nexus.test'},body:form}));
}
const tests=[];const test=(name,fn)=>tests.push([name,fn]);let pdfUrl,pngUrl;
test('health checks schema',async()=>assert.equal((await health.GET()).status,200));
test('all endpoints require identity',async()=>{globalThis.testUser=null;for(const endpoint of [entries.GET,entries.POST,entries.DELETE,files.GET,files.POST,files.DELETE,steam.POST])assert.equal((await endpoint(req('/api/entries'))).status,401);globalThis.testUser='test-miki';});
test('cross-origin and missing origin reject mutations',async()=>{assert.equal((await entries.POST(req('/api/entries','POST',sample,{origin:'https://other.test'}))).status,403);assert.equal((await entries.POST(new Request('https://nexus.test/api/entries',{method:'POST'}))).status,403);});
test('malformed JSON is 400, wrong content type is 415',async()=>{assert.equal((await entries.POST(new Request('https://nexus.test/api/entries',{method:'POST',headers:{origin:'https://nexus.test','content-type':'application/json'},body:'{broken'}))).status,400);assert.equal((await entries.POST(req('/api/entries','POST',sample,{'content-type':'text/plain'}))).status,415);});
test('JSON size bound without Content-Length',async()=>assert.equal((await entries.POST(req('/api/entries','POST',{text:'a'.repeat(2000001)}))).status,413));
test('create and preserve grouped seasons + Unicode',async()=>{assert.equal((await save(sample)).status,200);const e=(await list())[0];assert.equal(e.seasons.length,2);assert.equal(e.title,'Serie española 日本語');assert.equal(e.seasons[0].name,'T1');});
test('update does not duplicate',async()=>{assert.equal((await save({...sample,title:'Editado',rating:8.5})).status,200);assert.equal((await list()).length,1);assert.equal((await list())[0].rating,8.5);});
test('invalid counts and blank titles are rejected',async()=>{for(const e of [{...sample,title:'  '},{...sample,rating:11},{...sample,hours:-1},{...sample,seasons:[{name:'T1',watched:13,total:12,status:'En curso'}]},{...sample,seasons:[{name:' ',watched:0,total:1,status:'Pendiente'}]}])assert.equal((await save(e)).status,400);});
test('reject malformed image URLs and unsafe schemes',async()=>{for(const cover of ['javascript:alert(1)','data:text/html,hi','https://','https://user:password@example.com/a','/api/files?key=x&key=y'])assert.equal((await save({...sample,cover})).status,400);});
test('game platform is required',async()=>assert.equal((await save({id:'manual',kind:'game',title:'Juego'})).status,400));
test('user cannot read or delete another user record',async()=>{globalThis.testUser='other';assert.equal((await list()).length,0);await entries.DELETE(req('/api/entries?id=anime-audit','DELETE'));globalThis.testUser='test-miki';assert.equal((await list()).length,1);});
test('identical IDs are isolated per user',async()=>{globalThis.testUser='other';await save({...sample,title:'Other'});globalThis.testUser='test-miki';assert.equal((await list())[0].title,'Editado');});
test('upload and read PDF',async()=>{const r=await upload(pdf);assert.equal(r.status,200);pdfUrl=(await r.json()).url;const read=await files.GET(req(pdfUrl));assert.equal(read.status,200);assert.equal(read.headers.get('content-type'),'application/pdf');assert.deepEqual(new Uint8Array(await read.arrayBuffer()),pdf);});
test('image detected from bytes, not name/MIME',async()=>{const r=await upload(png,'renamed.bin','image');assert.equal(r.status,200);pngUrl=(await r.json()).url;assert.equal((await files.GET(req(pngUrl))).headers.get('content-type'),'image/png');});
test('reject empty, truncated, disguised and wrong-purpose uploads',async()=>{for(const bytes of [new Uint8Array(),new TextEncoder().encode('%PDF'),new TextEncoder().encode('<script>alert(1)</script>')])assert.equal((await upload(bytes)).status,400);assert.equal((await upload(pdf,'fake.png','image')).status,400);assert.equal((await upload(png,'fake.pdf','pdf')).status,400);});
test('multipart body size bounded before parse',async()=>assert.equal((await files.POST(new Request('https://nexus.test/api/files',{method:'POST',headers:{origin:'https://nexus.test','content-type':'multipart/form-data; boundary=a','content-length':String(22*1024*1024)},body:'x'}))).status,413));
test('reject missing, foreign and wrong-type attachments',async()=>{assert.equal((await save({...sample,cover:'/api/files?key=test-miki%2Fmissing'})).status,400);assert.equal((await save({...sample,cover:pdfUrl})).status,400);globalThis.testUser='other';assert.equal((await save({...sample,cover:pngUrl})).status,400);assert.equal((await files.GET(req(pdfUrl))).status,404);assert.equal((await files.DELETE(req(pdfUrl,'DELETE'))).status,404);globalThis.testUser='test-miki';});
test('save story with PDF, cover and character image',async()=>assert.equal((await save({id:'story-audit',kind:'story',title:'Historia',pdf:pdfUrl,cover:pngUrl,characters:[{name:' Heroe ',description:'Texto',image:pngUrl}]})).status,200));
test('transformations persist within one character and protect their images',async()=>{
 const uploaded=await upload(png,'form.png','image');assert.equal(uploaded.status,200);const image=(await uploaded.json()).url;
 const value={id:'story-forms',kind:'story',title:'Formas',characters:[{name:'Heroe',description:'Base',image:'',transformations:[{name:'Forma astral',description:'Nueva apariencia',image,abilities:'Volar',trigger:'Al anochecer'}]}]};
 assert.equal((await save(value)).status,200);const stored=(await list()).find(x=>x.id===value.id);assert.equal(stored.characters.length,1);assert.deepEqual(stored.characters[0].transformations,value.characters[0].transformations);
 assert.equal((await files.DELETE(req(image,'DELETE'))).status,409);
 for(const bad of [{image:pdfUrl},{image:'/api/files?key=other%2Fmissing'},{name:''},{image:'javascript:alert(1)'}])assert.equal((await save({...value,characters:[{...value.characters[0],transformations:[{...value.characters[0].transformations[0],...bad}]}]})).status,400);
 assert.equal((await save({...value,characters:[{...value.characters[0],transformations:[]}]})).status,200);
 assert.equal((await files.DELETE(req(image,'DELETE'))).status,200);
 assert.equal((await list()).find(x=>x.id===value.id).characters[0].description,'Base');
});
test('antagonists keep their profile and transformations when changing section',async()=>{
 const value={id:'antagonist-test',kind:'story',title:'Historia antagonistas',characters:[{name:'Rival',role:'antagonist',description:'Motivaciones',image:'',transformations:[{name:'Forma final',image:'',description:'Cambio',abilities:'Poder',trigger:'Condición'}]}]};
 assert.equal((await save(value)).status,200);
 let c=(await list()).find(x=>x.id===value.id).characters[0];assert.equal(c.role,'antagonist');assert.equal(c.transformations[0].name,'Forma final');
 assert.equal((await save({...value,characters:[{...c,role:'character'}]})).status,200);
 const after=(await list()).find(x=>x.id===value.id).characters[0];assert.deepEqual(after,{...c,role:'character'});
 assert.equal((await save({...value,characters:[{...c,role:'invalid'}]})).status,400);
});
test('referenced file cannot be deleted',async()=>assert.equal((await files.DELETE(req(pdfUrl,'DELETE'))).status,409));
test('PDF byte ranges: fixed, open and suffix',async()=>{for(const [range,expected] of [['bytes=0-4',pdf.slice(0,5)],['bytes=5-',pdf.slice(5)],['bytes=-5',pdf.slice(-5)]]){const r=await files.GET(req(pdfUrl,'GET',undefined,{range}));assert.equal(r.status,206);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),expected);}});
test('invalid PDF ranges return 416; HEAD no body',async()=>{for(const range of ['bytes=9999-','bytes=-0','bytes=4-2','bytes=0-1,4-5'])assert.equal((await files.GET(req(pdfUrl,'GET',undefined,{range}))).status,416);const r=await files.HEAD(req(pdfUrl,'HEAD'));assert.equal(r.headers.get('content-length'),String(pdf.length));assert.equal(await r.text(),'');});
test('If-Range mismatch returns full document',async()=>assert.equal((await files.GET(req(pdfUrl,'GET',undefined,{range:'bytes=0-4','if-range':'"old"'}))).status,200));
test('invalid Steam credentials rejected before network',async()=>assert.equal((await steam.POST(req('/api/steam','POST',{key:'bad',steamId:'123'}))).status,400));
const realFetch=globalThis.fetch;const steamReq=()=>req('/api/steam','POST',{key:'a'.repeat(32),steamId:'76561199213316247'});
test('Steam empty library succeeds without deleting existing entries',async()=>{globalThis.fetch=async()=>Response.json({response:{game_count:0}});const before=(await list()).length;const r=await steam.POST(steamReq());assert.equal(r.status,200);assert.equal((await r.json()).count,0);assert.equal((await list()).length,before);});
test('Steam private library distinguished from empty',async()=>{globalThis.fetch=async()=>Response.json({response:{}});assert.equal((await steam.POST(steamReq())).status,422);});
test('Steam invalid schema or partial data never writes',async()=>{for(const payload of [{response:{games:[{appid:-1}]}},{response:{game_count:2,games:[{appid:10,name:'X'}]}}]){globalThis.fetch=async()=>Response.json(payload);assert.equal((await steam.POST(steamReq())).status,502);}});
test('Steam rate limit and network failure reported',async()=>{globalThis.fetch=async()=>new Response('',{status:429});assert.equal((await steam.POST(steamReq())).status,429);globalThis.fetch=async()=>{throw new Error('network secret should not leak')};const r=await steam.POST(steamReq());assert.equal(r.status,502);assert.ok(!(await r.text()).includes('secret'));});
test('Steam import deduplicates and converts hours',async()=>{globalThis.fetch=async()=>Response.json({response:{games:[{appid:123,name:'Steam game',playtime_forever:120},{appid:123,name:'Steam game',playtime_forever:120}]}});const r=await steam.POST(steamReq());assert.equal((await r.json()).count,1);assert.equal((await list()).find(x=>x.id==='steam-123').hours,2);});
test('Steam reimport preserves user notes, status, score and custom cover',async()=>{const game=(await list()).find(x=>x.id==='steam-123');await save({...game,cover:pngUrl,rating:9,synopsis:'Mi nota',status:'Completado'});await steam.POST(steamReq());const after=(await list()).find(x=>x.id===game.id);assert.equal(after.rating,9);assert.equal(after.synopsis,'Mi nota');assert.equal(after.cover,pngUrl);assert.equal(after.status,'Completado');});
test('Steam sync preserves notes edited while the import is in flight',async()=>{const batch=globalThis.testEnv.DB.batch;let interleaved=false;globalThis.testEnv.DB.batch=async statements=>{if(!interleaved){interleaved=true;const current=(await list()).find(x=>x.id==='steam-123');await save({...current,synopsis:'Edición concurrente',rating:7.5});}return batch(statements);};try{await steam.POST(steamReq());const game=(await list()).find(x=>x.id==='steam-123');assert.equal(game.synopsis,'Edición concurrente');assert.equal(game.rating,7.5);}finally{globalThis.testEnv.DB.batch=batch;}});
test('one minute of Steam playtime is never rounded down to unplayed',async()=>{const previousFetch=globalThis.fetch;try{globalThis.fetch=async()=>Response.json({response:{game_count:1,games:[{appid:123,name:'Steam game',playtime_forever:1}]}});await steam.POST(steamReq());assert.equal((await list()).find(x=>x.id==='steam-123').hours,1/60);}finally{globalThis.fetch=previousFetch;}});
test('Steam reimport only bumps updated when the game changed',async()=>{const previousFetch=globalThis.fetch;const stamp=()=>db.prepare('SELECT updated FROM records WHERE user=? AND id=?').get('test-miki','steam-123').updated;const library=minutes=>async()=>Response.json({response:{game_count:1,games:[{appid:123,name:'Steam game',playtime_forever:minutes}]}});try{globalThis.fetch=library(1);await steam.POST(steamReq());db.prepare('UPDATE records SET updated=? WHERE user=? AND id=?').run('2000-01-01T00:00:00.000Z','test-miki','steam-123');await steam.POST(steamReq());assert.equal(stamp(),'2000-01-01T00:00:00.000Z');globalThis.fetch=library(61);await steam.POST(steamReq());assert.notEqual(stamp(),'2000-01-01T00:00:00.000Z');assert.equal((await list()).find(x=>x.id==='steam-123').hours,61/60);globalThis.fetch=library(1);await steam.POST(steamReq());}finally{globalThis.fetch=previousFetch;}});
test('Steam playtime gains between syncs of the same account become history',async()=>{
 const previousFetch=globalThis.fetch;const library=minutes=>async()=>Response.json({response:{game_count:1,games:[{appid:123,name:'Steam game',playtime_forever:minutes}]}});
 const count=async()=>(await activity()).games.filter(e=>e.game==='steam-123'&&e.kind==='playtime').length;
 try{
  globalThis.fetch=library(60);await steam.POST(steamReq());const before=await count();
  globalThis.fetch=library(60);await steam.POST(steamReq());assert.equal(await count(),before,'no playtime, no event');
  globalThis.fetch=library(150);await steam.POST(steamReq());
  const events=(await activity()).games.filter(e=>e.game==='steam-123'&&e.kind==='playtime');assert.equal(events.length,before+1);
  assert.equal(events[0].delta,1.5);assert.equal(events[0].total,2.5);assert.equal(events[0].source,'steam');assert.equal(events[0].title,'Steam game');
  globalThis.fetch=library(90);await steam.POST(steamReq());assert.equal(await count(),before+1,'a lower Steam total is not negative playtime');
  globalThis.fetch=library(1);await steam.POST(steamReq());
 }finally{globalThis.fetch=previousFetch;}
});
test('manual playtime counts for PlayStation but never for Steam hours edited by hand',async()=>{
 const ps={id:'ps-history',kind:'game',title:'Juego PS',platform:'PlayStation',hours:2};
 await save(ps);await save({...ps,hours:2});await save({...ps,hours:5.5});
 const manual=(await activity()).games.filter(e=>e.game==='ps-history');assert.equal(manual.length,1);assert.equal(manual[0].delta,3.5);assert.equal(manual[0].source,'manual');
 const steamGame=(await list()).find(x=>x.id==='steam-123');await save({...steamGame,hours:steamGame.hours+10});
 assert.equal((await activity()).games.filter(e=>e.game==='steam-123'&&e.source==='manual').length,0);
 await save(steamGame);await entries.DELETE(req('/api/entries?id=ps-history','DELETE'));
 assert.equal((await activity()).games.filter(e=>e.game==='ps-history').length,1,'history keeps deleted games with their title');
});
test('activity endpoint requires identity, validates parameters and isolates users',async()=>{
 globalThis.testUser=null;assert.equal((await activityRoute.GET(req('/api/activity'))).status,401);
 globalThis.testUser='other';assert.equal((await activity()).games.length,0);globalThis.testUser='test-miki';
 assert.equal((await activityRoute.GET(req('/api/activity?since=nope'))).status,400);
 assert.equal((await activityRoute.GET(req('/api/activity?limit=0'))).status,400);
 assert.equal((await activity('?since=2999-01-01')).games.length,0);
 assert.ok(Array.isArray((await activity()).stories));
});
test('Steam key is encrypted and status never returns secrets',async()=>{const row=db.prepare('SELECT * FROM steam_connections WHERE user=?').get('test-miki');assert.ok(row.encrypted_key.startsWith('v1.'));assert.ok(!row.encrypted_key.includes('a'.repeat(32)));const r=await steam.GET(req('/api/steam'));const text=await r.text();assert.ok(!text.includes(row.encrypted_key));assert.ok(!text.includes('a'.repeat(32)));assert.equal(JSON.parse(text).configured,true);});
test('saved key is reused without sending it again',async()=>{globalThis.fetch=async url=>{assert.equal(new URL(url).searchParams.get('key'),'a'.repeat(32));return Response.json({response:{game_count:0}});};assert.equal((await steam.POST(req('/api/steam','POST',{}))).status,200);});
test('automatic sync respects 15 minute cooldown',async()=>{globalThis.fetch=async()=>{throw new Error('must not call Steam')};const r=await steam.POST(req('/api/steam','POST',{auto:true}));assert.equal(r.status,200);assert.equal((await r.json()).skipped,true);});
test('saved connection is isolated per user',async()=>{globalThis.testUser='other';assert.equal((await (await steam.GET(req('/api/steam'))).json()).configured,false);assert.equal((await steam.POST(req('/api/steam','POST',{}))).status,428);await steam.DELETE(req('/api/steam','DELETE'));globalThis.testUser='test-miki';assert.equal((await (await steam.GET(req('/api/steam'))).json()).configured,true);});
test('rejected replacement preserves the previous key',async()=>{const before=db.prepare('SELECT encrypted_key FROM steam_connections WHERE user=?').get('test-miki').encrypted_key;globalThis.fetch=async()=>new Response('',{status:403});assert.equal((await steam.POST(req('/api/steam','POST',{key:'b'.repeat(32),steamId:'76561199213316247'}))).status,502);assert.equal(db.prepare('SELECT encrypted_key FROM steam_connections WHERE user=?').get('test-miki').encrypted_key,before);});
test('encrypted key cannot be reused under another Steam account',async()=>{db.prepare('UPDATE steam_connections SET steam_id=? WHERE user=?').run('76561199213316248','test-miki');assert.equal((await steam.POST(req('/api/steam','POST',{}))).status,503);db.prepare('UPDATE steam_connections SET steam_id=? WHERE user=?').run('76561199213316247','test-miki');});

const achievementReq=(force=false)=>req('/api/steam','POST',{achievements:true,force});
const mockAchievements=(names=['A','B'],values=[1,1])=>{globalThis.fetch=async url=>new URL(url).pathname.includes('GetSchemaForGame')?Response.json({game:{availableGameStats:{achievements:names.map(name=>({name}))}}}):Response.json({playerstats:{success:true,steamID:'76561199213316247',achievements:values.map((achieved,i)=>({apiname:names[i],achieved}))}});};
test('achievement sync verifies all unlocked achievements',async()=>{mockAchievements();const r=await steam.POST(achievementReq());assert.equal(r.status,200);assert.equal((await r.json()).verified,1);const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.total,2);assert.equal(a.unlocked,2);});
test('fresh achievement cache avoids network calls',async()=>{globalThis.fetch=async()=>{throw new Error('unexpected network')};const r=await steam.POST(achievementReq());assert.equal((await r.json()).checked,0);});
test('stale editor cannot overwrite verified achievements',async()=>{const game=(await list()).find(x=>x.id==='steam-123');const r=await save({...game,synopsis:'Nota protegida',achievements:{...game.achievements,unlocked:0}});assert.equal((await r.json()).entry.achievements.unlocked,2);assert.equal((await list()).find(x=>x.id===game.id).synopsis,'Nota protegida');});
test('new manual game cannot forge Steam verification',async()=>{const game=(await list()).find(x=>x.id==='steam-123');await save({...game,id:'fake-steam',appid:999});assert.ok(!(await list()).find(x=>x.id==='fake-steam').achievements);await entries.DELETE(req('/api/entries?id=fake-steam','DELETE'));});
test('new locked achievements revoke 100 percent without changing manual status',async()=>{mockAchievements(['A','B','C'],[1,1,0]);await steam.POST(achievementReq(true));const game=(await list()).find(x=>x.id==='steam-123');assert.equal(game.achievements.total,3);assert.equal(game.achievements.unlocked,2);assert.equal(game.status,'Completado');});
test('no achievements is verified zero and never perfect',async()=>{mockAchievements([],[]);await steam.POST(achievementReq(true));const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.total,0);});
test('incomplete achievement response is unavailable',async()=>{mockAchievements(['A','B'],[1]);await steam.POST(achievementReq(true));assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,'unavailable');});
test('network failures preserve counts but invalidate verification and back off',async()=>{mockAchievements();await steam.POST(achievementReq(true));globalThis.fetch=async()=>{throw new Error('secret-key')};const r=await steam.POST(achievementReq(true));assert.equal((await r.json()).unavailable,1);const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.unlocked,2);assert.equal(a.state,'unavailable');assert.equal((await (await steam.POST(achievementReq())).json()).checked,0);});
test('changed playtime triggers achievement refresh',async()=>{mockAchievements();await steam.POST(achievementReq(true));const game=(await list()).find(x=>x.id==='steam-123');await save({...game,hours:game.hours+1});assert.equal((await (await steam.POST(achievementReq())).json()).checked,1);});
test('private player stats are not mistaken for no achievements',async()=>{globalThis.fetch=async url=>new URL(url).pathname.includes('GetSchemaForGame')?Response.json({game:{availableGameStats:{achievements:[{name:'A'}]}}}):Response.json({playerstats:{success:false,error:'private'}});await steam.POST(achievementReq(true));assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,'unavailable');});
test('achievement queue is bounded and resumes from persisted state',async()=>{const game=(await list()).find(x=>x.id==='steam-123');for(let i=0;i<10;i++)await save({...game,id:'queue-'+i,appid:1000+i});mockAchievements();const first=await (await steam.POST(achievementReq(true))).json();assert.equal(first.checked,8);assert.equal(first.remaining,3);const second=await (await steam.POST(achievementReq())).json();assert.equal(second.checked,3);assert.equal(second.remaining,0);for(let i=0;i<10;i++)await entries.DELETE(req('/api/entries?id=queue-'+i,'DELETE'));});

const storeResponse=(data)=>Response.json({'123':{success:true,data:{steam_appid:123,name:'Game',...data}}});
test('empty catalogue corroborated by the matching store entry is resolved without achievements',async()=>{globalThis.fetch=async url=>new URL(url).hostname==='store.steampowered.com'?storeResponse({}):Response.json({game:{}});await steam.POST(achievementReq(true));const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.total,0);assert.equal(a.source,'store');});
test('missing catalogue is not zero when the store advertises achievements or redirects app',async()=>{for(const data of [{achievements:{total:5}},{categories:[{id:22}]},{steam_appid:456}]){globalThis.fetch=async url=>new URL(url).hostname==='store.steampowered.com'?storeResponse(data):Response.json({game:{}});await steam.POST(achievementReq(true));assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,'unavailable');}});
test('transient schema failures are retried',async()=>{let calls=0;globalThis.fetch=async()=>++calls===1?new Response('',{status:503}):Response.json({game:{availableGameStats:{achievements:[]}}});await steam.POST(achievementReq(true));assert.equal(calls,2);assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,'verified');});
test('alternate player stats recovers unlocked-only achievements',async()=>{globalThis.fetch=async url=>{const p=new URL(url).pathname;return Response.json(p.includes('GetSchemaForGame')?{game:{availableGameStats:{achievements:[{name:'A'},{name:'B'}]}}}:p.includes('GetUserStatsForGame')?{playerstats:{steamID:'76561199213316247',gameName:'Game',achievements:[{name:'A',achieved:1}]}}:{playerstats:{success:false}});};await steam.POST(achievementReq(true));const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.unlocked,1);assert.equal(a.total,2);assert.equal(a.state,'verified');});
const communityXml=(names=['a','b'],identity='76561199213316247')=>'<playerstats><privacyState>public</privacyState><steamID64>'+identity+'</steamID64><gameLink><![CDATA[https://steamcommunity.com/app/123]]></gameLink><achievements>'+names.map((n,i)=>'<achievement closed="'+(i===0?'1':'0')+'"><apiname><![CDATA['+n+']]></apiname></achievement>').join('')+'</achievements></playerstats>';
const mockCommunity=(xml,names=['A','B'])=>{globalThis.fetch=async url=>{const u=new URL(url);return u.hostname==='steamcommunity.com'?new Response(xml):Response.json(u.pathname.includes('GetSchemaForGame')?{game:{availableGameStats:{achievements:names.map(name=>({name}))}}}:{playerstats:{success:false}});};};
test('community fallback matches case-insensitive IDs and verifies exact catalogue',async()=>{mockCommunity(communityXml());await steam.POST(achievementReq(true));const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.source,'community');assert.equal(a.unlocked,1);assert.equal(a.total,2);});
test('community fallback rejects another account, missing rows, truncation and ambiguous IDs',async()=>{for(const [xml,names]of [[communityXml(['a','b'],'other'),['A','B']],[communityXml(['a']),['A','B']],[communityXml().slice(0,-14),['A','B']],[communityXml(['a','a']),['A','a']]]){mockCommunity(xml,names);await steam.POST(achievementReq(true));assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,'unavailable');}});
test('new achievements and reaching 100 percent become history, first readings do not',async()=>{
 const kinds=async()=>(await activity()).games.filter(e=>e.game==='steam-123'&&e.kind!=='playtime').map(e=>e.kind+':'+e.delta+':'+e.total);
 await save({...(await list()).find(x=>x.id==='steam-123')});
 db.prepare("UPDATE records SET data=json_remove(data,'$.achievements') WHERE user=? AND id=?").run('test-miki','steam-123');
 const before=await kinds();
 mockAchievements(['A','B','C'],[1,0,0]);await steam.POST(achievementReq(true));
 assert.deepEqual(await kinds(),before,'a first reading is not new achievements');
 mockAchievements(['A','B','C'],[1,1,0]);await steam.POST(achievementReq(true));
 mockAchievements(['A','B','C'],[1,1,1]);await steam.POST(achievementReq(true));
 const after=await kinds();
 assert.deepEqual(after.slice(0,after.length-before.length).sort(),['achievements:1:2','achievements:1:3','perfect:3:3']);
 mockAchievements(['A','B','C'],[1,1,1]);await steam.POST(achievementReq(true));
 assert.equal((await kinds()).length,after.length,'an unchanged reading adds nothing');
});
// Achievement log (capa crónica): names, dates, icons and rarity, saved next to the unchanged counts.
const cdn=n=>'https://steamcdn-a.akamaihd.net/steamcommunity/public/images/apps/123/'+n+'.jpg';
const richSteam=({names=['A','B','C'],achieved=[1,1,0],times=[1700000000,1710000000,0],percents=['55.5','4.2','0.7'],hidden=[0,0,1],rarityStatus=200}={})=>{const calls={rarity:0};globalThis.fetch=async url=>{const u=new URL(url);
 if(u.pathname.includes('GetSchemaForGame'))return Response.json({game:{availableGameStats:{achievements:names.map((name,i)=>({name,displayName:'Logro '+name,...(hidden[i]?{}:{description:'Descripción '+name}),hidden:hidden[i],icon:cdn(name.toLowerCase()),icongray:cdn(name.toLowerCase()+'_g')}))}}});
 if(u.pathname.includes('GetGlobalAchievementPercentagesForApp')){calls.rarity++;return rarityStatus===200?Response.json({achievementpercentages:{achievements:names.map((name,i)=>({name,percent:percents[i]}))}}):new Response('',{status:rarityStatus});}
 return Response.json({playerstats:{success:true,steamID:'76561199213316247',achievements:names.map((apiname,i)=>({apiname,achieved:achieved[i],unlocktime:times[i]}))}});};return calls;};
const logRows=()=>db.prepare('SELECT apiname,name,description,icon,hidden,achieved,unlocktime,percent FROM steam_achievements WHERE user=? AND appid=? ORDER BY apiname').all('test-miki',123);
test('achievement log saves names, dates, icons and rarity without changing the counts',async()=>{
 const calls=richSteam();const r=await (await steam.POST(achievementReq(true))).json();assert.ok(r.verified>=1);
 const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.unlocked,2);assert.equal(a.total,3);assert.equal(a.detail,1);assert.ok(a.rarityAt);assert.ok(calls.rarity>=1);
 const rows=logRows();
 assert.deepEqual(rows.map(x=>[x.apiname,x.name,x.achieved,x.unlocktime,x.percent]),[['A','Logro A',1,1700000000,55.5],['B','Logro B',1,1710000000,4.2],['C','Logro C',0,null,0.7]]);
 assert.equal(rows[2].hidden,1);assert.equal(rows[2].description,'');assert.equal(rows[0].description,'Descripción A');assert.equal(rows[0].icon,cdn('a'));
});
test('rarity is refreshed weekly, and a later read keeps known dates and drops removed achievements',async()=>{
 const calls=richSteam({names:['A','B'],achieved:[1,1],times:[1700000000,0],percents:['50','5'],hidden:[0,0]});await steam.POST(achievementReq(true));
 assert.equal(calls.rarity,0,'fresh rarity is not fetched again');
 assert.deepEqual(logRows().map(x=>[x.apiname,x.unlocktime,x.percent]),[['A',1700000000,55.5],['B',1710000000,4.2]]);
});
test('the log API serves compact unlocks, one game in full and the hunt guide',async()=>{
 richSteam({names:['A','B','C','D'],achieved:[1,0,0,1],times:[1700000000,0,0,1720000000],percents:['60','80','2','10'],hidden:[0,0,1,0]});
 db.prepare("UPDATE records SET data=json_remove(data,'$.achievements.rarityAt') WHERE user=? AND id=?").run('test-miki','steam-123');
 await steam.POST(achievementReq(true));
 const log=await (await achievementsApi.GET(req('/api/achievements'))).json();
 assert.equal(log.games['123'],'steam-123');assert.equal(log.steamId,'76561199213316247');
 assert.deepEqual(log.unlocks.filter(u=>u[0]===123).sort((a,b)=>a[1]-b[1]).map(u=>u.slice(1)),[[1700000000,60,'Logro A','a.jpg'],[1720000000,10,'Logro D','d.jpg']]);
 const game=await (await achievementsApi.GET(req('/api/achievements?view=game&appid=123'))).json();
 assert.equal(game.achievements.length,4);assert.equal(game.achievements[0].achieved,true);assert.equal(game.achievements.find(x=>x.apiname==='C').hidden,true);
 const hunt=await (await achievementsApi.GET(req('/api/achievements?view=hunt'))).json();
 assert.deepEqual(hunt.easy.filter(x=>x.appid===123).map(x=>[x.apiname,x.percent]),[['B',80],['C',2]]);
 assert.ok(hunt.almost.some(g=>g.appid===123&&g.game==='steam-123'&&g.pending.length===2));
 assert.equal((await achievementsApi.GET(req('/api/achievements?view=nope'))).status,400);
 assert.equal((await achievementsApi.GET(req('/api/achievements?view=game&appid=-4'))).status,400);
 globalThis.testUser='other';assert.equal((await (await achievementsApi.GET(req('/api/achievements'))).json()).unlocks.length,0);
 globalThis.testUser=null;assert.equal((await achievementsApi.GET(req('/api/achievements'))).status,401);globalThis.testUser='test-miki';
});
test('unsafe icons and odd Steam fields never break verification',async()=>{
 globalThis.fetch=async url=>{const u=new URL(url);
  if(u.pathname.includes('GetSchemaForGame'))return Response.json({game:{availableGameStats:{achievements:[{name:'A',displayName:42,icon:'http://evil.test/a.jpg',hidden:'x'},{name:'B',icon:'javascript:alert(1)',description:{}}]}}});
  if(u.pathname.includes('GetGlobalAchievementPercentagesForApp'))return Response.json({nope:true});
  return Response.json({playerstats:{success:true,steamID:'76561199213316247',achievements:[{apiname:'A',achieved:1,unlocktime:'soon'},{apiname:'B',achieved:0,unlocktime:99999999999}]}});};
 await steam.POST(achievementReq(true));
 const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.unlocked,1);assert.equal(a.total,2);
 assert.deepEqual(logRows().map(x=>[x.apiname,x.name,x.icon,x.hidden]),[['A','A','',0],['B','B','',0]]);
 assert.equal(logRows()[0].unlocktime,1700000000,'a read without a usable date keeps the known one');
});
test('community fallback keeps unlock dates',async()=>{
 const xml='<playerstats><privacyState>public</privacyState><steamID64>76561199213316247</steamID64><gameLink><![CDATA[https://steamcommunity.com/app/123]]></gameLink><achievements><achievement closed="1"><apiname><![CDATA[a]]></apiname><unlockTimestamp>1600000000</unlockTimestamp></achievement><achievement closed="0"><apiname><![CDATA[b]]></apiname></achievement></achievements></playerstats>';
 mockCommunity(xml);await steam.POST(achievementReq(true));
 assert.equal((await list()).find(x=>x.id==='steam-123').achievements.source,'community');
 assert.deepEqual(logRows().map(x=>[x.apiname,x.achieved,x.unlocktime]),[['A',1,1600000000],['B',0,null]]);
});
test('verified games without a log are reviewed once more, then the 6 h cache applies again',async()=>{
 richSteam();await steam.POST(achievementReq(true));
 db.prepare("UPDATE records SET data=json_remove(data,'$.achievements.detail') WHERE user=? AND id=?").run('test-miki','steam-123');
 richSteam();assert.equal((await (await steam.POST(achievementReq())).json()).checked,1);
 assert.equal((await (await steam.POST(achievementReq())).json()).checked,0);
});
test('a failed log write keeps the verification and does not block the queue',async()=>{
 db.exec('ALTER TABLE steam_achievements RENAME TO steam_achievements_away');
 const quiet=console.error;console.error=()=>{};
 try{richSteam({achieved:[1,1,1],times:[1700000000,1710000000,1720000000]});const r=await (await steam.POST(achievementReq(true))).json();assert.ok(r.verified>=1);assert.equal(r.remaining,0);
  const a=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(a.state,'verified');assert.equal(a.unlocked,3);}
 finally{console.error=quiet;db.exec('ALTER TABLE steam_achievements_away RENAME TO steam_achievements');}
 assert.equal((await (await achievementsApi.GET(req('/api/achievements?view=game&appid=123'))).json()).achievements.length>0,true);
});
test('429 pauses the queue, keeps previous results and resumes after Retry-After',async()=>{
 mockAchievements();await steam.POST(achievementReq(true));
 const before=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(before.state,'verified');
 let calls=0;globalThis.fetch=async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'1'}});};
 const limited=await (await steam.POST(achievementReq(true))).json();
 assert.equal(calls,1,'no fallback calls after a 429');assert.equal(limited.checked,0);assert.ok(limited.rateLimitedUntil);assert.ok(limited.remaining>=1);
 const kept=(await list()).find(x=>x.id==='steam-123').achievements;assert.equal(kept.state,'verified');assert.equal(kept.unlocked,before.unlocked);assert.equal(kept.checkedAt,before.checkedAt);
 globalThis.fetch=async()=>{throw new Error('must not call Steam during the pause');};
 const paused=await (await steam.POST(achievementReq())).json();assert.equal(paused.checked,0);assert.ok(paused.rateLimitedUntil);
 await new Promise(resolve=>setTimeout(resolve,1100));
 mockAchievements();const resumed=await (await steam.POST(achievementReq())).json();assert.equal(resumed.checked,1);assert.equal(resumed.rateLimitedUntil,undefined);
});
test('a 429 in Steam Community fallback also pauses instead of marking the game unavailable',async()=>{
 const before=(await list()).find(x=>x.id==='steam-123').achievements;
 globalThis.fetch=async url=>{const u=new URL(url);if(u.hostname==='steamcommunity.com')return new Response('',{status:429,headers:{'Retry-After':'1'}});if(u.pathname.includes('GetSchemaForGame'))return Response.json({game:{availableGameStats:{achievements:[{name:'A'}]}}});return new Response('',{status:403});};
 const r=await (await steam.POST(achievementReq(true))).json();assert.ok(r.rateLimitedUntil);assert.equal(r.unavailable,0);
 assert.equal((await list()).find(x=>x.id==='steam-123').achievements.state,before.state);
 await new Promise(resolve=>setTimeout(resolve,1100));
});
test('forget connection removes key but preserves games',async()=>{const before=(await list()).length;assert.equal((await steam.DELETE(req('/api/steam','DELETE'))).status,200);assert.equal((await list()).length,before);assert.equal((await (await steam.GET(req('/api/steam'))).json()).configured,false);assert.equal((await steam.POST(req('/api/steam','POST',{}))).status,428);});
test('art endpoint requires identity and validates IDs',async()=>{globalThis.testUser=null;assert.equal((await art.GET(req('/api/steam-art?appid=123'))).status,401);globalThis.testUser='test-miki';assert.equal((await art.GET(req('/api/steam-art?appid=bad'))).status,400);});
test('art serves same-origin image bytes without redirect and caches downloads',async()=>{let count=0;const url='https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/123/hash/header.jpg';const bytes=new Uint8Array([255,216,255,224,1,2,3,255,217]);globalThis.fetch=async target=>{count++;return String(target)===url?new Response(bytes,{headers:{'Content-Type':'image/jpeg'}}):Response.json({'123':{success:true,data:{header_image:url}}});};for(let i=0;i<2;i++){const response=await art.GET(req('/api/steam-art?appid=123'));assert.equal(response.status,200);assert.equal(response.headers.get('location'),null);assert.equal(response.headers.get('content-type'),'image/jpeg');assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);}assert.equal(count,2);});
test('downloaded art survives a fresh server module without contacting Steam',async()=>{const restarted=await mod('steam-art');globalThis.fetch=async()=>{throw new Error('must use persistent cache');};const response=await restarted.GET(req('/api/steam-art?appid=123'));assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/jpeg');assert.equal((await response.arrayBuffer()).byteLength,9);});
test('hero art uses the library banner, is cached apart from the cover and never asks the store API',async()=>{
 const jpeg=new Uint8Array([255,216,255,224,9,9,9,255,217]);const seen=[];
 globalThis.fetch=async url=>{seen.push(String(url));return String(url).endsWith('/777/library_hero.jpg')?new Response(jpeg,{headers:{'content-type':'image/jpeg'}}):new Response('',{status:404});};
 const r=await art.GET(req('/api/steam-art?appid=777&variant=hero'));assert.equal(r.status,200);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),jpeg);
 assert.ok(seen.length&&seen.every(u=>!u.includes('appdetails')));assert.ok(objects.has('steam-art/hero/v1/777'));assert.ok(!objects.has('steam-art/v1/777'));
 globalThis.fetch=async()=>{throw new Error('must be cached');};assert.equal((await art.GET(req('/api/steam-art?appid=777&variant=hero'))).status,200);
 globalThis.fetch=async()=>new Response('',{status:404});assert.equal((await art.GET(req('/api/steam-art?appid=778&variant=hero'))).status,404,'no banner: the page falls back to the cover');
 assert.equal((await art.GET(req('/api/steam-art?appid=777&variant=poster'))).status,400);
});
test('art rejects external and unsafe redirect targets',async()=>{for(const [id,url]of [[124,'https://evil.example/art.jpg'],[125,'http://shared.akamai.steamstatic.com/image.jpg'],[126,'https://steamstatic.com.evil.example/img.jpg']]){globalThis.fetch=async()=>Response.json({[id]:{success:true,data:{header_image:url}}});assert.equal((await art.GET(req('/api/steam-art?appid='+id))).status,404);}});
test('unused uploads are listed after a grace period and only those can be cleaned',async()=>{
 const make=async()=>(await (await upload(png,'x.png','image')).json()).url;
 const keyOf=url=>new URL(url,'https://nexus.test').searchParams.get('key');
 const used=await make(),old=await make(),fresh=await make();
 assert.equal((await save({id:'orphan-check',kind:'story',title:'Con portada',cover:used})).status,200);
 for(const url of [used,old])objects.get(keyOf(url)).uploaded=new Date(Date.now()-2*86400000);
 const listing=await (await orphans.GET(req('/api/files/orphans'))).json();
 const listed=listing.orphans.map(o=>o.key);
 assert.ok(listed.includes(keyOf(old)));assert.ok(!listed.includes(keyOf(used)),'a referenced file is never listed');assert.ok(!listed.includes(keyOf(fresh)),'a recent upload is never listed');assert.ok(listing.recent>=1);
 const r=await (await orphans.POST(req('/api/files/orphans','POST',{keys:[keyOf(old),keyOf(used),keyOf(fresh)]}))).json();
 assert.equal(r.deleted,1);assert.equal(r.kept,2);
 assert.ok(!objects.has(keyOf(old)));assert.ok(objects.has(keyOf(used)));assert.ok(objects.has(keyOf(fresh)));
 globalThis.testUser='other';assert.equal((await orphans.POST(req('/api/files/orphans','POST',{keys:[keyOf(fresh)]}))).status,404);
 assert.equal((await (await orphans.GET(req('/api/files/orphans'))).json()).orphans.length,0);globalThis.testUser='test-miki';
 assert.equal((await orphans.POST(req('/api/files/orphans','POST',{keys:[]}))).status,400);
 await entries.DELETE(req('/api/entries?id=orphan-check','DELETE'));
});
// La Forja: chapters, revisions and the writing history.
const chapterPost=(body,headers)=>chaptersApi.POST(req('/api/chapters','POST',body,headers));
const chapterGet=async url=>(await chaptersApi.GET(req(url))).json();
const logRowsFor=chapter=>db.prepare('SELECT delta,total,title FROM writing_log WHERE user=? AND chapter=? ORDER BY started').all('test-miki',chapter).map(r=>({...r}));
let forge;
test('La Forja: chapters belong to an existing story of the same user',async()=>{
 assert.equal((await save({id:'story-forge',kind:'story',title:'La forja'})).status,200);
 assert.equal((await chapterPost({action:'create',story:'missing-story'})).status,404);
 globalThis.testUser='other';assert.equal((await chapterPost({action:'create',story:'story-forge'})).status,404);globalThis.testUser='test-miki';
 const r=await chapterPost({action:'create',story:'story-forge'});assert.equal(r.status,200);forge=(await r.json()).chapter;
 assert.equal(forge.title,'Capítulo 1');assert.equal(forge.revision,1);assert.equal(forge.position,1);
 const second=(await (await chapterPost({action:'create',story:'story-forge',title:'El eclipse'})).json()).chapter;
 assert.equal(second.title,'El eclipse');assert.equal(second.position,2);
 assert.deepEqual((await chapterGet('/api/chapters?story=story-forge')).chapters.map(c=>[c.title,c.body]),[['Capítulo 1',undefined],['El eclipse',undefined]]);
});
test('saving counts words, bumps the revision and merges a session into one history row',async()=>{
 const one=await (await chapterPost({action:'save',id:forge.id,revision:1,title:'El despertar',body:'Élan abrió los ojos.',status:'Borrador'})).json();
 assert.equal(one.chapter.words,4);assert.equal(one.chapter.revision,2);assert.equal(one.session.delta,4);
 const two=await (await chapterPost({action:'save',id:forge.id,revision:2,title:'El despertar',body:"Élan abrió los ojos. L'aube medio-elfa brillaba.",status:'En revisión'})).json();
 assert.equal(two.chapter.words,7,"l'aube and medio-elfa count once each");assert.equal(two.chapter.status,'En revisión');
 assert.deepEqual(logRowsFor(forge.id),[{delta:7,total:7,title:'El despertar'}],'saves within 30 minutes are one session');
 db.prepare("UPDATE writing_log SET at=? WHERE user=? AND chapter=?").run(new Date(Date.now()-3600000).toISOString(),'test-miki',forge.id);
 const three=await (await chapterPost({action:'save',id:forge.id,revision:3,title:'El despertar',body:'Élan abrió los ojos. Brillaba.',status:'En revisión'})).json();
 assert.equal(three.session.delta,-2);assert.deepEqual(logRowsFor(forge.id).map(r=>r.delta),[7,-2],'an hour later is a new session; deleting words is honest');
 const same=await (await chapterPost({action:'save',id:forge.id,revision:4,title:'Despertar',body:'Élan abrió los ojos. Brillaba.',status:'En revisión'})).json();
 assert.equal(same.session,null,'renaming without new words records nothing');
 const full=(await chapterGet('/api/chapters?id='+forge.id)).chapter;assert.equal(full.body,'Élan abrió los ojos. Brillaba.');assert.equal(full.revision,5);
});
test('a stale revision is a 409 that carries the stored chapter, and never overwrites it',async()=>{
 const r=await chapterPost({action:'save',id:forge.id,revision:2,title:'Viejo',body:'Texto antiguo de otra pestaña',status:'Borrador'});
 assert.equal(r.status,409);const d=await r.json();assert.equal(d.chapter.revision,5);assert.equal(d.chapter.body,'Élan abrió los ojos. Brillaba.');
 assert.equal((await chapterGet('/api/chapters?id='+forge.id)).chapter.title,'Despertar');
});
test('chapters move by renumbering, delete keeps the writing history, and stay private',async()=>{
 const list=async()=>(await chapterGet('/api/chapters?story=story-forge')).chapters.map(c=>c.title);
 assert.deepEqual(await list(),['Despertar','El eclipse']);
 const second=(await chapterGet('/api/chapters?story=story-forge')).chapters[1];
 assert.equal((await (await chapterPost({action:'move',id:second.id,by:-1})).json()).moved,true);
 assert.deepEqual(await list(),['El eclipse','Despertar']);
 assert.equal((await (await chapterPost({action:'move',id:second.id,by:-1})).json()).moved,false,'already first');
 globalThis.testUser='other';
 assert.equal((await chaptersApi.GET(req('/api/chapters?id='+forge.id))).status,404);
 assert.equal((await chapterPost({action:'save',id:forge.id,revision:5,title:'x',body:'robado',status:'Borrador'})).status,404);
 assert.equal((await chapterPost({action:'delete',id:forge.id})).status,404);
 assert.deepEqual((await chapterGet('/api/chapters?view=summary')).stories,{});
 globalThis.testUser='test-miki';
 assert.equal((await (await chapterPost({action:'delete',id:second.id})).json()).deleted,true);
 assert.deepEqual(await list(),['Despertar']);
});
test('summary and export feed the main page and the full backup',async()=>{
 const sum=await chapterGet('/api/chapters?view=summary');
 assert.deepEqual(sum.stories['story-forge'],{chapters:1,words:5,updated:sum.stories['story-forge'].updated,last:{id:forge.id,title:'Despertar'}});
 assert.ok(sum.log.length>=2);assert.equal(sum.log[0].storyTitle,'La forja');
 const exp=await chapterGet('/api/chapters?view=export');
 assert.equal(exp.chapters[0].body,'Élan abrió los ojos. Brillaba.');assert.ok(exp.log.length>=2);
});
test('importing a chapter: text and status at creation, counted words, and no writing session',async()=>{
 const before=(await chapterGet('/api/chapters?view=summary')).log.length;
 const r=await chapterPost({action:'create',story:'story-forge',title:'Capítulo 9',body:'**Xer** corrió hacia el lago. Annie-la-loba sonrió.',status:'Terminado'});assert.equal(r.status,200);
 const made=(await r.json()).chapter;assert.equal(made.body,undefined,'the answer does not echo the text');assert.equal(made.words,7,'hyphenated words count once');assert.equal(made.status,'Terminado');
 assert.equal((await chapterGet('/api/chapters?id='+made.id)).chapter.body,'**Xer** corrió hacia el lago. Annie-la-loba sonrió.');
 assert.equal((await chapterGet('/api/chapters?view=summary')).log.length,before,'an import is not a writing session');
 assert.equal((await chapterPost({action:'create',story:'story-forge',status:'Publicado'})).status,400);
 const big=await chapterPost({action:'create',story:'story-forge',body:'a'.repeat(400001)});assert.equal(big.status,400);assert.match((await big.json()).error,/400 000/);
 assert.equal((await (await chapterPost({action:'delete',id:made.id})).json()).deleted,true);
});
test('chapter requests are validated: identity, origin, ids, size and actions',async()=>{
 globalThis.testUser=null;assert.equal((await chaptersApi.GET(req('/api/chapters?view=summary'))).status,401);globalThis.testUser='test-miki';
 assert.equal((await chapterPost({action:'create',story:'story-forge'},{origin:'https://evil.test'})).status,403);
 assert.equal((await chaptersApi.GET(req('/api/chapters?id=nope'))).status,400);
 assert.equal((await chaptersApi.GET(req('/api/chapters'))).status,400);
 assert.equal((await chapterPost({action:'explode'})).status,400);
 assert.equal((await chapterPost({action:'save',id:forge.id,revision:5,title:'  ',body:'',status:'Borrador'})).status,400);
 assert.equal((await chapterPost({action:'save',id:forge.id,revision:5,title:'Largo',body:'a'.repeat(400001),status:'Borrador'})).status,400);
 assert.equal((await chapterPost({action:'save',id:forge.id,revision:5,title:'Estado',body:'',status:'Publicado'})).status,400);
});
test('relations and timeline are stored on the story and validated',async()=>{
 const story={id:'story-forge',kind:'story',title:'La forja',characters:[{id:'elan',name:'Élan',description:'',image:''},{id:'noct',name:'Noct',description:'',image:'',role:'antagonist'}],
  relations:[{a:'elan',b:'noct',kind:'rival',note:'Hermanos de sangre'}],timeline:[{id:'ev1',when:'Año 0',title:'La caída del cielo',text:'Todo empieza.',characters:['elan','noct']}]};
 const r=await save(story);assert.equal(r.status,200);const e=(await r.json()).entry;
 assert.equal(e.relations[0].kind,'rival');assert.equal(e.timeline[0].characters.length,2);assert.equal(e.characters[1].id,'noct');
 for(const bad of [{...story,relations:[{a:'elan',b:'noct',kind:'amigo'}]},{...story,relations:[{a:'elan',b:'noct',kind:'rival',note:'x'.repeat(301)}]},{...story,timeline:[{id:'ev1',title:' '}]},{...story,characters:[{id:'mal id!',name:'X',description:'',image:''}]}])
  assert.equal((await save(bad)).status,400);
 const plain=await save({id:'story-plain',kind:'story',title:'Sin mundo'});assert.equal((await plain.json()).entry.relations,undefined,'old stories stay as they were');
 await entries.DELETE(req('/api/entries?id=story-plain','DELETE'));
});
test('deleting a story deletes its chapters but keeps the writing history',async()=>{
 const before=db.prepare('SELECT COUNT(*) AS n FROM writing_log WHERE user=?').get('test-miki').n;
 assert.equal((await entries.DELETE(req('/api/entries?id=story-forge','DELETE'))).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM story_chapters WHERE user=? AND story=?').get('test-miki','story-forge').n,0);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM writing_log WHERE user=?').get('test-miki').n,before);
 assert.deepEqual((await chapterGet('/api/chapters?view=summary')).stories,{});
});
test('calendar reads old years, handles timestamp ties and isolates users',async()=>{
 const q='?calendar=1&since=2019-01-01T00:00:00.000Z&until=2020-01-01T00:00:00.000Z';
 const insert=db.prepare("INSERT INTO game_activity (user,id,game,title,kind,at,delta,total,source) VALUES (?,?, 'a','Ejemplo','playtime',?,1,1,'manual')");
 const stamp='2019-05-01T10:00:00.000Z';
 const user=globalThis.testUser;
 for(let i=0;i<1003;i++)insert.run(user,'old-'+i,stamp);
 insert.run('other','other-old',stamp);insert.run(user,'year-end','2020-01-01T00:00:00.000Z');
 const page=await activity(q);
 assert.equal(page.games.length,1000);assert.equal(page.more,true);assert.equal(page.first,stamp);
 const last=page.games.at(-1),rest=await activity(q+'&before='+last.at+'&cursor='+last.id);
 assert.equal(rest.more,false);assert.equal(rest.games.length,3);
 assert.equal(new Set([...page.games,...rest.games].map(e=>e.id)).size,1003);
 assert.equal((await activityRoute.GET(req('/api/activity?calendar=1&since=2019-01-01&until=2022-01-01'))).status,400);
});
test('game shelves: profile edits, revision conflicts, isolation, Steam and removal',async()=>{
 const api=await mod('game-shelves'),me=await mod('me');
 const path='/api/game-shelves';
 const read=async()=>await (await api.GET(req(path))).json();
 const post=data=>api.POST(req(path,'POST',data));
 const original=globalThis.testUser;
 const data={revision:0,lists:[{id:crypto.randomUUID(),name:'Pendientes',games:['steam-123']}],favorites:['steam-123']};
 assert.equal((await post(data)).status,200);
 assert.equal((await post(data)).status,409);
 assert.equal((await me.POST(req('/api/me','POST',{name:'Alex',psn:''}))).status,200);
 assert.deepEqual(await read(),{...data,revision:1});
 try{globalThis.testUser='other';assert.deepEqual(await read(),{revision:0,lists:[],favorites:[]});}
 finally{globalThis.testUser=original;}
 assert.equal((await post({...data,revision:1,lists:[...data.lists,...data.lists]})).status,400);
 assert.equal((await post({...data,revision:1,lists:[]})).status,200);
 assert.equal((await (await me.GET(req('/api/me'))).json()).name,'Alex');
 assert.equal((await read()).revision,2);
 assert.ok((await list()).some(x=>x.id==='steam-123'));
});
test('game shelves without the profiles table: empty shelves, and saving asks for a restart',async()=>{
 const api=await mod('game-shelves'),path='/api/game-shelves';
 db.exec('ALTER TABLE profiles RENAME TO profiles_off');
 try{
  const r=await api.GET(req(path));
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{revision:0,favorites:[],lists:[]});
  assert.equal((await api.POST(req(path,'POST',{revision:0,favorites:['steam-123'],lists:[]}))).status,503);
 }finally{db.exec('ALTER TABLE profiles_off RENAME TO profiles');}
 assert.equal((await (await api.GET(req(path))).json()).revision,2,'what was saved is still there');
});
test('full copy carries favourites and collections; unreadable shelves are reported, not fatal',async()=>{
 await build({entryPoints:[path.join(root,'app/data-care.tsx')],outfile:path.join(out,'data-care.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
 const {buildBackup}=await mod('data-care'),api=await mod('game-shelves'),shelfPath='/api/game-shelves';
 const before=await (await api.GET(req(shelfPath))).json();
 const saved=await (await api.POST(req(shelfPath,'POST',{...before,lists:[{id:crypto.randomUUID(),name:'Para la copia',games:['steam-123']}]}))).json();
 assert.equal(saved.revision,before.revision+1);
 // The page's own code, reading from the real routes: what the route answers is what ends up in the file.
 const routes={'/api/entries':entries,'/api/activity':activityRoute,'/api/steam':steam,'/api/chapters':chaptersApi,[shelfPath]:api,'/api/files':files};
 const previous=globalThis.fetch;let broken=false;
 globalThis.FileReader??=class{readAsDataURL(blob){blob.arrayBuffer().then(b=>{this.result='data:'+blob.type+';base64,'+Buffer.from(b).toString('base64');this.onload?.();},e=>this.onerror?.(e));}};
 globalThis.fetch=async url=>{
  const u=String(url),p=u.split('?')[0];
  if(p==='/api/anime/library')return Response.json({});
  if(p===shelfPath&&broken)return new Response('',{status:500});
  return routes[p]?routes[p].GET(req(u)):new Response('',{status:404});
 };
 try{
  const full=await buildBackup(()=>{}),copy=JSON.parse(await full.blob.text());
  assert.equal(full.shelves,true);assert.deepEqual(copy.shelves,saved);
  assert.equal(copy.shelves.lists[0].name,'Para la copia');assert.deepEqual(copy.shelves.favorites,['steam-123']);
  assert.ok(copy.entries.some(e=>e.id==='steam-123'),'the game the shelves point to is in the same copy');
  assert.equal(full.missing,0);
  broken=true;
  const partial=await buildBackup(()=>{}),rest=JSON.parse(await partial.blob.text());
  assert.equal(partial.shelves,false);assert.equal(rest.shelves,null);
  assert.equal(rest.entries.length,copy.entries.length);assert.equal(partial.files,full.files);
 }finally{globalThis.fetch=previous;}
});
test('delete records and then unreferenced uploads',async()=>{for(const e of await list())assert.equal((await entries.DELETE(req('/api/entries?id='+e.id,'DELETE'))).status,200);assert.equal((await list()).length,0);for(const url of [pdfUrl,pngUrl]){assert.equal((await files.DELETE(req(url,'DELETE'))).status,200);assert.equal((await files.GET(req(url))).status,404);}});
let failed=0;
try{for(const [name,fn] of tests){try{await fn();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name,error);}}}finally{globalThis.fetch=realFetch;db.close();}
console.log(tests.length+' tests; '+failed+' failures.');
if(failed)process.exitCode=1;

