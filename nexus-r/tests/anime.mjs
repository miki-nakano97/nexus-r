import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const db=new DatabaseSync(':memory:');
db.exec(await readFile('drizzle/0000_chunky_mystique.sql','utf8'));
db.exec(await readFile('drizzle/0002_anime.sql','utf8'));
globalThis.animeUser='alice';
function statement(sql,values=[]){return {bind(...v){return statement(sql,v);},async first(){return db.prepare(sql).get(...values)||null;},async all(){return {results:db.prepare(sql).all(...values)};},async run(){const result=db.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)},results:[]};},async execute(){if(/^\s*SELECT/i.test(sql))return this.all();return this.run();}};}
globalThis.animeEnv={DB:{prepare:statement,async batch(items){db.exec('BEGIN');try{const result=[];for(const s of items)result.push(await s.execute());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}},BUCKET:{async head(){return null;}}};
const plugin={name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.animeEnv':'export async function getChatGPTUser(){return globalThis.animeUser?{userId:globalThis.animeUser}:null}'}));}};
await mkdir('.sites-runtime/anime-tests',{recursive:true});
const inputs={route:'app/api/anime/library/route.ts',model:'app/anime/model.ts',provider:'app/anime/provider.ts',dashboard:'app/anime/ui/dashboard.tsx',details:'app/anime/ui/details.tsx',app:'app/anime/ui/app.tsx'};
for(const [name,entry]of Object.entries(inputs))await build({entryPoints:[entry],outfile:'.sites-runtime/anime-tests/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',plugins:[plugin],logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/anime-tests/'+name+'.mjs')).href);
const route=await mod('route'),model=await mod('model'),provider=await mod('provider');
const request=(method='GET',body,headers={})=>new Request('https://nexus.test/api/anime/library',{method,headers:{origin:'https://nexus.test','content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
const post=body=>route.POST(request('POST',body));
const load=async()=>{const r=await route.GET(request());assert.equal(r.status,200);return r.json();};
const entry=(id='kitsu-1')=>({media:model.mediaSchema.parse({id,title:'Serie real',episodes:12,minutes:20}),personal:model.personalSchema.parse({}),revision:0});
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS '+name);}
await test('anonymous reads and writes rejected',async()=>{globalThis.animeUser=null;assert.equal((await route.GET(request())).status,401);assert.equal((await post({action:'prefs',value:{}})).status,401);globalThis.animeUser='alice';});
await test('cross-origin writes rejected',async()=>{assert.equal((await route.POST(request('POST',{action:'prefs',value:{}},{origin:'https://evil.test'}))).status,403);});
await test('legacy multi-season migration preserves original and no fake history',async()=>{
 db.prepare('INSERT INTO records VALUES(?,?,?,?,?)').run('old','alice','anime',JSON.stringify({id:'old',title:'Legacy',synopsis:'notes',cover:'',genre:'Drama',rating:8,status:'En curso',seasons:[{name:'T1',watched:12,total:12,status:'Completado'},{name:'T2',watched:3,total:10,status:'En curso'}]}),'2020-01-01');
 const a=await load();assert.equal(a.library.length,2);assert.equal(model.groups(a.library).length,1);assert.equal(a.activity.length,0);assert.equal(db.prepare('SELECT count(*) n FROM records').get().n,1);assert.equal((await load()).library.length,2);
});
await test('create, persist and reject duplicate source ID',async()=>{assert.equal((await post({action:'save',item:entry()})).status,200);assert.equal((await post({action:'save',item:entry()})).status,409);assert.equal((await load()).library.length,3);});
await test('update increments version, preserves notes and records actual delta',async()=>{const x=(await load()).library.find(x=>x.media.id==='kitsu-1');x.personal.watched=4;x.personal.notes='private';x.personal.rating=8.5;assert.equal((await post({action:'save',item:x})).status,200);const a=await load(),saved=a.library.find(x=>x.media.id==='kitsu-1');assert.equal(saved.revision,2);assert.equal(saved.personal.notes,'private');assert.equal(a.activity[0].delta,4);assert.equal((await post({action:'save',item:x})).status,409);});
await test('invalid progress, score, dates and hostile image rejected',async()=>{
 for(const change of [{watched:13},{watched:-1},{rating:7.3},{started:'2025-02-31'},{started:'2025-02-01',finished:'2024-01-01'}])assert.equal((await post({action:'save',item:{...entry('kitsu-2'),personal:{...entry().personal,...change}}})).status,400);
 assert.equal((await post({action:'save',item:{...entry('kitsu-2'),media:{...entry('kitsu-2').media,poster:'javascript:alert(1)'}}})).status,400);
 assert.equal((await post({action:'save',item:{...entry('kitsu-2'),media:{...entry('kitsu-2').media,poster:'/api/files?key=bob%2Fimage'}}})).status,400);
});
await test('user isolation includes library, collections, settings and characters',async()=>{globalThis.animeUser='bob';const a=await load();assert.deepEqual(a.library,[]);assert.equal((await post({action:'save',item:{...entry(),media:{...entry().media,title:'Bob only'}}})).status,200);globalThis.animeUser='alice';assert.equal((await load()).library.find(x=>x.media.id==='kitsu-1').media.title,'Serie real');});
const shelf={id:crypto.randomUUID(),kind:'ranking',title:'Favoritos',description:'Opiniones',items:[{id:'kitsu-1',name:'A',image:'',description:''},{id:'local-2',name:'B',image:'',description:''}]};
await test('ranking order persists and duplicate elements rejected',async()=>{assert.equal((await post({action:'shelf',value:shelf})).status,200);shelf.items.reverse();assert.equal((await post({action:'shelf',value:shelf})).status,200);assert.equal((await load()).shelves[0].items[0].name,'B');assert.equal((await post({action:'shelf',value:{...shelf,items:[shelf.items[0],shelf.items[0]]}})).status,400);});
await test('settings and favorite characters roundtrip',async()=>{assert.equal((await post({action:'prefs',value:{name:'Miki',theme:'light',accent:'red'}})).status,200);assert.equal((await post({action:'character',value:{id:'one',name:'Personaje',image:'',anime:'Serie'}})).status,200);const a=await load();assert.equal(a.prefs.name,'Miki');assert.equal(a.prefs.theme,'light');assert.equal(a.characters[0].name,'Personaje');});
await test('import validates whole batch before writing and omits duplicates',async()=>{assert.equal((await post({action:'import',items:[entry('kitsu-5'),{media:{title:'broken'}}]})).status,400);assert.ok(!(await load()).library.some(x=>x.media.id==='kitsu-5'));assert.equal((await post({action:'import',items:[entry(),entry('kitsu-5'),entry('kitsu-5')]})).status,200);assert.equal((await load()).library.filter(x=>x.media.id==='kitsu-5').length,1);assert.equal((await load()).library.find(x=>x.media.id==='kitsu-1').personal.notes,'private');});
await test('statistics use actual progress, null ratings and fallback duration',()=>{
 const one={...entry(),personal:{...entry().personal,watched:3,rating:0,status:'Completado'}},two={...entry('kitsu-2'),media:{...entry('kitsu-2').media,minutes:null},personal:{...entry().personal,watched:2}};
 const s=model.stats([one,two]);assert.equal(s.episodes,5);assert.equal(s.hours,1.8);assert.equal(s.average,0);assert.equal(s.completed,1);
});
await test('foreign and stale deletes cannot remove current data',async()=>{assert.equal((await post({action:'delete',kind:'library',id:'kitsu-1',revision:1})).status,409);globalThis.animeUser='bob';assert.equal((await post({action:'delete',kind:'shelf',id:shelf.id})).status,200);globalThis.animeUser='alice';assert.equal((await load()).shelves.length,1);assert.equal((await post({action:'delete',kind:'shelf',id:shelf.id})).status,200);assert.equal((await load()).shelves.length,0);});
await test('provider normalization retains IDs and unknown data rather than guessing',()=>{const m=provider.normalize({id:'42',type:'anime',attributes:{canonicalTitle:'Example',averageRating:'80.25',titles:{ja_jp:'例'}}});assert.equal(m.id,'kitsu-42');assert.equal(m.episodes,null);assert.equal(m.minutes,null);assert.equal(m.score,8);});
await test('cache uses completed data and repeated query avoids extra upstream request',async()=>{
 let n=0;globalThis.fetch=async()=>{n++;return Response.json({data:[],links:{}});};
 const p=new URLSearchParams({q:'test',page:'1'});await provider.catalog(p);await provider.catalog(p);assert.equal(n,1);
 const started=Date.now();await provider.catalog(new URLSearchParams({q:'different'}));
 assert.equal(n,2);assert.ok(Date.now()-started>=550,'a close second query waits for its slot instead of failing');
});
await test('catalog bursts wait a little and only fail when the queue gets long',async()=>{
 let n=0;globalThis.fetch=async()=>{n++;return Response.json({data:[],links:{}});};
 const results=await Promise.allSettled(Array.from({length:6},(_,i)=>provider.catalog(new URLSearchParams({q:'burst-'+i}))));
 const rejected=results.filter(r=>r.status==='rejected');
 assert.ok(results.filter(r=>r.status==='fulfilled').length>=3);assert.ok(rejected.length>=1);
 assert.ok(rejected.every(r=>r.reason.status===429));assert.equal(n,results.length-rejected.length);
 await new Promise(resolve=>setTimeout(resolve,3200));
});
await test('React views render real values and escape notes and titles',async()=>{const {default:Dashboard}=await mod('dashboard');const a=await load();a.prefs.name='<script>';const html=renderToStaticMarkup(createElement(Dashboard,{archive:a,open(){},navigate(){}}));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('EPISODIOS VISTOS'));assert.ok(!html.includes('<script>'));});
await test('saved anime opens in reading mode without an edit form',async()=>{const {default:Details}=await mod('details');const a=await load();const html=renderToStaticMarkup(createElement(Details,{media:a.library[0].media,archive:a,save(){},remove(){},back(){},open(){},favoriteCharacter(){}}));assert.ok(html.includes('Mi seguimiento'));assert.ok(html.includes('Modo vista'));assert.ok(html.includes('Editar ficha'));assert.ok(!html.includes('<form'));assert.ok(!html.includes('<textarea'));});
await test('completed selection fills known episodes and leaves unknown totals untouched',async()=>{
 const x=entry('kitsu-90');x.media.title='Completion test';x.personal.status='Completado';x.personal.watched=2;
 const r=await post({action:'save',item:x});assert.equal(r.status,200);const saved=(await r.json()).item;
 assert.equal(saved.personal.watched,12);
 assert.equal((await load()).library.find(x=>x.media.id==='kitsu-90').personal.watched,12);
 assert.equal((await load()).activity.find(x=>x.title==='Completion test')?.delta,12);
 const unknown={...entry('kitsu-91'),media:{...entry('kitsu-91').media,episodes:null},personal:{...x.personal,watched:7}};
 const u=await post({action:'save',item:unknown});assert.equal(u.status,200);assert.equal((await u.json()).item.personal.watched,7);
 const p=model.completedProgress({episodes:24},x.personal);assert.equal(p.watched,24);assert.equal(x.personal.watched,2);
 assert.equal(model.completedProgress({episodes:24},{...x.personal,status:'Viendo',watched:3}).watched,3);
});
await test('group seasons atomically while preserving progress ratings and notes',async()=>{
 const items=(await load()).library.filter(x=>['kitsu-1','kitsu-5'].includes(x.media.id));
 const body={action:'group',name:'Mi serie',items:items.map(x=>({id:x.media.id,revision:x.revision}))};
 const r=await post(body);assert.equal(r.status,200);
 const updated=(await load()).library.filter(x=>items.some(i=>i.media.id===x.media.id));
 for(const x of updated){const before=items.find(i=>i.media.id===x.media.id);assert.equal(x.revision,before.revision+1);assert.deepEqual(x.personal,{...before.personal,group:'Mi serie',seriesId:x.personal.seriesId,seasonOrder:x.personal.seasonOrder});}
 assert.equal((await post({...body,name:'Stale write'})).status,409);
 assert.ok((await load()).library.filter(x=>items.some(i=>i.media.id===x.media.id)).every(x=>x.personal.group==='Mi serie'));
});
await test('grouping rejects foreign missing and duplicate seasons without partial changes',async()=>{
 const x=(await load()).library.find(x=>x.media.id==='kitsu-1');
 assert.equal((await post({action:'group',name:'Invalid',items:[{id:x.media.id,revision:x.revision},{id:'kitsu-9999',revision:1}]})).status,409);
 assert.equal((await post({action:'group',name:'Invalid',items:[{id:x.media.id,revision:x.revision},{id:x.media.id,revision:x.revision}]})).status,400);
 globalThis.animeUser='bob';
 assert.equal((await post({action:'group',name:'Other user',items:[{id:'kitsu-1',revision:1},{id:'kitsu-5',revision:1}]})).status,409);
 globalThis.animeUser='alice';assert.equal((await load()).library.find(i=>i.media.id===x.media.id).personal.group,'Mi serie');
});
await test('one grouped card sums all seasons and never mistakes a partially watched series for completed',()=>{
 const a={...entry('kitsu-31'),media:{...entry('kitsu-31').media,year:2020},personal:{...entry().personal,group:'Series',watched:12,status:'Completado'}};
 const b={...entry('kitsu-32'),media:{...entry('kitsu-32').media,year:2022},personal:{...entry().personal,group:'Series',watched:4,status:'Viendo'}};
 const s=model.groupSummary([b,a]);assert.equal(s.media.title,'Series');assert.equal(s.media.episodes,24);assert.equal(s.personal.watched,16);assert.equal(s.personal.status,'Viendo');assert.equal(s.media.id,a.media.id);assert.equal(a.personal.watched,12);
 assert.equal(model.groupSummary([a,{...b,media:{...b.media,episodes:null}}]).media.episodes,null);
 assert.equal(model.groupSummary([a,{...b,personal:{...b.personal,status:'Completado',watched:12}}]).personal.status,'Completado');
});
await test('complete action fills every season and preserves notes ratings groups and dates',async()=>{
 const before=(await load()).library.filter(x=>['kitsu-1','kitsu-5'].includes(x.media.id));
 const body={action:'complete',items:before.map(x=>({id:x.media.id,revision:x.revision}))};
 assert.equal((await post(body)).status,200);
 const after=(await load()).library.filter(x=>before.some(i=>i.media.id===x.media.id));
 for(const x of after){const old=before.find(i=>i.media.id===x.media.id);assert.deepEqual(x.personal,{...old.personal,status:'Completado',watched:old.media.episodes});assert.equal(x.revision,old.revision+1);}
 const events=(await load()).activity.length;
 assert.equal((await post(body)).status,409);assert.equal((await load()).activity.length,events);
});
await test('completion requires missing totals and never partially completes a selection',async()=>{
 const items=(await load()).library.filter(x=>['kitsu-90','kitsu-91'].includes(x.media.id));
 const body={action:'complete',items:items.map(x=>({id:x.media.id,revision:x.revision}))};
 assert.equal((await post(body)).status,422);
 assert.equal((await load()).library.find(x=>x.media.id==='kitsu-91').media.episodes,null);
 assert.equal((await post({...body,items:body.items.map(x=>x.id==='kitsu-91'?{...x,total:6}:x)})).status,400);
 assert.equal((await post({...body,items:body.items.map(x=>x.id==='kitsu-91'?{...x,total:13}:x)})).status,200);
 const x=(await load()).library.find(x=>x.media.id==='kitsu-91');assert.equal(x.media.episodes,13);assert.equal(x.personal.watched,13);
});
await test('completion rejects duplicate IDs, forged totals and other users records',async()=>{
 const x=(await load()).library.find(x=>x.media.id==='kitsu-5'),ref={id:x.media.id,revision:x.revision};
 assert.equal((await post({action:'complete',items:[ref,ref]})).status,400);
 assert.equal((await post({action:'complete',items:[{...ref,total:99}]})).status,400);
 globalThis.animeUser='bob';assert.equal((await post({action:'complete',items:[ref]})).status,409);globalThis.animeUser='alice';
});
await test('concurrent revision change rolls back the whole completion and its activity',async()=>{
 const before=(await load()).library.filter(x=>['kitsu-1','kitsu-5'].includes(x.media.id)),eventCount=(await load()).activity.length;
 const original=globalThis.animeEnv.DB.batch;
 globalThis.animeEnv.DB.batch=async statements=>{
  db.prepare('UPDATE anime_library SET revision=revision+1 WHERE user=? AND id=?').run('alice','kitsu-5');
  return original(statements);
 };
 try{assert.equal((await post({action:'complete',items:before.map(x=>({id:x.media.id,revision:x.revision}))})).status,409);}
 finally{globalThis.animeEnv.DB.batch=original;}
 const after=await load();assert.equal(after.activity.length,eventCount);
 assert.equal(after.library.find(x=>x.media.id==='kitsu-1').revision,before.find(x=>x.media.id==='kitsu-1').revision);
});
await test('new library defaults remain compatible with old preferences and persist',async()=>{
 assert.equal(model.prefsSchema.parse({name:'Old profile'}).groupSeasons,true);
 assert.equal(model.prefsSchema.parse({}).librarySort,'added');
 assert.equal((await post({action:'prefs',value:{...(await load()).prefs,groupSeasons:false,librarySort:'title'}})).status,200);
 const p=(await load()).prefs;assert.equal(p.groupSeasons,false);assert.equal(p.librarySort,'title');
});
await test('new manual anime opens in editing mode with a return-to-view action',async()=>{
 const {default:Details}=await mod('details');const a=await load();
 const html=renderToStaticMarkup(createElement(Details,{media:model.mediaSchema.parse({id:'local-new-mode-test',title:'Nueva ficha'}),archive:a,save(){},remove(){},back(){},open(){},favoriteCharacter(){},complete(){}}));
 assert.ok(html.includes('Modo edición'));assert.ok(html.includes('Volver a vista'));assert.ok(html.includes('<form'));assert.ok(html.includes('Añadir a mi biblioteca'));
});
await test('add seasons directly to a saved anime and preserve parent tracking',async()=>{
 const first=entry('local-season-parent');first.media.title='Direct seasons';first.personal.watched=3;first.personal.notes='Keep me';
 assert.equal((await post({action:'save',item:first})).status,200);
 let parent=(await load()).library.find(x=>x.media.id===first.media.id);
 assert.equal((await post({action:'add-season',parent:parent.media.id,revision:parent.revision,media:entry('local-season-two').media})).status,200);
 let a=await load();parent=a.library.find(x=>x.media.id===first.media.id);
 const second=a.library.find(x=>x.media.id==='local-season-two');
 assert.equal(parent.personal.group,'Direct seasons');assert.equal(second.personal.group,parent.personal.group);
 assert.equal(parent.personal.watched,3);assert.equal(parent.personal.notes,'Keep me');assert.equal(second.personal.watched,0);
 assert.equal((await post({action:'add-season',parent:parent.media.id,revision:parent.revision,media:entry('local-season-three').media})).status,200);
 a=await load();assert.equal(model.groups(a.library).find(g=>g.some(x=>x.media.id===parent.media.id)).length,3);
});
await test('duplicate stale and foreign season additions make no partial changes',async()=>{
 const parent=(await load()).library.find(x=>x.media.id==='local-season-parent');
 const action={action:'add-season',parent:parent.media.id,revision:parent.revision,media:entry('local-season-two').media};
 assert.equal((await post(action)).status,409);
 assert.equal((await load()).library.find(x=>x.media.id===parent.media.id).revision,parent.revision);
 assert.equal((await post({...action,revision:1,media:entry('local-rejected-season').media})).status,409);
 globalThis.animeUser='bob';
 assert.equal((await post({...action,media:entry('local-rejected-season').media})).status,409);
 globalThis.animeUser='alice';
 assert.ok(!(await load()).library.some(x=>x.media.id==='local-rejected-season'));
});
await test('principal anime metadata is independent of season metadata and revisions',async()=>{
 const a=await load(),s=a.series.find(x=>x.id===a.library.find(x=>x.media.id==='local-season-parent').personal.seriesId);
 assert.ok(s);const value={...s,title:'Título principal',synopsis:'General',poster:'https://example.com/cover.jpg'};
 assert.equal((await post({action:'series',value})).status,200);assert.equal((await post({action:'series',value})).status,409);
 const b=await load();assert.equal(b.series.find(x=>x.id===s.id).title,'Título principal');assert.equal(b.library.find(x=>x.media.id==='local-season-parent').media.title,'Direct seasons');
 globalThis.animeUser='bob';assert.equal((await post({action:'series',value})).status,409);globalThis.animeUser='alice';
});
await test('full restore preserves every section and rejects broken references without writes',async()=>{
 const a=await load(),backup={version:2,...a};
 assert.equal((await post({action:'restore',value:{...backup,series:[]}})).status,400);
 assert.equal((await post({action:'restore',value:{...backup,library:[...backup.library,backup.library[0]]}})).status,400);
 assert.deepEqual(await load(),a);
 assert.equal((await post({action:'prefs',value:{...a.prefs,name:'Changed'}})).status,200);
 assert.equal((await post({action:'restore',value:backup})).status,200);
 const b=await load();assert.deepEqual(b.prefs,a.prefs);assert.deepEqual(b.characters,a.characters);assert.deepEqual(b.shelves,a.shelves);assert.deepEqual(b.activity,a.activity);
 for(const x of a.library){const y=b.library.find(y=>y.media.id===x.media.id);assert.deepEqual(y.media,x.media);assert.deepEqual(y.personal,x.personal);assert.ok(y.revision>x.revision);}
 const row=a.library[0];assert.equal((await post({action:'save',item:row})).status,409);
});
await test('restore transaction rolls back on a storage failure',async()=>{
 const a=await load(),original=globalThis.animeEnv.DB.batch;
 globalThis.animeEnv.DB.batch=async queries=>original([...queries,statement('INSERT INTO nonexistent_restore_table VALUES(1)')]);
 try{assert.equal((await post({action:'restore',value:{version:2,...a,prefs:{...a.prefs,name:'Must rollback'}}})).status,500);}finally{globalThis.animeEnv.DB.batch=original;}
 assert.deepEqual(await load(),a);
});
console.log(`\n${passed} anime tests passed`);


