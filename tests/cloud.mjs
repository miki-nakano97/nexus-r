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
const files={google:'build/google-auth.ts',landing:'app/landing.tsx',auth:'build/cloud-auth.ts',cloud:'app/lib/cloud.ts',boxes:'app/cloud-boxes.tsx',bunker:'app/lib/bunker.ts',level:'app/level-view.tsx',guide:'app/tutorial.tsx'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:out+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve(out+name+'.mjs')).href);
const A=await mod('auth'),C=await mod('cloud');
const {AccountBox,WelcomeCard}=await mod('boxes');
const B=await mod('bunker');
const {SidebarLevel}=await mod('level');
const G=await mod('guide');
const GA=await mod('google'),L=await mod('landing');
import {createHash} from 'node:crypto';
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

await test('wiring: worker entry, migrations 0006 and 0007, routes and launcher',()=>{
 const acc=readFileSync('drizzle/0007_accounts.sql','utf8');assert.match(acc,/CREATE TABLE IF NOT EXISTS accounts \(user TEXT PRIMARY KEY, created TEXT NOT NULL, last_seen TEXT NOT NULL\)/);
 assert.doesNotMatch(acc.replace(/^--.*$/gm,''),/DROP|DELETE|ALTER|email|name/i,'additive, and no email or name stored');
 assert.match(readFileSync('scripts/abrir-nexus.ps1','utf8'),/0007_accounts\.sql/);assert.match(readFileSync('scripts/nube/desplegar.mjs','utf8'),/0007_accounts\.sql/);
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

// ── «Entrar con Google» (14/12/2026) ─────────────────────────────────────────────────────────────
const CLIENT='1234567890-abcdef.apps.googleusercontent.com',SECRET='s'.repeat(48);
const genv={NEXUS_AUTH:'google',GOOGLE_CLIENT_ID:CLIENT,GOOGLE_CLIENT_SECRET:'client-secret-de-prueba',SESSION_SECRET:SECRET};
const SITE='https://nexus-r.example.workers.dev';
const at=(path,headers={},init={})=>new Request(SITE+path,{headers,...init});
const cookiesOf=res=>res.headers.getSetCookie();
const cookieValue=(res,name)=>{const c=cookiesOf(res).find(x=>x.startsWith(name+'='));return c?c.slice(name.length+1).split(';')[0]:null;};
const gclaims=(nonce,over={})=>({iss:'https://accounts.google.com',aud:CLIENT,azp:CLIENT,sub:'1098765',email:'Ana.Lopez@Gmail.com',email_verified:true,name:'Ana López',given_name:'Ana',nonce,iat:sec,exp:sec+3600,...over});
/** Un Google de mentira: el punto de canje devuelve el id_token que diga la prueba y publica la clave de la prueba. */
function fakeGoogle(idTokenFor,{tokenStatus=200}={}){
 const calls=[];
 const f=async(url,init={})=>{
  calls.push({url:String(url),init});
  if(String(url)===GA.GOOGLE_CERTS)return new Response(JSON.stringify({keys:[jwk]}),{headers:{'content-type':'application/json'}});
  if(String(url)===GA.GOOGLE_TOKEN){const body=new URLSearchParams(init.body);return new Response(JSON.stringify({id_token:idTokenFor(body)}),{status:tokenStatus,headers:{'content-type':'application/json'}});}
  throw new Error('petición inesperada: '+url);
 };
 f.calls=calls;return f;
}
/** Hace la ida (hasta Google) y devuelve lo que el navegador llevaría de vuelta. */
async function begin(path='/signin-with-chatgpt?return_to=/?s=movie'){
 const res=await A.authenticate(at(path),genv,{now});
 const to=new URL(res.headers.get('location'));
 return {res,to,state:to.searchParams.get('state'),nonce:to.searchParams.get('nonce'),entry:GA.STATE_COOKIE+'='+cookieValue(res,GA.STATE_COOKIE)};
}

await test('Google sign-in: the way out carries state, nonce and PKCE, and a signed 10-minute cookie',async()=>{
 const {res,to,state,nonce}=await begin();
 assert.equal(res.status,302);assert.equal(to.origin+to.pathname,GA.GOOGLE_AUTH);
 assert.equal(to.searchParams.get('client_id'),CLIENT);assert.equal(to.searchParams.get('redirect_uri'),SITE+'/auth/google/callback');
 assert.equal(to.searchParams.get('response_type'),'code');assert.equal(to.searchParams.get('scope'),'openid email profile','only identity: no Gmail, Drive or contacts');
 assert.equal(to.searchParams.get('code_challenge_method'),'S256');assert.ok(to.searchParams.get('code_challenge').length>=43);
 assert.ok(state.length>=32&&nonce.length>=32&&state!==nonce);
 assert.doesNotMatch(res.headers.get('location'),/client-secret-de-prueba/,'the client secret never goes to the browser');
 const set=cookiesOf(res);assert.equal(set.length,1);
 for(const flag of ['__Host-nexus_entrada=','Path=/','HttpOnly','Secure','SameSite=Lax','Max-Age=600'])assert.ok(set[0].includes(flag),flag);
 const other=await begin();assert.notEqual(other.state,state,'fresh state every time');
});

await test('Google sign-in: a verified Google account becomes its own account, with a signed session and nothing else',async()=>{
 A.resetKeyCache();
 const {state,nonce,entry,to}=await begin();
 const google=fakeGoogle(()=>jwt(gclaims(nonce)));
 const back=await A.authenticate(at('/auth/google/callback?state='+state+'&code=el-codigo',{cookie:entry}),genv,{now,fetcher:google});
 assert.equal(back.status,302);assert.equal(back.headers.get('location'),'/?s=movie','back to where the person was going');
 const token=google.calls.find(c=>c.url===GA.GOOGLE_TOKEN);const sent=new URLSearchParams(token.init.body);
 assert.equal(token.init.method,'POST');assert.equal(sent.get('code'),'el-codigo');assert.equal(sent.get('grant_type'),'authorization_code');assert.equal(sent.get('redirect_uri'),SITE+'/auth/google/callback');
 assert.equal(createHash('sha256').update(sent.get('code_verifier')).digest('base64url'),to.searchParams.get('code_challenge'),'PKCE: the verifier matches the challenge sent to Google');
 const set=cookiesOf(back);const sessionSet=set.find(c=>c.startsWith(GA.SESSION_COOKIE+'='));
 for(const flag of ['Path=/','HttpOnly','Secure','SameSite=Lax','Max-Age='+30*24*3600])assert.ok(sessionSet.includes(flag),flag);
 assert.ok(set.some(c=>c.startsWith(GA.STATE_COOKIE+'=;')&&c.includes('Max-Age=0')),'the one-time cookie is cleared');
 const session=GA.SESSION_COOKIE+'='+cookieValue(back,GA.SESSION_COOKIE);
 // Con esa cookie, la aplicación recibe la identidad; las cabeceras falsas y la propia cookie no pasan.
 const req=await A.authenticate(at('/api/entries',{cookie:'otra=1; '+session,'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'}),genv,{now:now+3600_000});
 assert.ok(req instanceof Request);
 assert.equal(req.headers.get('oai-authenticated-user-id'),await A.cloudUserId('ana.lopez@gmail.com'));
 assert.equal(req.headers.get('oai-authenticated-user-email'),'ana.lopez@gmail.com');
 assert.equal(decodeURIComponent(req.headers.get('oai-authenticated-user-full-name')),'Ana López');assert.equal(req.headers.get('oai-authenticated-user-full-name-encoding'),'percent-encoded-utf-8');
 assert.equal(req.headers.get('cookie'),'otra=1','the session cookie stops at the door');
 // La misma persona es la misma cuenta que le daría Access o el script de subida: una cuenta por email.
 const {cloudUserId}=await import(pathToFileURL(resolve('scripts/nube/migrar.mjs')).href);
 assert.equal(req.headers.get('oai-authenticated-user-id'),cloudUserId('Ana.Lopez@gmail.com'));
 // Otra persona, otra cuenta.
 const b=await begin();const back2=await A.authenticate(at('/auth/google/callback?state='+b.state+'&code=c',{cookie:b.entry}),genv,{now,fetcher:fakeGoogle(()=>jwt(gclaims(b.nonce,{email:'otra@persona.com',sub:'22',name:'Otra'})))});
 const req2=await A.authenticate(at('/',{cookie:GA.SESSION_COOKIE+'='+cookieValue(back2,GA.SESSION_COOKIE)}),genv,{now});
 assert.notEqual(req2.headers.get('oai-authenticated-user-id'),req.headers.get('oai-authenticated-user-id'));
 // Ya con sesión, «entrar» no vuelve a Google; y caducada a los 30 días, deja de valer.
 const again=await A.authenticate(at('/signin-with-chatgpt?return_to=/anime',{cookie:session}),genv,{now});assert.equal(again.headers.get('location'),'/anime');
 const late=await A.authenticate(at('/',{cookie:session}),genv,{now:now+31*24*3600_000});assert.equal(late.headers.get('oai-authenticated-user-id'),null);
});

await test('Google sign-in: anything odd on the way back ends on the front page without a session',async()=>{
 A.resetKeyCache();
 const fails=async(label,reason,make)=>{
  const s=await begin();const {path,headers,google}=await make(s);
  const res=await A.authenticate(at(path,headers),genv,{now,fetcher:google??fakeGoogle(()=>jwt(gclaims(s.nonce)))});
  assert.equal(res.status,302,label);assert.equal(res.headers.get('location'),'/?entrada='+reason,label);
  assert.equal(cookieValue(res,GA.SESSION_COOKIE),null,label+': no session');
 };
 const cb=(s,q='')=>'/auth/google/callback?state='+s.state+'&code=c'+q;
 await fails('no cookie (link opened in another browser)','caducada',s=>({path:cb(s),headers:{}}));
 await fails('state from another attempt','caducada',async s=>({path:'/auth/google/callback?state='+(await begin()).state+'&code=c',headers:{cookie:s.entry}}));
 await fails('no code','caducada',s=>({path:'/auth/google/callback?state='+s.state,headers:{cookie:s.entry}}));
 await fails('cancelled at Google','cancelada',s=>({path:'/auth/google/callback?error=access_denied&state='+s.state,headers:{cookie:s.entry}}));
 await fails('tampered entry cookie','caducada',s=>({path:cb(s),headers:{cookie:s.entry.slice(0,-3)+'AAA'}}));
 await fails('Google refuses the code','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>'x',{tokenStatus:400})}));
 await fails('token for another nonce (replayed)','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims('otro-nonce')))}));
 await fails('token for another app','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce,{aud:'999-x.apps.googleusercontent.com'})))}));
 await fails('not issued by Google','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce,{iss:'https://accounts.evil.com'})))}));
 await fails('expired token','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce,{exp:sec-5})))}));
 await fails('signed with another key','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce),{key:other.privateKey}))}));
 await fails('alg none','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>b64({alg:'none',kid:'k1'})+'.'+b64(gclaims(s.nonce))+'.')}));
 await fails('no email','error',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce,{email:undefined})))}));
 await fails('email not verified','verificar',s=>({path:cb(s),headers:{cookie:s.entry},google:fakeGoogle(()=>jwt(gclaims(s.nonce,{email_verified:false})))}));
 // La cookie de entrada caduca a los 10 minutos.
 const slow=await begin();const res=await A.authenticate(at(cb(slow),{cookie:slow.entry}),genv,{now:now+11*60_000,fetcher:fakeGoogle(()=>jwt(gclaims(slow.nonce)))});
 assert.equal(res.headers.get('location'),'/?entrada=caducada');
 const post=await A.authenticate(at('/auth/google/callback',{},{method:'POST'}),genv,{now});assert.equal(post.status,405);
});

await test('Google sessions cannot be forged, reused across kinds or signed with another key',async()=>{
 const who={email:'ana.lopez@gmail.com',name:'Ana'};
 const good=(await GA.sessionCookie(who,SECRET,now)).split(';')[0];
 const idOf=async(cookie,env=genv)=>(await A.authenticate(at('/',{cookie}),env,{now})).headers.get('oai-authenticated-user-id');
 assert.equal(await idOf(good),await A.cloudUserId(who.email));
 const [name,value]=[good.slice(0,good.indexOf('=')),good.slice(good.indexOf('=')+1)];const [body,sig]=value.split('.');
 const forgedBody=Buffer.from(JSON.stringify({t:'s',u:await A.cloudUserId('victima@gmail.com'),e:'victima@gmail.com',n:'',exp:sec+9999})).toString('base64url');
 assert.equal(await idOf(name+'='+forgedBody+'.'+sig),null,'another person’s id with my signature');
 assert.equal(await idOf(name+'='+body+'.'),null,'no signature');assert.equal(await idOf(name+'='+body),null);assert.equal(await idOf(name+'=a.b.c'),null);
 assert.equal(await idOf((await GA.sessionCookie(who,'x'.repeat(48),now)).split(';')[0]),null,'signed with another secret');
 // La cookie de entrada (otro tipo) no sirve como sesión aunque lleve una firma buena.
 const entry=await GA.seal({t:'e',s:'s',n:'n',v:'v',r:'/',u:await A.cloudUserId(who.email),e:who.email,exp:sec+500},SECRET);
 assert.equal(await idOf(name+'='+entry),null,'an entry cookie is not a session');
 // Una sesión con un id que no sea de cuenta de internet (p. ej. el del PC) tampoco.
 const local=await GA.seal({t:'s',u:'local_seedy',e:'seedy@sites.test',n:'',exp:sec+500},SECRET);assert.equal(await idOf(name+'='+local),null);
 const out=await A.authenticate(at('/signout-with-chatgpt',{cookie:good}),genv,{now});
 assert.equal(out.headers.get('location'),'/');assert.ok(cookiesOf(out)[0].startsWith(GA.SESSION_COOKIE+'=;')&&cookiesOf(out)[0].includes('Max-Age=0'));
});

await test('Google mode: half-configured deploys let nobody in, no open redirects, the Bunker path keeps its key',async()=>{
 for(const missing of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SESSION_SECRET']){const e={...genv};delete e[missing];const r=await A.authenticate(at('/'),e,{now});assert.ok(r instanceof Response,missing);assert.equal(r.status,503,missing);}
 assert.equal((await A.authenticate(at('/'),{...genv,SESSION_SECRET:'corta'},{now})).status,503,'a weak session secret is refused');
 const session=(await GA.sessionCookie({email:'a@b.co',name:''},SECRET,now)).split(';')[0];
 for(const evil of ['//evil.com','https://evil.com','/\\evil.com','/auth/google/callback?x=1','/signin-with-chatgpt?return_to=/']){
  const r=await A.authenticate(at('/signin-with-chatgpt?return_to='+encodeURIComponent(evil),{cookie:session}),genv,{now});
  assert.equal(r.headers.get('location'),'/',evil);
 }
 const sync=await A.authenticate(at('/api/bunker/sync',{authorization:'Bearer x','oai-authenticated-user-id':'local_seedy'},{method:'POST'}),genv,{now});
 assert.ok(sync instanceof Request);assert.equal(sync.headers.get('oai-authenticated-user-id'),null);assert.equal(sync.headers.get('authorization'),'Bearer x');
 // Sin sesión, cualquier otra ruta pasa sin identidad (la portada pública la decide la aplicación).
 const anon=await A.authenticate(at('/',{'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'x@y.z'}),genv,{now});
 assert.ok(anon instanceof Request);assert.equal(anon.headers.get('oai-authenticated-user-id'),null);
});

await test('accounts: registered by id only on first entry, optional cap, the original account always gets in',async()=>{
 function fakeDb(rows=new Map()){return {rows,prepare(sql){let args=[];const st={bind(...v){args=v;return st;},async first(){if(/COUNT/.test(sql))return {n:rows.size};return rows.has(args[0])?{user:args[0]}:null;},async run(){const [user,created,last]=args;rows.set(user,rows.has(user)?{...rows.get(user),last_seen:last}:{created,last_seen:last});}};return st;}};}
 const db=fakeDb();
 assert.equal(await GA.registerAccount(db,'cf_a',now),'new');assert.equal(await GA.registerAccount(db,'cf_a',now+5000),'known');
 assert.equal(db.rows.get('cf_a').created,new Date(now).toISOString());assert.equal(db.rows.get('cf_a').last_seen,new Date(now+5000).toISOString());
 assert.deepEqual(Object.keys(db.rows.get('cf_a')),['created','last_seen'],'no email, no name');
 assert.equal(await GA.registerAccount(db,'cf_b',now,{max:1}),'full');assert.equal(db.rows.has('cf_b'),false);
 assert.equal(await GA.registerAccount(db,'cf_a',now,{max:1}),'known','existing accounts are never locked out by the cap');
 assert.equal(await GA.registerAccount(db,'cf_owner',now,{max:1,owner:'cf_owner'}),'new','the original account is exempt');
 assert.equal(await GA.registerAccount(undefined,'cf_x',now),'known');
 assert.equal(await GA.registerAccount({prepare(){throw new Error('D1_ERROR: no such table: accounts');}},'cf_x',now),'known','before migration 0007');
 await assert.rejects(GA.registerAccount({prepare(){throw new Error('D1 caído');}},'cf_x',now));
 // De punta a punta: con el tope lleno, una cuenta nueva acaba en la portada con su aviso.
 A.resetKeyCache();const s=await begin();
 const res=await A.authenticate(at('/auth/google/callback?state='+s.state+'&code=c',{cookie:s.entry}),{...genv,DB:fakeDb(new Map([['cf_otra',{}]])),NEXUS_MAX_ACCOUNTS:'1'},{now,fetcher:fakeGoogle(()=>jwt(gclaims(s.nonce)))});
 assert.equal(res.headers.get('location'),'/?entrada=completo');assert.equal(cookieValue(res,GA.SESSION_COOKIE),null);
});

await test('each account: storage quota, deleting it for good, and the original account kept apart',()=>{
 assert.ok(C.isCloud('google')&&C.isCloud('access'));assert.ok(!C.isCloud(undefined)&&!C.isCloud('sites'));assert.equal(C.authProvider('google'),'google');assert.equal(C.authProvider(''),null);
 const MB=1024*1024;assert.equal(C.quotaBytes(undefined),500*MB);assert.equal(C.quotaBytes('50'),50*MB);assert.equal(C.quotaBytes('nope'),500*MB);
 assert.equal(C.quotaProblem({bytes:10*MB,files:3},20*MB,500*MB),null);
 assert.equal(C.quotaProblem({bytes:490*MB,files:3},20*MB,500*MB),'No cabe: tu cuenta tiene 500 MB para archivos, llevas 490 MB y este ocupa 20 MB. Borra los que no uses en Tus datos.');
 assert.match(C.quotaProblem({bytes:0.5*MB,files:1},0.6*MB,1*MB),/tiene 1,0 MB para archivos, llevas 0,5 MB y este ocupa 0,6 MB/,'small sizes are not rounded to 0');assert.match(C.quotaProblem({bytes:0,files:C.MAX_FILES},1,500*MB),/máximo de 400 archivos/);
 // Borrar una cuenta tiene que alcanzar todas las tablas con datos de una persona: las de las migraciones.
 const created=new Set();for(const f of ['0000_chunky_mystique','0001_wise_scarlet_spider','0002_anime','0003_activity','0004_achievements','0005_writing','0006_cloud','0007_accounts'])
  for(const m of readFileSync('drizzle/'+f+'.sql','utf8').matchAll(/CREATE TABLE (?:IF NOT EXISTS )?`?([a-z_]+)`?/gi))created.add(m[1]);
 assert.deepEqual([...C.USER_TABLES].sort(),[...created].sort(),'a new table must be added to USER_TABLES');
 const me=readFileSync('app/api/me/route.ts','utf8');
 assert.match(me,/if \(!isCloud\(env\.NEXUS_AUTH\)\) throw new HttpError\(409/,'never on a PC: the local archive is not deleted from the web');
 assert.match(me,/if \(isOwner\(user\)\) throw new HttpError\(409/,'the original account cannot be deleted from the web');
 assert.match(me,/body\?\.confirm !== DELETE_PHRASE/);assert.match(me,/emptyPrefix\(userPrefix\(user\)\)/);assert.match(me,/emptyPrefix\(photoKey\(user, ''\)\)/);
 assert.ok(me.indexOf('if (isOwner(user))')<me.indexOf('emptyPrefix(userPrefix(user))'),'checks come before anything is deleted');
 assert.equal(C.photoKey('cf_a',''),'bunker/cf_a/');
 const files=readFileSync('app/api/files/route.ts','utf8');assert.match(files,/if \(isCloud\(env\.NEXUS_AUTH\)\) \{\s+const problem = quotaProblem/);
 // El nombre de Google se usa para saludar a una cuenta nueva; el PC sigue empezando como «Jugador».
 assert.deepEqual(C.profileFor('cf_a','ana.lopez@gmail.com',null,'Ana López García'),{name:'Ana',psn:'',saved:false});
 assert.deepEqual(C.profileFor('local_seedy','seedy@sites.test',null,'Alguien'),{name:'Jugador',psn:'',saved:false});
 assert.deepEqual(C.profileFor('cf_a','a@b.co',{name:'Miki',psn:'miki48v'},'Otro'),{name:'Miki',psn:'miki48v',saved:true});
 const boxes=p=>renderToStaticMarkup(createElement(AccountBox,{profile:p,saved(){}}));
 const base={name:'Ana',psn:'',email:'ana@gmail.com',cloud:true,provider:'google',owner:false};
 assert.ok(boxes(base).includes('Has entrado con Google como <b>ana@gmail.com</b>'));assert.ok(boxes(base).includes('Borrar mi cuenta'));assert.ok(!boxes(base).includes('CUENTA ORIGINAL'));
 assert.ok(boxes({...base,owner:true}).includes('CUENTA ORIGINAL'));assert.ok(!boxes({...base,owner:true}).includes('Borrar mi cuenta'),'the original account has no delete button');
 assert.ok(!boxes({...base,cloud:false,provider:null}).includes('Borrar mi cuenta'),'nor does a PC');
 const welcome=renderToStaticMarkup(createElement(WelcomeCard,{profile:base,saved(){}}));
 assert.ok(welcome.includes('recién creada y vacía'));assert.ok(!welcome.includes('Borrar mi cuenta')&&!welcome.includes('Cerrar sesión'));assert.ok(welcome.includes('value="Ana"'));
 assert.ok(renderToStaticMarkup(createElement(WelcomeCard,{profile:{...base,cloud:false},saved(){}})).includes('vive solo en este PC'));
});

await test('public front page: says what NEXUS is, offers Google, shows nobody’s data; legal pages and wiring',()=>{
 const html=renderToStaticMarkup(createElement(L.default,{provider:'google',returnTo:'/?s=movie'}));
 assert.ok(html.includes('href="/signin-with-chatgpt?return_to=%2F%3Fs%3Dmovie"'));assert.ok(html.includes('Continuar con Google'));
 assert.ok(html.includes('href="/privacidad"')&&html.includes('href="/condiciones"'));assert.ok(html.includes('discord.com/oauth2/authorize'));
 assert.doesNotMatch(html,/miki|jvila|@gmail|local_seedy/i,'nobody’s name or data');assert.ok(!html.includes('role="alert"'));
 for(const r of ['cancelada','caducada','error','verificar','completo']){assert.equal(L.entryReason(r),r);assert.ok(renderToStaticMarkup(createElement(L.default,{provider:'google',reason:r})).includes('role="alert"'),r);}
 assert.equal(L.entryReason('<script>'),null);assert.equal(L.entryReason(['error']),null);assert.equal(L.entryReason('constructor'),null);
 assert.ok(renderToStaticMarkup(createElement(L.default,{provider:'access'})).includes('>ENTRAR</a>'));
 const page=readFileSync('app/page.tsx','utf8');assert.match(page,/if\(!user&&provider\)/,'only without a session, and only on the internet');
 const worker=readFileSync('build/cloud-auth.ts','utf8');assert.match(worker,/if \(mode === "google"\) return googleAuthenticate\(request, env, headers, opts\);/);
 assert.ok(worker.indexOf('for (const name of IDENTITY) headers.delete(name);')<worker.indexOf('if (mode === "google")'),'forged identity headers are dropped first');
 for(const f of ['app/privacidad/page.tsx','app/condiciones/page.tsx']){const t=readFileSync(f,'utf8');assert.doesNotMatch(t,/@(gmail|hotmail|outlook)\./i,f+': no personal email in the code');assert.match(t,/Borrar mi cuenta|borrar tu cuenta/);}
 assert.match(readFileSync('app/legal.tsx','utf8'),/env\.NEXUS_CONTACT/);
 const sw=readFileSync('public/sw.js','utf8');assert.match(sw,/\/\^\\\/auth\\\/\//,'the way back from Google is never cached');assert.match(sw,/startsWith\('\/auth\/'\)\) caches\.delete\(CACHE\)/);
 const deploy=readFileSync('scripts/nube/desplegar.mjs','utf8');assert.match(deploy,/NEXUS_AUTH: 'google', GOOGLE_CLIENT_ID: googleId/);assert.match(deploy,/'secret', 'put', 'SESSION_SECRET'/);
 assert.doesNotMatch(deploy,/'secret', 'put', 'GOOGLE_CLIENT_SECRET'/,'the Google client secret is typed by the user, never handled by the deploy script');
 assert.match(readFileSync('scripts/nube/clave-google.mjs','utf8'),/stdio: 'inherit'/);
});

console.log(passed+' cloud tests passed.');
