// Acceso móvil: portero de Tailscale, emparejamiento, proxy de Bunker Diario, inicio de sesión
// de los móviles y QR. Sin servidor de NEXUS ni búnker real (el búnker es un servidor falso).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync,rmSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const out='.sites-runtime/mobile-test/';
const files={access:'build/mobile-access.ts',sites:'build/sites-vite-plugin.ts',qr:'app/lib/qr.ts',view:'app/mobile-pairing.tsx',bunker:'app/lib/bunker.ts'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:out+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve(out+name+'.mjs')).href);
const A=await mod('access');
const {sites}=await mod('sites');
const {encodeQR,qrPath}=await mod('qr');
const {QrImage,formatCode}=await mod('view');
const B=await mod('bunker');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const TS='100.101.102.103',PC='127.0.0.1';
function storeAt(name,clock){rmSync(out+name,{force:true});mkdirSync(out,{recursive:true});return new A.DeviceStore(resolve(out+name),clock);}
function req({remote=TS,url='/',method='GET',host=TS+':5173',headers={}}={}){
 const h={host,...headers};const raw=[];for(const [k,v] of Object.entries(h))raw.push(k,v);
 return {url,method,headers:h,rawHeaders:raw,socket:{remoteAddress:remote}};
}
function res(){
 const r={statusCode:200,headers:{},body:'',ended:false,headersSent:false,
  setHeader(k,v){this.headers[k.toLowerCase()]=v;},getHeader(k){return this.headers[k.toLowerCase()];},
  end(b=''){this.body+=b;this.ended=true;this.headersSent=true;},destroy(){this.ended=true;}};
 return r;
}
function run(gate,request){const response=res();let passedOn=false;gate(request,response,()=>{passedOn=true;});return {response,next:passedOn,request};}
const listening={host:'0.0.0.0',port:5173};
function makeGate(store,opts={}){const calls=[];return {calls,gate:A.createGate({store,address:()=>opts.address===undefined?listening:opts.address,tailscale:()=>opts.tailscale===undefined?TS:opts.tailscale,bunker:(path,r)=>{calls.push(path);r.statusCode=200;r.end('bunker '+path);}})};}
const manageHeaders={'x-nexus':'1',origin:'http://127.0.0.1:5173'};
const local=(url,method='POST',headers=manageHeaders)=>req({remote:PC,host:'127.0.0.1:5173',url,method,headers});
function pair(gate){
 const c=run(gate,local('/__nexus/movil/codigo'));assert.equal(c.response.statusCode,200,c.response.body);
 const {code,url}=JSON.parse(c.response.body);
 const p=run(gate,req({url:new URL(url).pathname+new URL(url).search,headers:{'user-agent':'Mozilla/5.0 (Linux; Android 15) Mobile'}}));
 assert.equal(p.response.statusCode,302);
 const cookie=p.response.headers['set-cookie'].split(';')[0];
 return {code,url,cookie,set:p.response.headers['set-cookie'],location:p.response.headers.location};
}

await test('addresses: loopback, Tailscale (IPv4 100.64/10 and IPv6 fd7a:115c:a1e0::/48) and the rest',()=>{
 for(const a of ['127.0.0.1','::1','::ffff:127.0.0.1','127.5.0.1'])assert.ok(A.isLoopback(a),a);
 for(const a of ['100.64.0.1','100.127.255.254','::ffff:100.101.102.103','fd7a:115c:a1e0::1','FD7A:115C:A1E0:ab12:4843:cd96:6258:b240'])assert.ok(A.isTailscale(a),a);
 for(const a of ['100.63.255.255','100.128.0.1','192.168.1.20','10.0.0.5','8.8.8.8','fd7a:115c:a1e1::1','',undefined])assert.ok(!A.isTailscale(a)&&!A.isLoopback(a),String(a));
 assert.equal(A.tailscaleAddress({Ethernet:[{family:'IPv4',address:'192.168.1.20'}],'Otra':[{family:'IPv4',address:'100.70.1.1'}],Tailscale:[{family:'IPv6',address:'fd7a:115c:a1e0::5'},{family:'IPv4',address:TS}]}),TS);
 assert.equal(A.tailscaleAddress({Ethernet:[{family:'IPv4',address:'192.168.1.20'}]}),null);
});

await test('this PC passes untouched; LAN and internet get 403 before Vite',()=>{
 const {gate}=makeGate(storeAt('a.json'));
 const pc=run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/?s=movie'}));assert.ok(pc.next);assert.equal(pc.response.ended,false);
 for(const remote of ['192.168.1.30','8.8.8.8','10.1.2.3']){
  const r=run(gate,req({remote,url:'/@fs/C:/Users/jvila/.ssh/id_rsa'}));
  assert.equal(r.next,false);assert.equal(r.response.statusCode,403);
 }
});

await test('an unpaired Tailscale device only sees the pairing page (HTML) or a 401 (API), never the app',()=>{
 const {gate}=makeGate(storeAt('b.json'));
 const page=run(gate,req({headers:{accept:'text/html'}}));
 assert.equal(page.next,false);assert.equal(page.response.statusCode,401);assert.match(page.response.body,/Empareja este móvil|todavía no está emparejado/);
 assert.match(page.response.body,/action="\/__nexus\/movil\/emparejar"/);
 const api=run(gate,req({url:'/api/entries'}));assert.equal(api.response.statusCode,401);assert.equal(api.next,false);
 const forged=run(gate,req({url:'/api/entries',headers:{cookie:'nexus_movil=AAAAAAAAAAAA.'+'x'.repeat(43)}}));assert.equal(forged.response.statusCode,401);
 const auth=run(gate,req({url:'/api/entries',headers:{'oai-authenticated-user-id':'local_seedy'}}));assert.equal(auth.response.statusCode,401,'spoofed identity headers do not help');
});

await test('pairing: one-use 5-minute code, HttpOnly cookie, then the app (and its sign-in) opens',()=>{
 let t=Date.UTC(2026,10,30,18);const store=storeAt('c.json',()=>t);const {gate}=makeGate(store);
 const p=pair(gate);
 assert.match(p.code,/^[A-HJ-NP-Z2-9]{8}$/);assert.equal(p.url,`http://${TS}:5173/__nexus/movil/emparejar?c=${p.code}`);
 assert.match(p.set,/HttpOnly/);assert.match(p.set,/SameSite=Lax/);assert.match(p.set,/Max-Age=31536000/);
 assert.equal(p.location,'/signin-with-chatgpt?return_to=/');
 const again=run(gate,req({url:'/__nexus/movil/emparejar?c='+p.code}));assert.equal(again.response.statusCode,403,'a code works once');
 const app=run(gate,req({url:'/api/entries',headers:{cookie:'theme=x; '+p.cookie}}));
 assert.ok(app.next);assert.ok(A.isPairedRequest(app.request));
 assert.equal(app.request.headers.cookie,'theme=x','the pairing secret never reaches the app');
 assert.ok(!app.request.rawHeaders.join(' ').includes('nexus_movil'));
 const saved=JSON.parse(readFileSync(store.file,'utf8')).devices;
 assert.equal(saved.length,1);assert.match(saved[0].hash,/^[0-9a-f]{64}$/);assert.ok(!readFileSync(store.file,'utf8').includes(p.cookie.split('.')[1]),'only the hash is stored');
 assert.equal(saved[0].name,'Android · emparejado el 30/11/2026');
 // caducidad
 const c2=JSON.parse(run(gate,local('/__nexus/movil/codigo')).response.body).code;
 t+=A.CODE_TTL+1;
 assert.equal(run(gate,req({url:'/__nexus/movil/emparejar?c='+c2})).response.statusCode,403,'expired after 5 minutes');
});

await test('typed codes: dashes, spaces and lower case are fine; 20 wrong guesses cancel the pending codes',()=>{
 const store=storeAt('d.json');const {gate}=makeGate(store);
 const {code}=JSON.parse(run(gate,local('/__nexus/movil/codigo')).response.body);
 const typed=' '+code.slice(0,4).toLowerCase()+'-'+code.slice(4)+' ';
 assert.equal(run(gate,req({url:'/__nexus/movil/emparejar?c='+encodeURIComponent(typed)})).response.statusCode,302);
 const {code:other}=JSON.parse(run(gate,local('/__nexus/movil/codigo')).response.body);
 for(let i=0;i<20;i++)run(gate,req({url:'/__nexus/movil/emparejar?c=WRONG'+i}));
 assert.equal(store.pending(),0);
 assert.equal(run(gate,req({url:'/__nexus/movil/emparejar?c='+other})).response.statusCode,403);
 assert.equal(run(gate,req({url:'/__nexus/movil/emparejar'})).response.statusCode,200,'without a code: the form');
});

await test('management only from this PC: local Host, x-nexus header, same Origin; phones get 403',()=>{
 const {gate}=makeGate(storeAt('e.json'));
 const p=pair(gate);
 assert.equal(run(gate,local('/__nexus/movil/codigo','POST',{origin:'http://127.0.0.1:5173'})).response.statusCode,403,'no x-nexus');
 assert.equal(run(gate,local('/__nexus/movil/codigo','POST',{'x-nexus':'1',origin:'https://evil.example'})).response.statusCode,403,'other origin');
 assert.equal(run(gate,req({remote:PC,host:'evil.example:5173',url:'/__nexus/movil/estado',headers:{'x-nexus':'1'}})).response.statusCode,403,'DNS rebinding');
 const phone=run(gate,req({url:'/__nexus/movil/codigo',method:'POST',headers:{cookie:p.cookie,'x-nexus':'1',origin:`http://${TS}:5173`}}));
 assert.equal(phone.response.statusCode,403);assert.equal(phone.next,false);
 const status=JSON.parse(run(gate,local('/__nexus/movil/estado','GET',{'x-nexus':'1'})).response.body);
 assert.deepEqual(Object.keys(status).sort(),['devices','listening','port','tailscale']);
 assert.equal(status.listening,true);assert.equal(status.tailscale,TS);assert.equal(status.devices.length,1);assert.equal(status.devices[0].hash,undefined);
});

await test('revoking a phone shuts it out at once; at most 8 phones',()=>{
 const store=storeAt('f.json');const {gate}=makeGate(store);
 const p=pair(gate);const id=store.list()[0].id;
 assert.equal(run(gate,local('/__nexus/movil/revocar?id='+id)).response.statusCode,200);
 assert.equal(run(gate,req({url:'/api/entries',headers:{cookie:p.cookie}})).response.statusCode,401);
 assert.equal(run(gate,local('/__nexus/movil/revocar?id='+id)).response.statusCode,404);
 for(let i=0;i<A.MAX_DEVICES;i++)pair(gate);
 const full=run(gate,local('/__nexus/movil/codigo'));assert.equal(full.response.statusCode,409);assert.match(full.response.body,/8 móviles/);
});

await test('no code while Tailscale is down or NEXUS only listens on loopback',()=>{
 const noTs=makeGate(storeAt('g.json'),{tailscale:null}).gate;
 const a=run(noTs,local('/__nexus/movil/codigo'));assert.equal(a.response.statusCode,409);assert.match(a.response.body,/Tailscale/);
 const loop=makeGate(storeAt('h.json'),{address:{host:'127.0.0.1',port:5173}}).gate;
 const b=run(loop,local('/__nexus/movil/codigo'));assert.equal(b.response.statusCode,409);assert.match(b.response.body,/activar-movil/);
 assert.equal(JSON.parse(run(loop,local('/__nexus/movil/estado','GET',{'x-nexus':'1'})).response.body).listening,false);
 assert.equal(JSON.parse(run(makeGate(storeAt('i.json'),{address:{host:TS,port:5173}}).gate,local('/__nexus/movil/estado','GET',{'x-nexus':'1'})).response.body).listening,true);
});

await test('Bunker Diario through NEXUS: only its two reads, for this PC and paired phones',()=>{
 for(const ok of ['/__nexus/bunker/v1/resumen','/__nexus/bunker/v1/foto/pesaje%20%C3%B1%201.jpg'])assert.ok(A.bunkerTarget(ok),ok);
 for(const bad of ['/__nexus/bunker/v1/config','/__nexus/bunker/v1/foto/..%2Festado.dat','/__nexus/bunker/v1/foto/a%5Cb','/__nexus/bunker/v1/foto/a/b','/__nexus/bunker/v1/resumen/x','/__nexus/bunker/v1/foto/%E0%A4%A'])assert.equal(A.bunkerTarget(bad),null,bad);
 const {gate,calls}=makeGate(storeAt('j.json'));
 assert.equal(run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/__nexus/bunker/v1/resumen'})).response.body,'bunker /v1/resumen');
 assert.equal(run(gate,req({remote:PC,host:'evil.example',url:'/__nexus/bunker/v1/resumen'})).response.statusCode,404,'DNS rebinding');
 assert.equal(run(gate,req({url:'/__nexus/bunker/v1/resumen'})).response.statusCode,401,'unpaired phone');
 const p=pair(gate);
 assert.equal(run(gate,req({url:'/__nexus/bunker/v1/foto/a.jpg',headers:{cookie:p.cookie}})).response.body,'bunker /v1/foto/a.jpg');
 assert.equal(run(gate,req({url:'/__nexus/bunker/v1/resumen',method:'POST',headers:{cookie:p.cookie}})).response.statusCode,404,'read only');
 assert.deepEqual(calls,['/v1/resumen','/v1/foto/a.jpg']);
 assert.equal(B.photoUrl('pesaje ñ 1.jpg'),'/__nexus/bunker/v1/foto/pesaje%20%C3%B1%201.jpg');
});

await test('the proxy talks to 127.0.0.1 with Bunker’s own Host, and 503 when Bunker is closed',async()=>{
 const seen=[];
 const fake=createServer((q,s)=>{seen.push([q.url,q.headers.host,q.headers.origin,q.headers.cookie]);s.setHeader('Content-Type','application/json; charset=utf-8');s.end('{"app":"BunkerDiario"}');});
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));const port=fake.address().port;
 // pipe() necesita un flujo de escritura de verdad: un PassThrough con la forma de ServerResponse.
 const {PassThrough}=await import('node:stream');
 const sink=Object.assign(new PassThrough(),{statusCode:0,headers:{},headersSent:false,setHeader(k,v){this.headers[k.toLowerCase()]=v;}});
 const chunks=[];sink.on('data',c=>chunks.push(c));
 const ended=new Promise(r=>sink.on('end',r));
 A.proxyBunker('/v1/resumen',sink,port);await ended;
 assert.equal(sink.statusCode,200);assert.equal(Buffer.concat(chunks).toString(),'{"app":"BunkerDiario"}');
 assert.equal(sink.headers['cache-control'],'private, no-store');
 assert.deepEqual(seen[0],['/v1/resumen','127.0.0.1:'+port,undefined,undefined],'no Origin and no cookies reach Bunker');
 await new Promise(r=>fake.close(r));
 const closed=res();await new Promise(r=>{closed.end=function(b=''){this.body+=b;this.ended=true;this.headersSent=true;r();};A.proxyBunker('/v1/resumen',closed,port);});
 assert.equal(closed.statusCode,503);assert.match(closed.body,/no responde/);
});

await test('paired phones get the same local sign-in as this PC; others never do',()=>{
 const plugin=sites({mockAuth:true,trusted:A.isPairedRequest});let mw;
 plugin.configureServer({config:{server:{},logger:{info(){}}},middlewares:{use(f){mw=f;}}});
 const through=(request)=>{let ok=false;const r=res();mw(request,r,()=>{ok=true;});return {ok,r,request};};
 const paired=req({headers:{cookie:'__sites_local_auth=1'}});paired.nexusDevice='abc';
 const a=through(paired);assert.ok(a.ok);assert.equal(a.request.headers['oai-authenticated-user-email'],'seedy@sites.test');
 const stranger=req({headers:{cookie:'__sites_local_auth=1','oai-authenticated-user-id':'forged'}});
 const b=through(stranger);assert.ok(b.ok);assert.equal(b.request.headers['oai-authenticated-user-id'],undefined,'no identity without pairing');
 const signin=req({url:'/signin-with-chatgpt?return_to=/'});signin.nexusDevice='abc';
 const c=through(signin);assert.equal(c.r.statusCode,302);assert.match(c.r.headers['set-cookie'],/__sites_local_auth=1/);
 const signinStranger=through(req({url:'/signin-with-chatgpt?return_to=/'}));assert.equal(signinStranger.r.statusCode,403);
 const pc=through(req({remote:PC,host:'127.0.0.1:5173',headers:{cookie:'__sites_local_auth=1'}}));assert.equal(pc.request.headers['oai-authenticated-user-id'],'local_seedy');
});

await test('QR: identical module by module to Bunker Diario’s encoder (versions 1, 4, 4 and 10)',()=>{
 const ref=JSON.parse(readFileSync('tests/fixtures/qr-bunker.json','utf8').replace(/^\uFEFF/,''));
 const texts=['NEXUS','http://100.101.102.103:5173/__nexus/movil/emparejar?c=ABCD2345','Películas, anime y disciplina: ñandú €','http://100.64.0.1:5173/__nexus/movil/emparejar?c=ZZZZ9999&'+'x'.repeat(150)];
 assert.deepEqual(ref.map(r=>r.size),[21,33,33,57]);
 texts.forEach((t,i)=>{const m=encodeQR(t);assert.equal(m.length,ref[i].size);assert.deepEqual(m.map(r=>r.map(c=>c?'1':'0').join('')),ref[i].rows,t);});
 assert.throws(()=>encodeQR('x'.repeat(300)),/demasiado largo/);
 const {d,size}=qrPath(encodeQR('NEXUS'));assert.equal(size,29);assert.ok(d.startsWith('M4 4h1v1h-1z'));
 const svg=renderToStaticMarkup(createElement(QrImage,{text:'NEXUS',label:'QR'}));
 assert.match(svg,/viewBox="0 0 29 29"/);assert.match(svg,/aria-label="QR"/);assert.match(svg,/crispEdges/);
 assert.equal(formatCode('ABCD2345'),'ABCD-2345');
});

await test('home screen: manifest, icons and layout metadata',()=>{
 const m=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
 assert.equal(m.display,'standalone');assert.equal(m.start_url,'/');assert.equal(m.lang,'es');
 for(const icon of m.icons.filter(i=>i.type==='image/png')){const b=readFileSync('public'+icon.src);assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');assert.equal(b.readUInt32BE(16)+'x'+b.readUInt32BE(20),icon.sizes);}
 const layout=readFileSync('app/layout.tsx','utf8');
 assert.match(layout,/manifest:'\/manifest\.webmanifest'/);assert.match(layout,/themeColor:'#0c0c0f'/);assert.match(layout,/import '\.\/mobile\.css';/);
 const launcher=readFileSync('scripts/abrir-nexus.ps1','utf8');
 assert.match(launcher,/movil-activo'\)\) \{ \$listenHost = '0\.0\.0\.0' \}/);assert.match(launcher,/'--host',\s*\$listenHost/);
 const config=readFileSync('vite.config.ts','utf8');
 assert.ok(config.indexOf('mobile()')<config.indexOf('vinext()'),'the gate goes first');assert.match(config,/trusted: isPairedRequest/);
});

await test('local assistant rejects paired phones, missing header and cross-origin calls',()=>{
 const {gate}=makeGate(storeAt('assistant.json'));
 const p=pair(gate);
 const path='/__nexus/ai';
 const headers={...manageHeaders,'content-type':'application/json'};
 for(const request of [local(path,'GET',headers),local(path,'POST',{...headers,'x-nexus':''}),local(path,'POST',{...headers,origin:'https://example.org'}),req({url:path,method:'POST',headers:{...headers,cookie:p.cookie}})]){
  const r=run(gate,request);assert.equal(r.next,false);assert.equal(r.response.statusCode,403);
 }
});
console.log(passed+' mobile tests passed.');
