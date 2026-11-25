import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
for(const name of ['lib/gaming','lib/preload','lib/artwork','lib/scan-library','gaming-dashboard']){
 await build({entryPoints:['app/'+name+(name==='gaming-dashboard'?'.tsx':'.ts')],outfile:'.sites-runtime/'+name.split('/').pop()+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
}
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/'+name+'.mjs')));
const {createImageQueue}=await mod('preload');
const {artworkCandidates}=await mod('artwork');
const {gamingGroup,gamingRankings,sortGames}=await mod('gaming'),{scanLibrary}=await mod('scan-library');
const {default:Dashboard}=await mod('gaming-dashboard');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}
const game=(id,hours=0,unlocked=0,total=10,state='verified')=>({id,title:id,kind:'game',platform:'Steam',status:'Pendiente',hours,achievements:{state,unlocked,total}});
await test('categories partition library with perfect taking precedence',()=>{
 assert.equal(gamingGroup(game('new')),'No jugados');
 assert.equal(gamingGroup(game('one minute',1/60)),'En progreso');
 assert.equal(gamingGroup(game('unlocked',0,1)),'En progreso');
 assert.equal(gamingGroup(game('perfect',0,10)),'100 %');
 assert.equal(gamingGroup(game('no achievements',2,0,0)),'En progreso');
 assert.equal(gamingGroup(game('private',2,10,10,'unavailable')),'En progreso');
 assert.equal(gamingGroup({...game('manual'),status:'Completado'}),'No jugados');
 assert.equal(gamingGroup({...game('psn'),platform:'PlayStation',status:'Completado'}),'En progreso');
});
await test('hours sort numerically and omit unplayed games',()=>{
 const entries=[game('2',2),game('100',100),game('10',10),game('0')];
 assert.deepEqual(gamingRankings(entries).mostPlayed.map(e=>e.id),['100','10','2']);
 assert.equal(entries[0].id,'2');
});
await test('closest sorts by percentage then remaining, excludes invalid and perfect',()=>{
 const entries=[game('80',2,8,10),game('90-big',2,90,100),game('90-small',2,9,10),game('perfect',2,10),game('private',2,9,10,'unavailable'),game('zero',2,0,0),game('unstarted',0),{...game('psn',2,9),platform:'PlayStation'}];
 assert.deepEqual(gamingRankings(entries).closest.map(e=>e.id),['90-small','90-big','80']);
});
await test('manual scan drains every batch and forces only once',async()=>{
 const forces=[],events=[];let i=0;
 const batches=[{checked:8,remaining:9,unavailable:2},{checked:8,remaining:1,unavailable:1},{checked:1,remaining:0,unavailable:0}];
 const done=await scanLibrary(async force=>{forces.push(force);return batches[i++];},async p=>events.push(p),true,async()=>{});
 assert.deepEqual(forces,[true,false,false]);assert.equal(done.checked,17);assert.equal(done.unavailable,3);assert.equal(done.total,17);assert.equal(events[1].remaining,1);
});
await test('automatic tick resumes without invalidating saved results',async()=>{
 let calls=0;await scanLibrary(async force=>{assert.equal(force,false);calls++;return {checked:8,remaining:50,unavailable:0};},async()=>{},false);
 assert.equal(calls,1);
});
await test('manual scan propagates failures and rejects stalled or malformed batches',async()=>{
 await assert.rejects(()=>scanLibrary(async()=>{throw new Error('Steam failure');},async()=>{},true),/Steam failure/);
 await assert.rejects(()=>scanLibrary(async()=>({checked:0,remaining:1,unavailable:0}),async()=>{},true),/avanzar/);
 await assert.rejects(()=>scanLibrary(async()=>({checked:undefined,remaining:0,unavailable:0}),async()=>{},true),/incompleta/);
});
await test('manual scan stops calmly when Steam asks for a pause',async()=>{
 let calls=0;const until='2030-01-01T00:00:00.000Z';
 const result=await scanLibrary(async()=>++calls===1?{checked:8,remaining:20,unavailable:1}:{checked:0,remaining:20,unavailable:0,rateLimitedUntil:until},async()=>{},true,async()=>{});
 assert.equal(calls,2);assert.equal(result.rateLimitedUntil,until);assert.equal(result.checked,8);assert.equal(result.remaining,20);
});
await test('dashboard renders real tables, categories and remaining achievements',()=>{
 const html=renderToStaticMarkup(createElement(Dashboard,{entries:[game('Near',12,9,10),game('Perfect',20,10,10)],onOpen:()=>{},onFilter:()=>{},filter:'Todos'}));
 assert.equal((html.match(/<table>/g)||[]).length,2);
 for(const text of ['No jugados','En progreso','100 %','Más horas jugadas','Más cerca del 100 %','Faltan','90','12'])assert.ok(html.includes(text),text);
});
await test('empty dashboard avoids invented ranking data',()=>{
 const html=renderToStaticMarkup(createElement(Dashboard,{entries:[],onOpen:()=>{},onFilter:()=>{},filter:'Todos'}));
 assert.ok(html.includes('Todavía no hay horas'));assert.ok(!html.includes('<tbody>'));
});
await test('library order is alphabetical and independent of sync arrival order',()=>{const entries=[game('Zulu'),game('Beta'),game('Alpha')];assert.deepEqual(sortGames(entries,'title').map(e=>e.id),['Alpha','Beta','Zulu']);assert.deepEqual(sortGames([...entries].reverse(),'title').map(e=>e.id),['Alpha','Beta','Zulu']);assert.equal(entries[0].id,'Zulu');});
await test('sort options use numeric hours and verified incomplete achievement progress',()=>{const entries=[game('Low',2,1,10),game('High',10,9,10),game('Perfect',100,10,10),game('Unavailable',4,9,10,'unavailable')];assert.equal(sortGames(entries,'hours')[0].id,'Perfect');assert.equal(sortGames(entries,'progress')[0].id,'High');});
await test('Steam art replaces guessed paths but preserves custom covers first',()=>{const old='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/123/library_600x900.jpg';assert.equal(artworkCandidates(old,123)[0],'/api/steam-art?appid=123&v=4');assert.equal(artworkCandidates('/api/files?key=mine',123)[0],'/api/files?key=mine');assert.deepEqual(artworkCandidates('https://example.com/anime.jpg'),['https://example.com/anime.jpg']);assert.deepEqual(artworkCandidates(''),[]);});

await test('startup image queue deduplicates URLs and bounds simultaneous loads',async()=>{
 let active=0,maxActive=0;const loaded=[];let finish;const done=new Promise(resolve=>finish=resolve);
 const queue=createImageQueue(async url=>{active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,5));loaded.push(url);active--;},(count,total)=>{if(count===3&&total===3)finish();},2);
 queue.add(['a','b','a']);queue.add(['b','c']);await done;
 assert.equal(maxActive,2);assert.deepEqual(loaded.sort(),['a','b','c']);queue.stop();
});
await test('startup image failures are counted without blocking the rest',async()=>{
 let finish;const done=new Promise(resolve=>finish=resolve);let last;
 const queue=createImageQueue(async url=>{if(url==='bad')throw new Error('404');},(count,total,failed)=>{last={count,total,failed};if(count===total&&total===2)finish();});
 queue.add(['bad','good']);await done;assert.deepEqual(last,{count:2,total:2,failed:1});queue.stop();
});
await test('leaving the app stops queued image work',async()=>{
 let release;const blocker=new Promise(resolve=>release=resolve);const loaded=[];
 const queue=createImageQueue(async url=>{loaded.push(url);await blocker;},()=>{},1);
 queue.add(['first','second']);await Promise.resolve();queue.stop();release();await new Promise(r=>setTimeout(r,0));assert.deepEqual(loaded,['first']);
});
console.log(passed+' Gaming tests passed.');



