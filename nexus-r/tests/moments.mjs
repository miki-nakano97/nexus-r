// Momentos: vídeos de las historias. MP4, subida, adjuntos de la ficha, orden por capítulos, pantalla y copia completa.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';

const out='.sites-runtime/moments-tests';await mkdir(out,{recursive:true});
const pure={moments:'app/lib/moments.ts',model:'app/lib/model.ts',forge:'app/lib/forge.ts',view:'app/stories/moments.tsx',album:'app/stories/album-view.tsx',care:'app/data-care.tsx'};
for(const [name,file] of Object.entries(pure))
 await build({entryPoints:[file],outfile:out+'/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
// Las rutas, con el entorno de Cloudflare y la identidad simulados (como tests/regression.mjs).
const mock={name:'mock',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));
 b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.testEnv':'export async function getChatGPTUser(){return globalThis.testUser?{userId:globalThis.testUser}:null}',loader:'js'}));
}};
for(const [name,file] of Object.entries({files:'app/api/files/route.ts',entries:'app/api/entries/route.ts',assets:'app/lib/assets.ts'}))
 await build({entryPoints:[file],outfile:out+'/'+name+'.mjs',bundle:true,platform:'node',format:'esm',plugins:[mock],logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve(out+'/'+name+'.mjs')).href+'?t='+Date.now());

const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE records (id TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(user,id))');
const objects=new Map();
globalThis.testUser='test-miki';
globalThis.testEnv={
 DB:{
  prepare(sql){return {bind(...v){return {async run(){return db.prepare(sql).run(...v);},async all(){return {results:db.prepare(sql).all(...v)};}};}};},
  async batch(statements){const results=[];for(const s of statements)results.push(await s.run());return results;},
 },
 BUCKET:{
  async put(key,bytes,meta){objects.set(key,{key,body:bytes,size:bytes.length,httpEtag:'"e"',uploaded:new Date(),...meta});},
  async head(key){return objects.get(key)||null;},
  async get(key,o){const x=objects.get(key);if(!x)return null;return {...x,body:o?.range?x.body.slice(o.range.offset,o.range.offset+o.range.length):x.body};},
  async delete(key){objects.delete(key);},
 },
};

const M=await mod('moments');
const {entrySchema}=await mod('model');
const {pruneWorld}=await mod('forge');
const {default:Moments}=await mod('view');
const {default:AlbumView}=await mod('album');
const {buildBackup}=await mod('care');
const files=await mod('files'),entries=await mod('entries'),{sniffVideo}=await mod('assets');

let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

// Un MP4 mínimo: cajas ftyp, moov y mdat encadenadas.
const box=(type,payload)=>{const b=Buffer.alloc(8+payload.length);b.writeUInt32BE(8+payload.length,0);b.write(type,4,'latin1');payload.copy(b,8);return b;};
const ftyp=(brand='isom')=>box('ftyp',Buffer.concat([Buffer.from(brand,'latin1'),Buffer.alloc(4),Buffer.from('isomiso2avc1mp41','latin1')]));
const mp4=(brand='isom',parts=['moov','mdat'])=>new Uint8Array(Buffer.concat([ftyp(brand),...parts.map(t=>box(t,Buffer.alloc(40,7)))]));
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=','base64'));
const post=(url,body,headers={})=>files.POST(new Request('https://nexus.test'+url,{method:'POST',headers:{origin:'https://nexus.test',...headers},body}));
const keyOf=url=>new URL(url,'https://x').searchParams.get('key');

await test('MP4 completo: ftyp, moov y mdat encadenados hasta el final',()=>{
 assert.equal(sniffVideo(mp4()),'video/mp4');
 assert.equal(sniffVideo(mp4('mp42',['free','moov','mdat'])),'video/mp4');
 // Caja de 64 bits (largesize) y última caja con tamaño 0 («hasta el final»).
 const big=Buffer.alloc(16+24,3);big.writeUInt32BE(1,0);big.write('mdat',4,'latin1');big.writeBigUInt64BE(BigInt(big.length),8);
 assert.equal(sniffVideo(new Uint8Array(Buffer.concat([ftyp(),box('moov',Buffer.alloc(8)),big]))),'video/mp4');
 const open=Buffer.alloc(8+30,1);open.writeUInt32BE(0,0);open.write('mdat',4,'latin1');
 assert.equal(sniffVideo(new Uint8Array(Buffer.concat([ftyp(),box('moov',Buffer.alloc(8)),open]))),'video/mp4');
});
await test('MP4 cortado, sin película, de QuickTime o que no es vídeo: rechazado',()=>{
 const ok=mp4();
 assert.equal(sniffVideo(ok.slice(0,ok.length-5)),null);
 assert.equal(sniffVideo(mp4('isom',['mdat'])),null);
 assert.equal(sniffVideo(mp4('isom',['moov'])),null);
 assert.equal(sniffVideo(mp4('qt  ')),null);
 assert.equal(sniffVideo(new Uint8Array(Buffer.concat([box('moov',Buffer.alloc(8)),ftyp(),box('mdat',Buffer.alloc(8))]))),null);
 assert.equal(sniffVideo(png),null);
 assert.equal(sniffVideo(new Uint8Array(64)),null);
 const huge=Buffer.from(ok);huge.writeUInt32BE(0xffffff00,ok.length-48);assert.equal(sniffVideo(new Uint8Array(huge)),null);
});

let videoUrl,posterUrl,otherVideo;
await test('subir un vídeo: cuerpo MP4 tal cual, se guarda como video/mp4 y se sirve por rangos',async()=>{
 const r=await post('/api/files?purpose=video',mp4(),{'content-type':'video/mp4'});
 assert.equal(r.status,200);const data=await r.json();videoUrl=data.url;assert.equal(data.size,mp4().length);
 assert.equal(objects.get(keyOf(videoUrl)).httpMetadata.contentType,'video/mp4');
 const part=await files.GET(new Request('https://nexus.test'+videoUrl,{headers:{range:'bytes=4-7'}}));
 assert.equal(part.status,206);assert.equal(part.headers.get('content-type'),'video/mp4');assert.equal(Buffer.from(await part.arrayBuffer()).toString('latin1'),'ftyp');
 otherVideo=(await (await post('/api/files?purpose=video',mp4('mp42'),{'content-type':'video/mp4'})).json()).url;
 const form=new FormData();form.append('file',new File([png],'p.png'));form.append('purpose','image');
 posterUrl=(await (await files.POST(new Request('https://nexus.test/api/files',{method:'POST',headers:{origin:'https://nexus.test'},body:form}))).json()).url;
});
await test('subida de vídeo: tipo, contenido, tamaño, origen e identidad',async()=>{
 assert.equal((await post('/api/files?purpose=video',mp4(),{'content-type':'application/octet-stream'})).status,415);
 assert.equal((await post('/api/files?purpose=video','no es un vídeo',{'content-type':'video/mp4'})).status,400);
 assert.equal((await post('/api/files?purpose=video',new Uint8Array(),{'content-type':'video/mp4'})).status,400);
 assert.equal((await post('/api/files?purpose=video','x',{'content-type':'video/mp4','content-length':String(251*1024*1024)})).status,413);
 assert.equal((await files.POST(new Request('https://nexus.test/api/files?purpose=video',{method:'POST',headers:{origin:'https://otro.test','content-type':'video/mp4'},body:mp4()}))).status,403);
 globalThis.testUser=null;assert.equal((await post('/api/files?purpose=video',mp4(),{'content-type':'video/mp4'})).status,401);globalThis.testUser='test-miki';
 // Por la vía de siempre (multipart) un MP4 no es ni imagen ni PDF.
 const form=new FormData();form.append('file',new File([mp4()],'v.mp4'));form.append('purpose','image');
 assert.equal((await files.POST(new Request('https://nexus.test/api/files',{method:'POST',headers:{origin:'https://nexus.test'},body:form}))).status,400);
});

const story={id:'historia-momentos',kind:'story',title:'Historia',characters:[
 {id:'xer',name:'Xer',description:'',image:'',transformations:[{name:'Oni',description:'',image:'',abilities:'',trigger:''},{name:'Poder de angel',description:'',image:'',abilities:'',trigger:''}]},
 {id:'annie',name:'Annie',description:'',image:''},
 {id:'diray',role:'demon',name:'Diray',description:'',image:''},
 {id:'espada',role:'object',name:'Espada',description:'',image:''},
]};
const moment=(over={})=>({id:'m1',title:'Alas',video:videoUrl,poster:posterUrl,chapter:'c7',characters:['xer'],forms:{xer:'Poder de angel'},seconds:45,...over});
const save=entry=>entries.POST(new Request('https://nexus.test/api/entries',{method:'POST',headers:{origin:'https://nexus.test','content-type':'application/json'},body:JSON.stringify(entry)}));

await test('esquema: momentos opcionales, valores por defecto y límites',()=>{
 assert.equal(entrySchema.parse(story).moments,undefined);
 const m=entrySchema.parse({...story,moments:[{id:'a',title:' Uno ',video:'/api/files?key=u%2Fv'}]}).moments[0];
 assert.deepEqual([m.title,m.poster,m.text,m.characters,m.free,m.chapter,m.forms,m.seconds],['Uno','','',[],false,undefined,undefined,undefined]);
 for(const bad of [{title:''},{video:'https://example.com/v.mp4'},{video:''},{chapter:'../x'},{forms:{'mal id':'Oni'}},{seconds:-1},{text:'x'.repeat(2001)},{characters:['ok','mal id']}])
  assert.equal(entrySchema.safeParse({...story,moments:[{id:'a',title:'Uno',video:'/api/files?key=u%2Fv',...bad}]}).success,false,JSON.stringify(bad));
 assert.equal(entrySchema.safeParse({...story,moments:Array.from({length:201},(_,i)=>({id:'m'+i,title:'x',video:'/api/files?key=u%2Fv'}))}).success,false);
});
await test('guardar la ficha: el vídeo tiene que ser un vídeo tuyo y la portada una imagen',async()=>{
 const ok=await save({...story,moments:[moment()]});assert.equal(ok.status,200);
 assert.deepEqual((await ok.json()).entry.moments[0].forms,{xer:'Poder de angel'});
 const wrongVideo=await save({...story,moments:[moment({video:posterUrl})]});assert.equal(wrongVideo.status,400);assert.match((await wrongVideo.json()).error,/vídeo MP4/);
 assert.equal((await save({...story,moments:[moment({poster:otherVideo})]})).status,400);
 assert.equal((await save({...story,moments:[moment({video:'/api/files?key=test-miki%2Fno-existe'})]})).status,400);
 globalThis.testUser='otra';assert.equal((await save({...story,moments:[moment()]})).status,400);globalThis.testUser='test-miki';
});

const chapters=[{id:'c7',position:7,title:'Capítulo 7 – Alas del Firmamento'},{id:'c19',position:19,title:'Capítulo 19 – Oni'},{id:'c2',position:2,title:'Prólogo'}];
const full=entrySchema.parse({...story,moments:[
 {id:'b',title:'Bien peleado',video:'/api/files?key=u%2F1',chapter:'c19',characters:['xer','annie'],forms:{xer:'Oni'},seconds:30},
 {id:'s',title:'Suelto',video:'/api/files?key=u%2F2',characters:['nadie'],seconds:12.4},
 {id:'a',title:'Alas',video:'/api/files?key=u%2F3',chapter:'c7',characters:['xer'],forms:{xer:'No existe'},free:true,seconds:45},
 {id:'o',title:'Oni contra Diray',video:'/api/files?key=u%2F4',chapter:'c19',characters:['diray','xer'],text:'La luna roja.',seconds:40},
 {id:'g',title:'Capítulo borrado',video:'/api/files?key=u%2F5',chapter:'c99'},
]});
await test('orden de la historia: por capítulo y, dentro de cada uno, como se añadieron; sin capítulo al final',()=>{
 const v=M.momentsView(full,chapters);
 assert.deepEqual(v.cards.map(c=>c.moment.id),['a','b','o','s','g']);
 assert.deepEqual(v.groups.map(g=>[g.chapter?.id??null,g.cards.length]),[['c7',1],['c19',2],[null,2]]);
 assert.equal(v.seconds,127.4);assert.equal(v.free,1);
 assert.deepEqual(v.cards[1].cast.map(c=>c.label),['Xer · Oni','Annie']);
 assert.deepEqual(v.cards[0].cast.map(c=>[c.label,c.form]),[['Xer',-1]]);
 assert.deepEqual(v.cards[3].cast,[]);
 assert.deepEqual(M.filterCards(v.cards,{kind:'free',character:null}).map(c=>c.moment.id),['a']);
 assert.deepEqual(M.filterCards(v.cards,{kind:'canon',character:'diray'}).map(c=>c.moment.id),['o']);
 assert.deepEqual(M.momentCast(v.cards).map(p=>[p.character.name,p.n]),[['Xer',3],['Annie',1],['Diray',1]]);
 assert.deepEqual(M.momentsOf(full,'xer').map(m=>m.id),['b','a','o']);
});
await test('textos: capítulos, duraciones, portada y tamaño',()=>{
 assert.equal(M.chapterName('Capítulo 7 – Alas del Firmamento'),'Alas del Firmamento');
 assert.equal(M.chapterName('capitulo 12: Miedo'),'Miedo');
 assert.equal(M.chapterName('Prólogo'),'Prólogo');
 assert.equal(M.chapterLabel(chapters[1]),'Capítulo 19 · Oni');
 assert.deepEqual([M.formatDuration(45),M.formatDuration(59.6),M.formatDuration(3725),M.formatDuration(undefined)],['0:45','1:00','1:02:05','']);
 assert.deepEqual([M.formatTotal(0),M.formatTotal(20),M.formatTotal(420),M.formatTotal(4320)],['0 min','menos de 1 min','7 min','1 h 12 min']);
 assert.equal(M.posterTime(40),14);assert.ok(Math.abs(M.posterTime(0.5)-0.2)<1e-9);assert.equal(M.posterTime(NaN),0);
 assert.deepEqual(M.fitSize(1888,1072),{width:1280,height:727});assert.deepEqual(M.fitSize(848,480),{width:848,height:480});
});
await test('borrar un personaje del álbum lo quita de los momentos (y su forma); sin momentos no cambia nada',()=>{
 const pruned=pruneWorld({...full,characters:full.characters.filter(c=>c.id!=='xer')});
 assert.deepEqual(pruned.moments.map(m=>[m.id,m.characters,m.forms]),[['b',['annie'],undefined],['s',[],undefined],['a',[],undefined],['o',['diray'],undefined],['g',[],undefined]]);
 assert.equal('forms' in pruned.moments[0],false);
 assert.equal(pruneWorld(entrySchema.parse(story)).moments,undefined);
 assert.equal(pruneWorld(full).moments[0].forms.xer,'Oni');
});
await test('pantalla: vacía, por capítulos con portada, duración, reparto y versión libre',()=>{
 const noop=async()=>{};
 const empty=renderToStaticMarkup(createElement(Moments,{story:entrySchema.parse(story),chapters,save:noop,openCharacter(){},readChapter(){}}));
 assert.match(empty,/Las escenas de tu historia, en vídeo/);
 const html=renderToStaticMarkup(createElement(Moments,{story:full,chapters,save:noop,openCharacter(){},readChapter(){}}));
 assert.match(html,/5 momentos · 2 min de vídeo · en 2 capítulos · 1 versión libre/);
 const order=['CAPÍTULO 7','<h3>Alas del Firmamento</h3>','CAPÍTULO 19','Bien peleado','Oni contra Diray','SIN CAPÍTULO','Suelto'].map(t=>html.indexOf(t));
 assert.ok(order.every((n,i)=>n>=0&&(i===0||n>order[i-1])),'orden '+order);
 assert.match(html,/Versión libre/);assert.match(html,/0:45/);assert.match(html,/Xer · Oni/);
 assert.match(html,/Ver «Alas» \(0:45\)/);assert.match(html,/Leer el capítulo/);
 assert.match(html,/Todos los personajes/);assert.match(html,/Como en la historia <b>4<\/b>/);
});
await test('no canon: otras historias del mismo universo, al final, con nombres sin ficha y su filtro',()=>{
 for(const bad of [{guests:Array.from({length:13},(_,i)=>'P'+i)},{guests:['x'.repeat(61)]},{guests:['  ']},{noncanon:'sí'}])
  assert.equal(entrySchema.safeParse({...story,moments:[{id:'a',title:'Uno',video:'/api/files?key=u%2Fv',...bad}]}).success,false,JSON.stringify(bad));
 const plain=entrySchema.parse({...story,moments:[{id:'a',title:'Uno',video:'/api/files?key=u%2Fv'}]}).moments[0];
 assert.equal('noncanon' in plain||'guests' in plain,false,'los momentos de antes no cambian al leerlos');
 assert.deepEqual(M.parseGuests(' Fran, Ciscou;fran\n\nAmika , '),['Fran','Ciscou','Amika']);
 assert.equal(M.parseGuests(Array.from({length:20},(_,i)=>'P'+i).join(',')).length,12);
 assert.equal(M.parseGuests('x'.repeat(80))[0].length,60);
 const mix=entrySchema.parse({...full,moments:[...full.moments,
  {id:'n1',title:'El puño de la esperanza',video:'/api/files?key=u%2F6',noncanon:true,guests:['Sol','Miki'],seconds:30},
  {id:'n2',title:'Dos almas',video:'/api/files?key=u%2F7',noncanon:true,chapter:'c7',characters:['xer'],guests:['Fran','sol'],seconds:30}]});
 assert.deepEqual(mix.moments.map(M.kindOf),['canon','canon','free','canon','canon','noncanon','noncanon']);
 const v=M.momentsView(mix,chapters);
 assert.deepEqual(v.cards.map(c=>c.moment.id),['a','b','o','s','g','n1','n2']);
 assert.deepEqual(v.groups.map(g=>[g.chapter?.id??null,g.noncanon,g.cards.length]),[['c7',false,1],['c19',false,2],[null,false,2],[null,true,2]]);
 assert.equal(v.cards[6].chapter,null,'un no canon no se coloca en un capítulo aunque lo guarde');
 assert.deepEqual([v.free,v.noncanon],[1,2]);
 assert.deepEqual(['canon','free','noncanon'].map(kind=>M.filterCards(v.cards,{kind,character:null}).length),[4,1,2]);
 assert.deepEqual(M.filterCards(v.cards,{kind:'all',character:'guest:SOL'}).map(c=>c.moment.id),['n1','n2']);
 assert.deepEqual(M.filterCards(v.cards,{kind:'noncanon',character:'xer'}).map(c=>c.moment.id),['n2']);
 assert.deepEqual(M.momentGuests(v.cards).map(g=>[g.name,g.n]),[['Sol',2],['Fran',1],['Miki',1]]);
 const html=renderToStaticMarkup(createElement(Moments,{story:mix,chapters,save:async()=>{},openCharacter(){},readChapter(){}}));
 assert.match(html,/7 momentos · 3 min de vídeo · en 2 capítulos · 1 versión libre · 2 no canon/);
 const order=['SIN CAPÍTULO','NO CANON','Mismo universo, otras historias','El puño de la esperanza','Dos almas'].map(t=>html.indexOf(t));
 assert.ok(order.every((n,i)=>n>=0&&(i===0||n>order[i-1])),'orden '+order);
 assert.match(html,/Como en la historia <b>4<\/b>/);assert.match(html,/Versión libre <b>1<\/b>/);assert.match(html,/No canon <b>2<\/b>/);
 assert.match(html,/class="moment-guest"[^>]*>Sol</);assert.match(html,/<optgroup label="Sin ficha en el álbum">/);
 assert.equal((html.match(/class="moment-free">No canon</g)||[]).length,2);
});
await test('ficha del álbum: los momentos en los que sale el personaje',()=>{
 const html=renderToStaticMarkup(createElement(AlbumView,{story:full,focus:{index:0,form:-1},openMoment(){}}));
 assert.match(html,/<h3>Momentos<\/h3>/);assert.match(html,/Ver el momento «Bien peleado»/);assert.match(html,/Ver el momento «Oni contra Diray»/);
 const annie=renderToStaticMarkup(createElement(AlbumView,{story:{...full,moments:[]},focus:{index:1,form:-1}}));
 assert.doesNotMatch(annie,/<h3>Momentos<\/h3>/);
});
await test('copia completa en un archivo: los vídeos se listan pero no se meten dentro',async()=>{
 const real=globalThis.fetch;let videoRead=false,cancelled=false;
 // FileReader del navegador, lo justo para la copia.
 globalThis.FileReader??=class{readAsDataURL(blob){blob.arrayBuffer().then(b=>{this.result='data:'+blob.type+';base64,'+Buffer.from(b).toString('base64');this.onload?.();},e=>this.onerror?.(e));}};
 globalThis.fetch=async url=>{
  const u=String(url);
  const json=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
  if(u.startsWith('/api/entries'))return json({entries:[{...story,cover:'/api/files?key=u%2Fp',moments:[{id:'m',title:'x',video:'/api/files?key=u%2Fv'}]}]});
  if(u.startsWith('/api/anime/library'))return json({});
  if(u.startsWith('/api/activity'))return json({games:[],stories:[]});
  if(u.startsWith('/api/steam'))return json({configured:false,steamId:null,lastSync:null});
  if(u.startsWith('/api/chapters'))return json({chapters:[],log:[]});
  if(u==='/api/files?key=u%2Fv')return {ok:true,status:200,headers:new Headers({'content-type':'video/mp4'}),body:{async cancel(){cancelled=true;}},async blob(){videoRead=true;return new Blob([]);}};
  if(u==='/api/files?key=u%2Fp')return new Response(png,{headers:{'content-type':'image/png'}});
  return new Response('',{status:404});
 };
 try{
  const steps=[];const r=await buildBackup((done,total)=>steps.push(done+'/'+total));
  assert.equal(r.files,1);assert.equal(r.videos,1);assert.equal(r.missing,0);assert.equal(videoRead,false);assert.equal(cancelled,true);
  const copy=JSON.parse(await r.blob.text());
  assert.deepEqual(copy.videos,['/api/files?key=u%2Fv']);assert.deepEqual(Object.keys(copy.files),['/api/files?key=u%2Fp']);
  assert.equal(steps.at(-1),'2/2');
 }finally{globalThis.fetch=real;}
});
console.log(passed+' pruebas de Momentos superadas');
