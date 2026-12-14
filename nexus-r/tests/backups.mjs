// Copias de seguridad: motor (scripts/copias.mjs) y rutas del servidor local (build/backup-plugin.ts).
// Todo con datos inventados en una carpeta temporal: nunca toca .wrangler/state real.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,utimesSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
const C=await import(pathToFileURL(resolve('scripts/copias.mjs')).href);
await build({entryPoints:['build/backup-plugin.ts'],outfile:'.sites-runtime/backup-test/plugin.mjs',bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const P=await import(pathToFileURL(resolve('.sites-runtime/backup-test/plugin.mjs')).href);
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const base=mkdtempSync(join(tmpdir(),'nxcopia-'));
function fakeInstall(name){
 const root=join(base,name),d1=join(root,'.wrangler','state','v3','d1','miniflare-D1DatabaseObject');
 mkdirSync(d1,{recursive:true});mkdirSync(join(root,'.wrangler','state','v3','r2','site-creator-r2','blobs'),{recursive:true});mkdirSync(join(root,'.wrangler','state','v3','cache'),{recursive:true});
 writeFileSync(join(root,'.wrangler','state','v3','r2','site-creator-r2','blobs','abc'),'portada');
 writeFileSync(join(root,'.wrangler','state','v3','cache','big'),'x'.repeat(1000));
 writeFileSync(join(root,'.dev.vars'),'NEXUS_SECRET=solo-prueba\n');
 const db=new DatabaseSync(join(d1,'abc.sqlite'));
 db.exec("PRAGMA journal_mode=WAL;PRAGMA wal_autocheckpoint=0;CREATE TABLE records(user TEXT,id TEXT,data TEXT);");
 const ins=db.prepare('INSERT INTO records VALUES(?,?,?)');for(let i=0;i<500;i++)ins.run('local_seedy','r'+i,'ficha '+i);
 return {root,db,d1};
}
const bunker=join(base,'BunkerDiario');mkdirSync(join(bunker,'registros','fotos'),{recursive:true});
writeFileSync(join(bunker,'config.ini'),'[general]');writeFileSync(join(bunker,'registros','fotos','a.jpg'),'jpg');writeFileSync(join(bunker,'errores.log'),'ruido');

await test('a copy while NEXUS is open: SQLite through VACUUM INTO (WAL included), files, key and Bunker; no cache',()=>{
 const {root,db,d1}=fakeInstall('a');
 assert.ok(existsSync(join(d1,'abc.sqlite-wal')),'rows still in the WAL, like a running server');
 const folder=join(base,'copias-a');
 const b=C.makeBackup({root,folder,bunkerDir:bunker,now:new Date(2026,10,30,21,5,0)});
 assert.equal(b.name,'2026-11-30_210500');assert.equal(b.sqlite,1);assert.equal(b.bunker,true);
 const copy=new DatabaseSync(join(b.path,'state','v3','d1','miniflare-D1DatabaseObject','abc.sqlite'),{readOnly:true});
 assert.equal(copy.prepare('SELECT count(*) n FROM records').get().n,500);copy.close();
 assert.ok(!existsSync(join(b.path,'state','v3','d1','miniflare-D1DatabaseObject','abc.sqlite-wal')));
 assert.equal(readFileSync(join(b.path,'state','v3','r2','site-creator-r2','blobs','abc'),'utf8'),'portada');
 assert.ok(!existsSync(join(b.path,'state','v3','cache')),'the artwork cache regenerates by itself');
 assert.equal(readFileSync(join(b.path,'.dev.vars'),'utf8'),'NEXUS_SECRET=solo-prueba\n');
 assert.ok(existsSync(join(b.path,'bunker','registros','fotos','a.jpg')));assert.ok(!existsSync(join(b.path,'bunker','errores.log')));
 assert.ok(existsSync(join(b.path,'LEEME.txt')));assert.ok(!readdirSync(folder).some(n=>n.endsWith('.parcial')));
 const meta=JSON.parse(readFileSync(join(b.path,'copia.json'),'utf8'));assert.equal(meta.app,'NEXUS-R');assert.equal(meta.reason,'automatica');
 assert.equal(C.readStatus(root).error,null);
 db.close();
});

await test('keeps the newest 8; never touches folders it did not make; stale .parcial cleaned',()=>{
 const {root,db}=fakeInstall('b');db.close();
 const folder=join(base,'copias-b');mkdirSync(join(folder,'mis-fotos'),{recursive:true});writeFileSync(join(folder,'mis-fotos','x.txt'),'mío');
 mkdirSync(join(folder,'vieja.parcial'));const old=new Date(Date.now()-3*86400000);utimesSync(join(folder,'vieja.parcial'),old,old);
 for(let d=1;d<=11;d++)C.makeBackup({root,folder,bunkerDir:null,now:new Date(2026,10,d,9)});
 const list=C.listBackups(folder);assert.equal(list.length,8);assert.equal(list[0].name,'2026-11-11_090000');assert.equal(list.at(-1).name,'2026-11-04_090000');
 assert.ok(existsSync(join(folder,'mis-fotos','x.txt')),'a folder without copia.json is never deleted');
 assert.ok(!existsSync(join(folder,'vieja.parcial')));
 const same=C.makeBackup({root,folder,bunkerDir:null,now:new Date(2026,10,11,9)});assert.equal(same.name,'2026-11-11_090000-2','two in the same second do not collide');
});

await test('when: at most one automatic copy every 20 h',()=>{
 const folder=join(base,'copias-b');const last=Date.parse(C.listBackups(folder)[0].created);
 assert.equal(C.needsBackup(folder,20,last+19*3600000),false);assert.equal(C.needsBackup(folder,20,last+21*3600000),true);
 assert.equal(C.needsBackup(join(base,'no-existe')),true);
});

await test('a failed copy leaves no half copy and records the error; nothing to copy on a new install',()=>{
 const root=join(base,'nueva');mkdirSync(root);
 assert.throws(()=>C.makeBackup({root,folder:join(base,'copias-c'),bunkerDir:null}),/Todavía no hay datos/);
 assert.match(C.readStatus(root).error,/Todavía no hay datos/);
 const {root:r2,db,d1}=fakeInstall('rota');db.close();writeFileSync(join(d1,'rota.sqlite'),'esto no es sqlite');
 assert.throws(()=>C.makeBackup({root:r2,folder:join(base,'copias-d'),bunkerDir:null}));
 assert.deepEqual(existsSync(join(base,'copias-d'))?readdirSync(join(base,'copias-d')):[],[],'no .parcial left behind');
});

await test('backup folder: full paths only, never inside NEXUS, must be writable; empty = default',()=>{
 const {root,db}=fakeInstall('c');db.close();
 assert.throws(()=>C.setFolder(root,'copias'),/ruta completa/);
 assert.throws(()=>C.setFolder(root,join(root,'dentro')),/dentro de la carpeta de NEXUS/);
 const usb=join(base,'USB','NEXUS');assert.equal(C.setFolder(root,usb),usb);assert.equal(C.folderFor(root),usb);
 assert.equal(C.setFolder(root,''),C.defaultFolder());assert.match(C.defaultFolder(),/Documents[\\/]NEXUS-copias[\\/]automaticas$/);
});

function req({remote='127.0.0.1',url='/__nexus/copias/estado',method='GET',headers={},body=''}={}){
 const h={host:'127.0.0.1:5173',...headers};const listeners={};
 const r={url,method,headers:h,socket:{remoteAddress:remote},on(ev,fn){listeners[ev]=fn;if(ev==='end')queueMicrotask(()=>{listeners.data?.(body);fn();});return r;},destroy(){}};
 return r;
}
function res(){return {statusCode:200,headers:{},body:'',setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(b=''){this.body+=b;}};}
async function call(h,r){const s=res();let next=false;await h(r,s,()=>{next=true;});return {s,next,data:s.body?JSON.parse(s.body):null};}

await test('server routes: only from this PC, with the header and the same origin; copy now, folder and open',async()=>{
 const {root,db}=fakeInstall('d');db.close();
 C.setFolder(root,join(base,'copias-e'));
 const calls=[];let opened=null;
 const h=P.createBackupHandler({root,run:async(r,mode)=>{calls.push(mode);C.makeBackup({root:r,bunkerDir:null});return {ok:true,output:'ok'};},open:f=>{opened=f;}});
 assert.equal((await call(h,req({url:'/api/entries'}))).next,true,'other paths pass through');
 assert.equal((await call(h,req({remote:'100.101.102.103',headers:{'x-nexus':'1'}}))).s.statusCode,403,'a paired phone cannot');
 assert.equal((await call(h,req())).s.statusCode,403,'without x-nexus');
 assert.equal((await call(h,req({headers:{'x-nexus':'1',host:'evil.example'}}))).s.statusCode,403,'DNS rebinding');
 assert.equal((await call(h,req({url:'/__nexus/copias/ahora',method:'POST',headers:{'x-nexus':'1'}}))).s.statusCode,403,'POST without origin');
 const ok={'x-nexus':'1',origin:'http://127.0.0.1:5173'};
 const now=await call(h,req({url:'/__nexus/copias/ahora',method:'POST',headers:ok}));
 assert.equal(now.s.statusCode,200);assert.deepEqual(calls,['--ahora']);assert.equal(now.data.copias.length,1);assert.equal(now.data.conservar,8);assert.equal(now.data.ultimoError,null);
 const bad=await call(h,req({url:'/__nexus/copias/carpeta',method:'POST',headers:ok,body:JSON.stringify({carpeta:'relativa'})}));
 assert.equal(bad.s.statusCode,400);assert.match(bad.data.error,/ruta completa/);
 const good=await call(h,req({url:'/__nexus/copias/carpeta',method:'POST',headers:ok,body:JSON.stringify({carpeta:join(base,'otra')})}));
 assert.equal(good.data.carpeta,join(base,'otra'));assert.equal(good.data.porDefecto,false);
 await call(h,req({url:'/__nexus/copias/abrir',method:'POST',headers:ok}));assert.equal(opened,join(base,'otra'));
});

await test('a SQLite side file or any file that vanishes mid-copy does not break the copy',()=>{
 // Dangling junctions fail stat with ENOENT, exactly like a -shm that SQLite deletes as a server stops (8/12/2026).
 const {root,db,d1}=fakeInstall('carrera');db.close();
 const ghost=join(base,'no-existe');
 symlinkSync(ghost,join(d1,'cerrada.sqlite-shm'),'junction');
 symlinkSync(ghost,join(root,'.wrangler','state','v3','fantasma'),'junction');
 const b=C.makeBackup({root,folder:join(base,'copias-carrera'),bunkerDir:null,now:new Date(2026,11,8,20,30)});
 assert.equal(b.sqlite,1);assert.equal(C.readStatus(root).error,null);
 assert.ok(!existsSync(join(b.path,'state','v3','fantasma')));
});
await test('wiring: the launcher copies before migrations, the dev server checks every hour, Tus datos shows it',()=>{
 const l=readFileSync('scripts/abrir-nexus.ps1','utf8');
 const copy=l.indexOf('scripts/copias.mjs'),migr=l.indexOf('0002_anime.sql');assert.ok(copy>0&&copy<migr,'backup before any schema change');
 assert.match(l.slice(copy-200,copy+200),/--auto/);
 const v=readFileSync('vite.config.ts','utf8');assert.ok(v.indexOf('backups()')<v.indexOf('vinext()'));
 assert.match(readFileSync('app/data-care.tsx','utf8'),/<BackupsBox\/>/);
 assert.ok(existsSync('scripts/restaurar-copia.ps1'));
});

rmSync(base,{recursive:true,force:true});
console.log(passed+' backup tests passed.');
