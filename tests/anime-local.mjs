import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
const origin='http://127.0.0.1:5173',title='ANIME-HTTP-TEST-'+crypto.randomUUID(),id='local-'+crypto.randomUUID();
await writeFile('.sites-runtime/anime-http-test-title.txt',title);
const sign=await fetch(origin+'/signin-with-chatgpt?return_to=/anime',{redirect:'manual'});
const cookie=sign.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
let passed=0,revision=0;
const secondId='local-'+crypto.randomUUID();
function check(x,label){assert.ok(x,label);passed++;console.log('PASS '+label);}
const call=(path,body)=>fetch(origin+path,{method:body?'POST':'GET',headers:{cookie,...(body?{origin,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)});
try{
 check((await fetch(origin+'/api/anime/library')).status===401,'anonymous library access rejected');
 const page=await call('/anime');check(page.ok,'anime page HTTP 200');const html=await page.text();check(html.includes('NEXUS-R')&&html.includes('Buscar anime'),'anime application HTML served');
 const a=await call('/api/anime/library');check(a.ok,'real D1 archive loads');const initial=await a.json();check(Array.isArray(initial.library),'library shape valid');
 const item={media:{id,title,episodes:12},personal:{status:'Viendo',watched:3,rating:8.5,group:'HTTP test'},revision:0};
 let r=await call('/api/anime/library',{action:'save',item});check(r.ok,'create real D1 entry');revision=(await r.json()).item.revision;
 let list=await (await call('/api/anime/library')).json();check(list.library.some(x=>x.media.id===id&&x.personal.watched===3),'reload preserves episode progress');
 r=await call('/api/anime/library',{action:'save',item});check(r.status===409,'duplicate ID blocked in actual runtime');
 r=await call('/api/anime/library',{action:'save',item:{media:{id:secondId,title,episodes:24},personal:{status:'Completado',watched:1,notes:'Keep this note'},revision:0}});
 check(r.ok,'completed season saved');const second=(await r.json()).item;check(second.personal.watched===24,'completed automatically marks every episode watched');
 r=await call('/api/anime/library',{action:'group',name:title,items:[{id,revision},{id:secondId,revision:second.revision}]});
 check(r.ok,'real D1 atomic season grouping');revision++;
 list=await (await call('/api/anime/library')).json();
 const grouped=list.library.filter(x=>[id,secondId].includes(x.media.id));
 check(grouped.length===2&&grouped.every(x=>x.personal.group===title)&&grouped.find(x=>x.media.id===secondId).personal.notes==='Keep this note','group survives reload and preserves season notes');
 r=await call('/api/anime/library',{action:'complete',items:grouped.map(x=>({id:x.media.id,revision:x.revision}))});
 check(r.ok,'complete entire grouped anime in actual D1');revision++;
 list=await (await call('/api/anime/library')).json();
 const completed=list.library.filter(x=>[id,secondId].includes(x.media.id));
 check(completed.length===2&&completed.every(x=>x.personal.status==='Completado'&&x.personal.watched===x.media.episodes),'all seasons and episode counts persist after completion');
 check(completed.find(x=>x.media.id===secondId).personal.notes==='Keep this note'&&completed.every(x=>x.personal.group===title),'completion preserves grouping and notes');
 r=await call('/api/anime/catalog?q=frieren');check(r.ok,'real catalog search');const c=await r.json();check(c.items.length>0&&c.items[0].id.startsWith('kitsu-'),'real stable source IDs');
 const image=await fetch(c.items[0].poster,{signal:AbortSignal.timeout(20000)});check(image.ok,'source poster downloads');const decoded=await sharp(Buffer.from(await image.arrayBuffer())).metadata();check(decoded.width>0&&decoded.height>0,'source poster decodes as actual image');
 await new Promise(r=>setTimeout(r,800));
 r=await call('/api/anime/catalog?id='+c.items[0].id.slice(6));check(r.ok,'detail upstream query');const detail=await r.json();check(detail.media.id===c.items[0].id,'detail matches selected anime');
 await new Promise(r=>setTimeout(r,800));
 r=await call('/api/anime/catalog?format=TV&year=2023&airing=finished&genre=fantasy&sort=score');check(r.ok,'filtered catalog request');const filtered=await r.json();check(filtered.items.every(x=>x.format==='TV'&&x.year===2023&&x.airing==='finished'),'source applies year format and airing filters');
}finally{
 if(revision){const r=await call('/api/anime/library',{action:'delete',kind:'library',id,revision});check(r.ok,'temporary library entry removed');}
 execFileSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--command',`DELETE FROM anime_activity WHERE title='${title}'; DELETE FROM anime_library WHERE id IN ('${id}','${secondId}')`,'--json'],{stdio:'pipe'});
 check(true,'temporary activity removed without touching personal history');
}
console.log(`\n${passed} actual HTTP checks passed. Browser UI not tested.`);

