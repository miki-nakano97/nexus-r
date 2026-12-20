// NEXUS-R como programa: el bloqueo «solo el programa» del portero, el lanzador y el código de la ventana.
// Sin servidor de NEXUS. La última prueba compila el programa de verdad (solo en Windows, en una carpeta temporal).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {readFileSync,rmSync,mkdirSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
const out='.sites-runtime/programa-test/';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
await build({entryPoints:['build/mobile-access.ts'],outfile:out+'access.mjs',bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const A=await import(pathToFileURL(resolve(out+'access.mjs')).href);
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const PC='127.0.0.1',TS='100.101.102.103';
function req({remote=PC,url='/',method='GET',host='127.0.0.1:5173',headers={}}={}){
 const h={host,...headers};const raw=[];for(const [k,v] of Object.entries(h))raw.push(k,v);
 return {url,method,headers:h,rawHeaders:raw,socket:{remoteAddress:remote}};
}
function res(){return {statusCode:200,headers:{},body:'',setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(b=''){this.body+=b;}};}
function run(gate,request){const response=res();let next=false;gate(request,response,()=>{next=true;});return {response,next,request};}
let n=0;
function setup({marked=true}={}){
 const dir=resolve(out,'estado-'+(++n));mkdirSync(dir,{recursive:true});
 if(marked)writeFileSync(join(dir,A.PROGRAM_MARK),'x');
 let now=1_000_000;const clock=()=>now;
 const lock=new A.ProgramLock(dir,clock);
 const store=new A.DeviceStore(join(dir,'movil.json'));
 const calls=[];
 const gate=A.createGate({store,lock,address:()=>({host:'0.0.0.0',port:5173}),tailscale:()=>TS,bunker:(p,r)=>{calls.push(p);r.statusCode=200;r.end('bunker');},bot:(p,r)=>{calls.push(p);r.statusCode=200;r.end('bot');}});
 return {dir,lock,store,gate,calls,advance:ms=>{now+=ms;},key:()=>readFileSync(join(dir,A.PROGRAM_KEY_FILE),'utf8')};
}
const withKey=(key,extra='')=>({cookie:(extra?extra+'; ':'')+A.PROGRAM_COOKIE+'='+key});

await test('lock: off without the mark, on with it, a fresh key per server start written for the program',()=>{
 const off=setup({marked:false});
 assert.equal(off.lock.current(),null);assert.deepEqual(off.lock.status(),{programa:true,bloqueo:false});
 assert.ok(!existsSync(join(off.dir,A.PROGRAM_KEY_FILE)),'no key file without the lock');
 const on=setup();
 const key=on.lock.current();
 assert.match(key,/^[A-Za-z0-9_-]{43}$/);assert.equal(on.key(),key);assert.deepEqual(on.lock.status(),{programa:true,bloqueo:true});
 const again=new A.ProgramLock(on.dir,()=>5_000_000);
 assert.notEqual(again.current(),key,'a restart makes a new key');assert.equal(on.key(),again.current(),'and overwrites the file');
});

await test('lock: the mark is looked at every 2 s at most, so adding or removing it needs no restart',()=>{
 const s=setup({marked:false});
 assert.equal(s.lock.current(),null);
 writeFileSync(join(s.dir,A.PROGRAM_MARK),'x');
 s.advance(500);assert.equal(s.lock.current(),null,'still cached');
 s.advance(2000);const key=s.lock.current();assert.ok(key);
 rmSync(join(s.dir,A.PROGRAM_MARK));
 s.advance(2100);assert.equal(s.lock.current(),null);assert.ok(s.lock.allows(undefined));
 writeFileSync(join(s.dir,A.PROGRAM_MARK),'x');
 s.advance(2100);assert.equal(s.lock.current(),key,'same server, same key');
 writeFileSync(join(s.dir,A.PROGRAM_KEY_FILE),'otra');
 s.advance(2100);s.lock.current();assert.equal(s.key(),key,'a tampered key file is put right');
});

await test('gate: with the lock, a browser on this PC gets 403 (a page or JSON) and nothing reaches the app',()=>{
 const s=setup();
 for(const url of ['/','/?s=game','/api/entries','/signin-with-chatgpt?return_to=/','/__nexus/copias/estado','/@vite/client','/api/health/x','/api/healthz']){
  const r=run(s.gate,req({url,headers:{accept:'text/html,*/*'}}));
  assert.equal(r.response.statusCode,403,url);assert.equal(r.next,false,url);
  assert.match(r.response.body,/NEXUS-R solo se abre desde su programa/);assert.match(r.response.headers['content-type'],/text\/html/);
  assert.equal(r.response.headers['cache-control'],'private, no-store');
 }
 const api=run(s.gate,req({url:'/api/entries',method:'POST',headers:{accept:'application/json'}}));
 assert.equal(api.response.statusCode,403);assert.deepEqual(JSON.parse(api.response.body),{error:'NEXUS-R solo se abre desde su programa.'});
 for(const url of ['/__nexus/movil/estado','/__nexus/bunker/v1/resumen','/__nexus/bot/v1/resumen']){
  const r=run(s.gate,req({url,headers:{'x-nexus':'1'}}));assert.equal(r.response.statusCode,403,url);
 }
 assert.deepEqual(s.calls,[],'no proxy was called');
 for(const cookie of ['nexus_programa=','nexus_programa=mal','nexus_programa='+s.key().slice(0,-1),'otra='+s.key(),'nexus_movil='+s.key()])
  assert.equal(run(s.gate,req({headers:{cookie}})).response.statusCode,403,cookie);
 assert.ok(!A.programOnlyPage().includes('programa.clave')&&!A.programOnlyPage().includes(s.key()),'the page tells nothing useful to an intruder');
});

await test('gate: the program passes with its key, and the key never reaches the app',()=>{
 const s=setup();const key=s.lock.current();
 const page=run(s.gate,req({url:'/?s=game',headers:withKey(key,'app=1')}));
 assert.equal(page.next,true);assert.equal(page.request.headers.cookie,'app=1');
 assert.ok(!page.request.rawHeaders.join(' ').includes(key),'not in the raw headers either');
 const only=run(s.gate,req({url:'/api/entries',method:'POST',headers:withKey(key)}));
 assert.equal(only.next,true);assert.equal(only.request.headers.cookie,undefined);
 assert.equal(only.request.rawHeaders.length,4,'raw headers keep their count: Node walks them by the original count');
 assert.deepEqual(only.request.rawHeaders.slice(2),['cookie',''],'the lone cookie header is emptied, never spliced out');
 const bunker=run(s.gate,req({url:'/__nexus/bunker/v1/resumen',headers:withKey(key)}));
 assert.equal(bunker.response.body,'bunker');
 const manage=run(s.gate,req({url:'/__nexus/movil/estado',headers:{...withKey(key),'x-nexus':'1'}}));
 assert.equal(manage.response.statusCode,200);
});

await test('gate: without a key only the health check and the lock status answer, read-only and from a local Host',()=>{
 const s=setup();
 assert.equal(run(s.gate,req({url:'/api/health'})).next,true);
 assert.equal(run(s.gate,req({url:'/api/health',method:'HEAD'})).next,true);
 assert.equal(run(s.gate,req({url:'/api/health',method:'POST'})).response.statusCode,403);
 const st=run(s.gate,req({url:'/__nexus/programa/estado'}));
 assert.equal(st.response.statusCode,200);assert.deepEqual(JSON.parse(st.response.body),{programa:true,bloqueo:true});
 assert.ok(!st.response.body.includes(s.key()),'the status never carries the key');
 assert.equal(run(s.gate,req({url:'/__nexus/programa/estado',method:'POST'})).response.statusCode,404);
 assert.equal(run(s.gate,req({url:'/__nexus/programa/estado',host:'evil.example:5173'})).response.statusCode,404,'DNS rebinding');
 const off=setup({marked:false});
 assert.deepEqual(JSON.parse(run(off.gate,req({url:'/__nexus/programa/estado'})).response.body),{programa:true,bloqueo:false});
 assert.equal(run(off.gate,req({url:'/'})).next,true,'without the lock this PC enters as always');
});

await test('gate: phones are untouched by the lock (paired ones enter, the rest do not) and the key is no pass from outside',()=>{
 const s=setup();const key=s.lock.current();
 const code=JSON.parse(run(s.gate,req({url:'/__nexus/movil/codigo',method:'POST',headers:{...withKey(key),'x-nexus':'1',origin:'http://127.0.0.1:5173'}})).response.body);
 const u=new URL(code.url);
 const paired=run(s.gate,req({remote:TS,host:TS+':5173',url:u.pathname+u.search,headers:{'user-agent':'Mozilla/5.0 (Linux; Android 15) Mobile'}}));
 assert.equal(paired.response.statusCode,302);
 const cookie=paired.response.headers['set-cookie'].split(';')[0];
 assert.equal(run(s.gate,req({remote:TS,host:TS+':5173',url:'/',headers:{cookie}})).next,true,'a paired phone needs no program key');
 assert.equal(run(s.gate,req({remote:TS,host:TS+':5173',url:'/',headers:withKey(key)})).response.statusCode,401,'the key alone does not pair a phone');
 assert.equal(run(s.gate,req({remote:'192.168.1.20',url:'/',headers:withKey(key)})).response.statusCode,403,'nor opens the LAN');
 assert.equal(run(s.gate,req({remote:TS,host:TS+':5173',url:'/__nexus/programa/estado'})).response.statusCode,401,'the status is for this PC only');
});

await test('launcher: opens the program instead of the browser, can restart and stop, and carries the key to its own check',()=>{
 const l=readFileSync('scripts/abrir-nexus.ps1','utf8');
 assert.equal(l.charCodeAt(0),0xFEFF,'BOM');assert.ok(l.includes('\r\n'));
 for(const p of ['[switch]$NoOpen','[switch]$Restart','[switch]$Stop'])assert.ok(l.includes(p),p);
 assert.equal(l.split("Start-Process ($url + '/signin-with-chatgpt?return_to=/')").length-1,1,'the browser is opened in one place only');
 const open=l.slice(l.indexOf('function Open-Nexus'),l.indexOf('function Get-ProgramKey'));
 assert.match(open,/if \(\$NoOpen -or -not \$interactive\) \{ return \}/);
 assert.ok(open.indexOf('Get-ProgramExe')<open.indexOf('signin-with-chatgpt'),'the program goes first');
 assert.match(l,/if \(\$Stop\) \{[\s\S]{0,260}Stop-OwnServer[\s\S]{0,80}Stop-Orphans[\s\S]{0,80}exit 0/);
 assert.match(l,/if \(-not \$Repair -and -not \$Restart -and \(Test-Nexus\)\)/);
 assert.match(l,/elseif \(\$Restart\) \{ Stop-OwnServer/);
 assert.match(l,/System\.Net\.Cookie\('nexus_programa', \$key, '\/', '127\.0\.0\.1'\)/);assert.match(l,/-WebSession \$session/);
 assert.ok(!/-Headers[^\n]*Cookie|\['Cookie'\]/.test(l),'PowerShell 5.1 drops a Cookie header given with -Headers');
 assert.ok(!/programa\.clave[^\n]*Write-Log|Write-Log[^\n]*\$key/.test(l),'the key is never logged');
 const config=readFileSync('vite.config.ts','utf8');
 assert.ok(config.indexOf('mobile()')<config.indexOf('backups()'),'the lock goes before the backups routes');
});

await test('program: source fits the Windows C# compiler, uses the lock cookie, and keeps NEXUS inside its window',()=>{
 const cs=readFileSync('programa/NexusR.cs','utf8');
 for(const file of ['programa/NexusR.cs','programa/Observador.cs']){const code=readFileSync(file,'utf8');
 for(const [bad,why] of [[/(^|[\s(=,+:])\$"/m,'string interpolation'],[/\?\.[A-Za-z]/,'null-conditional'],[/\bnameof\(/,'nameof'],[/\bout var\b/,'out var'],[/=> *[^;{]+;\s*\n\s*(public|private|internal)/,'expression-bodied member']])
  assert.ok(!bad.test(code),file+' C# 5: no '+why);}
 assert.ok(cs.includes('CreateCookie("'+A.PROGRAM_COOKIE+'"'));assert.ok(cs.includes('"'+A.PROGRAM_KEY_FILE+'"'));assert.ok(cs.includes('"'+A.PROGRAM_MARK+'"'));
 assert.match(cs,/cookie\.IsHttpOnly = true/);assert.match(cs,/SameSite = CoreWebView2CookieSameSiteKind\.Strict/);
 assert.match(cs,/AreDevToolsEnabled = false/);assert.match(cs,/IsPasswordAutosaveEnabled = false/);
 assert.match(cs,/e\.Cancel = true;\s*OpenOutside\(e\.Uri\)/,'other sites open in the system browser');
 assert.match(cs,/parsed\.Scheme != "http" && parsed\.Scheme != "https"/,'only web links leave the window');
 assert.match(cs,/r\.Proxy = null/);assert.match(cs,/"-NoOpen"/);assert.match(cs,/RunLauncher\("-Stop"/);
 assert.ok(!/Log\([^\n]*key\b(?! != lastKey)/.test(cs.replace(/Log\("Clave del bloqueo puesta en la ventana"\)/,'')),'the key is never written to the log');
 const installer=readFileSync('scripts/instalar-programa.ps1','utf8');
 assert.equal(installer.charCodeAt(0),0xFEFF,'BOM');assert.ok(installer.includes('\r\n'));
 assert.ok(!/\.wrangler|\.dev\.vars(?!`)/.test(installer.replace(/# Los datos[^\n]*/,'')),'the installer never touches the data');
 for(const f of ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','LICENSE.txt','NOTICE.txt'])assert.ok(statSync('programa/webview2/'+f).size>1000,f);
 assert.match(readFileSync('programa/NexusR.manifest','utf8'),/level="asInvoker"/,'no administrator rights');
 assert.match(cs,/args\[i\] == "--bandeja"/);assert.match(cs,/if \(options\.Tray\) \{ if \(Session\.IsOff\(options\)\) return 0; \}\s*else Session\.TurnOn\(options\);/,'Salir keeps it off until the user opens it');
 assert.match(cs,/if \(!options\.Tray\) \{ try \{ using \(EventWaitHandle other/,'the always-on check never brings the window to the front');
 assert.match(cs,/\(quiet \? "-NoBrowser" : "-NoOpen"\)/,'unattended starts show no windows');assert.match(cs,/Start\(false, true\);\s*\}\s*private void ShowWindow/,'the watchdog restarts quietly');
 assert.match(cs,/Session\.TurnOff\(options\);[^\n]*\n\s*try \{ RunLauncher\("-Stop"/);assert.match(cs,/DateTime\.Now < nextTry/,'failed starts back off');
 assert.match(installer,/\$taskName = 'NEXUS-R siempre encendido'/);assert.match(installer,/-Execute \$exe -Argument '--bandeja'/);assert.match(installer,/-ExecutionTimeLimit \(\[TimeSpan\]::Zero\)/);
 assert.match(installer,/-LogonType Interactive -RunLevel Limited/,'the task runs as the user, never elevated');assert.match(installer,/if \(\$Quitar\) \{\s*\[void\]\(Remove-AlwaysOn\)/);
 assert.ok(installer.indexOf('if ($Prueba)')<installer.indexOf('Set-AlwaysOn\n')||installer.indexOf('if ($Prueba) {')<installer.indexOf('$how = Set-AlwaysOn'),'a test build registers nothing');
 assert.ok(!installer.includes("GetFolderPath('MyDocuments')"),'the Windows Documents folder can live inside OneDrive');assert.match(installer,/\$env:USERPROFILE 'Documents\\NEXUS-R-programa'/);
});

await test('program: it compiles with the compiler Windows ships (skipped elsewhere)',()=>{
 const csc=join(process.env.WINDIR??'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 if(process.platform!=='win32'||!existsSync(csc)){console.log('  (sin compilador de C#: se salta)');return;}
 const dest=join(tmpdir(),'nexus-r-programa-test-'+process.pid);
 try{
  const r=spawnSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/instalar-programa.ps1','-Prueba','-Destino',dest,'-Port','5999'],{encoding:'utf8'});
  assert.equal(r.status,0,r.stdout+r.stderr);
  assert.ok(statSync(join(dest,'NEXUS-R.exe')).size>20000);
  for(const f of ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'])assert.ok(existsSync(join(dest,f)),f);
  const config=JSON.parse(readFileSync(join(dest,'nexus-r.json'),'utf8').replace(/^﻿/,''));
  assert.equal(config.puerto,5999);assert.equal(resolve(config.raiz),resolve('.'));
  assert.ok(!existsSync('.sites-runtime/programa.json')||!readFileSync('.sites-runtime/programa.json','utf8').includes(dest),'a test build registers nothing');
 }finally{rmSync(dest,{recursive:true,force:true});}
});

rmSync(out,{recursive:true,force:true});
console.log(passed+' program tests passed.');
