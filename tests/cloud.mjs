// NEXUS-R en internet: Cloudflare Access (JWT), cuentas por persona, perfiles y vínculo con
// Bunker Diario. Sin red: el JWT se firma aquí con una clave RSA generada para la prueba.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,createSign} from 'node:crypto';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const out='.sites-runtime/cloud-test/';
const files={auth:'build/cloud-auth.ts',cloud:'app/lib/cloud.ts',boxes:'app/cloud-boxes.tsx',bunker:'app/lib/bunker.ts',level:'app/level-view.tsx',guide:'app/tutorial.tsx'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:out+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve(out+name+'.mjs')).href);
const A=await mod('auth'),C=await mod('cloud');
const {AccountBox,WelcomeCard}=await mod('boxes');
const B=await mod('bunker');
const {SidebarLevel}=await mod('level');
const G=await mod('guide');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const TEAM='miki',ISS='https://miki.cloudflareaccess.com',AUD='a'.repeat(64);
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'k1',alg:'RS256',use:'sig'};
const other=generateKeyPairSync('rsa',{modulusLength:2048});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims,{kid='k1',key=privateKey,alg='RS256'}={}){
 const head=b64({alg,kid,typ:'JWT'}),body=b64(claims);
 const sig=createSign('RSA-SHA256').update(head+'.'+body).sign(key).toString('base64url');
 return head+'.'+body+'.'+sig;
}
const now=Date.UTC(2026,10,30,20);const sec=Math.floor(now/1000);
const good={iss:ISS,aud:[AUD],email:'Miki@Example.com',sub:'u-1',exp:sec+3600,iat:sec,nbf:sec};
let certCalls=0;
const fetcher=async url=>{certCalls++;assert.equal(String(url),ISS+'/cdn-cgi/access/certs');return new Response(JSON.stringify({keys:[jwk]}),{headers:{'content-type':'application/json'}});};
const env={NEXUS_AUTH:'access',ACCESS_TEAM:TEAM,ACCESS_AUD:AUD};
const reqAt=(path,headers={})=>new Request('https://nexus-r.miki.workers.dev'+path,{headers});

await test('Access JWT: valid token accepted; wrong key, audience, issuer, expiry or algorithm rejected',async()=>{
 A.resetKeyCache();
 const ok=await A.verifyAccessJwt(jwt(good),{team:TEAM,aud:AUD,now,fetcher});
 assert.equal(ok.email,'miki@example.com');assert.equal(ok.iss,ISS);
 const bad=async(t,label)=>assert.equal(await A.verifyAccessJwt(t,{team:TEAM,aud:AUD,now,fetcher}),null,label);
 await bad(jwt(good,{key:other.privateKey}),'firmado con otra clave');
 await bad(jwt({...good,aud:['otra-app']}),'otra aplicación de Access');
 await bad(jwt({...good,iss:'https://evil.cloudflareaccess.com'}),'otro equipo');
 await bad(jwt({...good,exp:sec-10}),'caducado');
 await bad(jwt({...good,nbf:sec+600}),'todavía no vale');
 await bad(jwt({...good,email:undefined}),'sin email');
 await bad(jwt(good,{kid:'nope'}),'clave desconocida');
 await bad(jwt(good).split('.').slice(0,2).join('.')+'.','sin firma');
 const parts=jwt(good).split('.');await bad(b64({alg:'none',kid:'k1'})+'.'+parts[1]+'.','alg none');
 const tampered=jwt(good).split('.');tampered[1]=b64({...good,email:'otra@persona.com'});await bad(tampered.join('.'),'contenido cambiado');
 assert.equal(A.teamOrigin('miki.cloudflareaccess.com'),ISS);assert.equal(A.teamOrigin('https://MIKI.cloudflareaccess.com/'),ISS);
 assert.throws(()=>A.teamOrigin('evil.com/x?y'),/no válido/);
});

await test('keys are cached (resolved values only); an unknown kid refetches at most once a minute',async()=>{
 A.resetKeyCache();certCalls=0;
 await A.verifyAccessJwt(jwt(good),{team:TEAM,aud:AUD,now,fetcher});
 await A.verifyAccessJwt(jwt(good),{team:TEAM,aud:AUD,now:now+1000,fetcher});
 assert.equal(certCalls,1);
 await A.verifyAccessJwt(jwt(good,{kid:'rotated'}),{team:TEAM,aud:AUD,now,fetcher});
 assert.equal(certCalls,1,'unknown kid right after a fetch: no refetch (at most one per minute)');
 await A.verifyAccessJwt(jwt(good,{kid:'rotated'}),{team:TEAM,aud:AUD,now:now+120000,fetcher});
 assert.equal(certCalls,2,'a minute later: one forced refresh for a rotated key');
});

await test('each email is its own account: stable id from the email, forged identity headers removed',async()=>{
 A.resetKeyCache();
 const id=await A.cloudUserId(' Miki@Example.com ');
 assert.match(id,/^cf_[0-9a-f]{32}$/);assert.equal(id,await A.cloudUserId('miki@example.com'));
 assert.notEqual(id,await A.cloudUserId('amigo@example.com'));
 const r=await A.authenticate(reqAt('/api/entries',{'cf-access-jwt-assertion':jwt(good),'oai-authenticated-user-id':'local_seedy'}),env,{now,fetcher});
 assert.ok(r instanceof Request);assert.equal(r.headers.get('oai-authenticated-user-id'),id);assert.equal(r.headers.get('oai-authenticated-user-email'),'miki@example.com');
 const cookie=await A.authenticate(reqAt('/',{cookie:'a=1; CF_Authorization='+jwt({...good,email:'amigo@example.com'})}),env,{now,fetcher});
 assert.equal(cookie.headers.get('oai-authenticated-user-email'),'amigo@example.com','the Access cookie works too');
 const none=await A.authenticate(reqAt('/api/entries',{'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'}),env,{now,fetcher});
 assert.equal(none.headers.get('oai-authenticated-user-id'),null,'without Access there is no identity, whatever the headers say');
 const forged=await A.authenticate(reqAt('/api/entries',{'cf-access-jwt-assertion':jwt(good,{key:other.privateKey})}),env,{now,fetcher});
 assert.equal(forged.headers.get('oai-authenticated-user-id'),null);
});

await test('modes: unconfigured deploy lets nobody in; localhost and vite dev keep the local simulator',async()=>{
 const forgedHeaders={'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'};
 const deployed=await A.authenticate(reqAt('/',forgedHeaders),{});
 assert.equal(deployed.headers.get('oai-authenticated-user-id'),null);
 const local=await A.authenticate(new Request('http://127.0.0.1:8787/',{headers:forgedHeaders}),{});
 assert.equal(local.headers.get('oai-authenticated-user-id'),'local_seedy');
 const dev=new Request('http://100.101.102.103:5173/',{headers:forgedHeaders});assert.equal(await A.authenticate(dev,{},{dev:true}),dev,'vite dev: the gate and simulator already decided');
 const missing=await A.authenticate(reqAt('/'),{NEXUS_AUTH:'access'});
 assert.ok(missing instanceof Response);assert.equal(missing.status,503);
});

await test('sign-in, sign-out and the Bunker sync path under Access',async()=>{
 const si=await A.authenticate(reqAt('/signin-with-chatgpt?return_to=/?s=movie',{'cf-access-jwt-assertion':jwt(good)}),env,{now,fetcher});
 assert.equal(si.status,302);assert.equal(si.headers.get('location'),'/?s=movie');
 const evil=await A.authenticate(reqAt('/signin-with-chatgpt?return_to=//evil.com',{'cf-access-jwt-assertion':jwt(good)}),env,{now,fetcher});
 assert.equal(evil.headers.get('location'),'/');
 const so=await A.authenticate(reqAt('/signout-with-chatgpt'),env,{now,fetcher});assert.equal(so.headers.get('location'),'/cdn-cgi/access/logout');
 const sync=await A.authenticate(new Request('https://nexus-r.miki.workers.dev/api/bunker/sync',{method:'POST',headers:{authorization:'Bearer x','oai-authenticated-user-id':'local_seedy'}}),env,{now,fetcher});
 assert.ok(sync instanceof Request);assert.equal(sync.headers.get('oai-authenticated-user-id'),null);assert.equal(sync.headers.get('authorization'),'Bearer x');
});

await test('profiles: nobody’s name is built in; a new PC starts as «Jugador» and is asked for a name',()=>{
 assert.deepEqual(C.profileFor('local_seedy','seedy@sites.test',null),{name:'Jugador',psn:'',saved:false});
 assert.deepEqual(C.profileFor('local_seedy','seedy@sites.test',{name:'Lucía',psn:'lu_ps5'}),{name:'Lucía',psn:'lu_ps5',saved:true});
 assert.deepEqual(C.profileFor('cf_1','ana.garcia@example.com',null),{name:'Ana garcia',psn:'',saved:false});
 assert.deepEqual(C.profileFor('cf_1','x@y.z',{name:'Ana',psn:'ana_99'}),{name:'Ana',psn:'ana_99',saved:true});
 assert.deepEqual(C.profileFor('cf_1','pepe@y.z',{name:'',psn:''}),{name:'Pepe',psn:'',saved:true});
 const welcome=renderToStaticMarkup(createElement(WelcomeCard,{profile:{name:'Jugador',psn:'',email:'',cloud:false,saved:false},saved(){}}));
 assert.match(welcome,/Bienvenido a tu NEXUS/);assert.match(welcome,/solo en este PC/);assert.match(welcome,/value=""/,'empty name box, not «Jugador»');
 for(const f of ['app/nexus.tsx','app/recap.tsx','app/level-view.tsx','app/lib/cloud.ts','app/anime/model.ts','drizzle/0006_cloud.sql'])
  assert.doesNotMatch(readFileSync(f,'utf8'),/Miki|miki48v/,f+' has no owner name');
 assert.ok(!C.profileSchema.safeParse({name:'A',psn:'x y'}).success);assert.ok(!C.profileSchema.safeParse({name:'A'.repeat(41),psn:''}).success);
 const html=renderToStaticMarkup(createElement(AccountBox,{profile:{name:'Ana',psn:'',email:'ana@example.com',cloud:true},saved(){}}));
 assert.match(html,/ana@example\.com/);assert.match(html,/propio NEXUS/);assert.match(html,/Cerrar sesión/);
 assert.doesNotMatch(renderToStaticMarkup(createElement(AccountBox,{profile:{name:'Miki',psn:'miki48v',email:'',cloud:false},saved(){}})),/Cerrar sesión/,'local: no sign-out');
 const side=renderToStaticMarkup(createElement(SidebarLevel,{data:{level:3,rank:'Novato',progress:.5,xp:0,next:0,sources:[]},open(){},name:'Ana'}));
 assert.match(side,/<b>Ana<\/b>/);assert.match(side,/>A<span>3/);
});

await test('Bunker link key: NEXUS1.<origin>.<token>, https only; tokens, photos and freshness',async()=>{
 const t=C.newToken();assert.match(t,C.tokenShape);assert.notEqual(t,C.newToken());
 const key=C.linkKey('https://nexus-r.miki.workers.dev',t);
 assert.deepEqual(C.parseLinkKey(key),{origin:'https://nexus-r.miki.workers.dev',token:t});
 assert.equal(C.parseLinkKey(C.linkKey('http://nexus.example',t)),null,'never over http');
 assert.equal(C.parseLinkKey(C.linkKey('https://nexus.example/path',t)),null,'origin only');
 assert.equal(C.parseLinkKey(key.slice(0,-1)),null);
 assert.equal(await C.sha256('abc'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 assert.equal(C.bearer(new Request('https://x',{headers:{authorization:'Bearer '+t}})),t);assert.equal(C.bearer(new Request('https://x',{headers:{authorization:'Bearer '+t+'x'}})),null);
 for(const ok of ['2026-11-30_115333_pesaje.jpg','a.PNG','x.jpeg'])assert.ok(C.safePhoto(ok),ok);
 for(const bad of ['../a.jpg','a/b.jpg','a.gif','.jpg','a..b.jpg','x'.repeat(130)+'.jpg'])assert.ok(!C.safePhoto(bad),bad);
 assert.equal(C.photoKey('cf_ab','a.jpg'),'bunker/cf_ab/a.jpg');
 assert.deepEqual(C.photosIn({peso:[{foto:'a.jpg'},{foto:null},{foto:'a.jpg'},{foto:'../x.jpg'},{foto:'b.png'}]}),['a.jpg','b.png']);
 assert.equal(C.snapshotLive(new Date(now-19*60000).toISOString(),now),true);assert.equal(C.snapshotLive(new Date(now-21*60000).toISOString(),now),false);assert.equal(C.snapshotLive(null,now),false);
 assert.equal(B.photoUrl('a b.jpg',true),'/api/bunker?foto=a%20b.jpg');assert.equal(B.photoUrl('a b.jpg'),'/__nexus/bunker/v1/foto/a%20b.jpg');
});

await test('wiring: worker entry, migration 0006, routes and launcher',()=>{
 const worker=readFileSync('build/sites-worker.ts','utf8');assert.match(worker,/await authenticate\(incoming, env/);assert.match(worker,/if \(request instanceof Response\) return request;/);
 const sql=readFileSync('drizzle/0006_cloud.sql','utf8');for(const t of ['profiles','bunker_links','bunker_snapshots'])assert.match(sql,new RegExp('CREATE TABLE IF NOT EXISTS '+t));
 assert.doesNotMatch(sql,/DROP|DELETE|ALTER/i,'additive only');
 assert.match(readFileSync('scripts/abrir-nexus.ps1','utf8'),/0006_cloud\.sql/);
 const sync=readFileSync('app/api/bunker/sync/route.ts','utf8');assert.match(sync,/token_hash=\?/);assert.match(sync,/photosIn\(data\)\.includes\(name\)/,'only photos the summary uses');
 const me=readFileSync('app/api/bunker/route.ts','utf8');assert.match(me,/authorize\(req\)/);
});

await test('moving the local archive to an account: user, R2 keys and long texts under D1’s 100 KB limit',async()=>{
 const M=await import(pathToFileURL(resolve('scripts/nube/migrar.mjs')).href);
 const to=M.cloudUserId('Miki@Example.com ');
 assert.equal(to,await A.cloudUserId('miki@example.com'),'same id as the Worker computes');
 const uuid='2895e2bd-e130-4ef7-824e-c59d3d59ab7d';
 const rows=[{user:'local_seedy',id:'s1',kind:'story',data:JSON.stringify({cover:'/api/files?key=local_seedy%2F'+uuid,title:"L'Odisea"}),updated:'x'}];
 const [ins]=M.statements('records',rows,'local_seedy',to);
 assert.ok(!ins.includes('local_seedy'));assert.ok(ins.includes(to+'%2F'+uuid));assert.ok(ins.includes("L''Odisea"),'quotes escaped');
 assert.deepEqual(M.keysIn(rows),['local_seedy/'+uuid]);
 assert.equal(M.rewrite('local_seedy/'+uuid,'local_seedy',to),to+'/'+uuid);
 const body='palabra '.repeat(30000);
 const chap=M.statements('story_chapters',[{user:'local_seedy',id:'c1',story:'s1',position:1,title:'Uno',body,words:30000,status:'Borrador',created:'a',updated:'b',revision:3}],'local_seedy',to,60000);
 assert.ok(chap.length>4);assert.ok(chap.every(s=>s.length<100000),'every statement under 100 KB');
 assert.match(chap[1],/^UPDATE story_chapters SET body=body\|\|'/);assert.match(chap[1],new RegExp("WHERE user='"+to+"' AND id='c1';$"));
 const rebuilt=chap.slice(1).map(s=>s.match(/\|\|'(.*)' WHERE/s)[1]).join('');assert.equal(rebuilt,body);
 assert.throws(()=>M.statements('steam_connections',[],'a','b'),/desconocida/,'the Steam key never leaves this PC');
 assert.equal(M.chunks(['a'.repeat(10),'b'.repeat(10),'c'],15).length,2);
 assert.equal(M.sniff(Buffer.from('%PDF-1.7')),'application/pdf');assert.equal(M.sniff(Buffer.from([0xff,0xd8,0xff,0xe0])),'image/jpeg');
});

await test('guide: ten steps, each says where your data goes, and it can be opened from three places',()=>{
 assert.equal(G.GUIDE_STEPS.length,10);
 const targets=new Set(['home','game','movie','discipline','chronicle','report','connections','data','/anime','/stories']);
 for(const st of G.GUIDE_STEPS){assert.ok(st.body.length&&st.data.length>10,st.title);if(st.action)assert.ok(targets.has(st.action.target),st.action.target);}
 const last=G.GUIDE_STEPS.at(-1).body.join(' ');assert.ok(last.includes('.wrangler\\state'));assert.ok(last.includes('.dev.vars'));
 const html=renderToStaticMarkup(createElement(G.default,{close(){},go(){}}));
 assert.ok(html.includes('role="dialog"'));assert.ok(html.includes('GUÍA · 1 / 10'));assert.ok(html.includes('DÓNDE PONER TUS DATOS'));assert.equal(html.split('aria-label="Paso ').length-1,10);
 const nx=readFileSync('app/nexus.tsx','utf8');
 for(const t of ["id:'guide',label:'Abrir la guía'",'aria-label="Abrir la guía"','<CircleHelp size={17}/> Guía','p.saved&&!guideSeen())setGuide(true)'])assert.ok(nx.includes(t),t);
});

console.log(passed+' cloud tests passed.');
