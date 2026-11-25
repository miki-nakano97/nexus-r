import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,unlink,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const powershell='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const launcher=path.join(root,'scripts','abrir-nexus.ps1');
const origin='http://127.0.0.1:5173';
const start=()=>execFileSync(powershell,['-NoProfile','-ExecutionPolicy','Bypass','-File',launcher,'-NoBrowser'],{cwd:root,timeout:180000,stdio:'ignore'});
const id='audit-restart-'+crypto.randomUUID();
let cookie='',created=false;
const pidFile=path.join(root,'.sites-runtime','server.pid');
const marker=path.join(root,'.sites-runtime','local-db-initialized');
let markerBackup;
async function request(route,method='GET',data){return fetch(origin+route,{method,headers:{cookie,...(method==='GET'?{}:{origin,'content-type':'application/json'})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)});}
try {
 start(); console.log('Inicio local confirmado.');
 const sign=await fetch(origin+'/signin-with-chatgpt?return_to=/',{redirect:'manual'});
 cookie=sign.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 assert.equal((await request('/api/entries','POST',{id,kind:'anime',title:'Prueba de persistencia tras reinicio'})).status,200);created=true;
 const firstPid=(await readFile(pidFile,'utf8')).trim();
 start(); console.log('Inicio local confirmado.');
 assert.equal((await readFile(pidFile,'utf8')).trim(),firstPid);
 console.log('PASS doble apertura reutiliza el servidor');
 assert.ok(/^\d+$/.test(firstPid));
 execFileSync(powershell,['-NoProfile','-Command',"$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+firstPid+"'; if($p.CommandLine -notlike '*scripts/run-framework.mjs*dev*'){throw 'Proceso inesperado'}; taskkill /PID "+firstPid+" /T /F | Out-Null"],{timeout:30000});
 markerBackup=await readFile(marker);
 await unlink(marker);
 start(); console.log('Inicio local confirmado.');
 assert.notEqual((await readFile(pidFile,'utf8')).trim(),firstPid);
 const data=await (await request('/api/entries')).json();
 assert.ok(data.entries.some(e=>e.id===id));
 console.log('PASS reinicio conserva los datos en D1');
 assert.ok((await readFile(marker,'utf8')).includes('0000_chunky_mystique.sql'));
 console.log('PASS recuperar el marcador no intenta crear otra vez una tabla existente');
}finally{
 if(created){try{const r=await request('/api/entries?id='+encodeURIComponent(id),'DELETE');assert.equal(r.status,200);console.log('Limpieza de la ficha de reinicio verificada.');}catch(e){console.error('No se pudo limpiar la ficha temporal '+id);throw e;}}
 if(markerBackup){try{await readFile(marker);}catch{await writeFile(marker,markerBackup);}}
}


