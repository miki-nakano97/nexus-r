// Rutina: lo que el observador del programa NEXUS-R ve en este PC. Lógica del día y de la semana tipo,
// pantalla, el paso por el portero (solo este PC) y el reenvío al observador (un servidor falso), y
// el código C# del observador. Sin servidor de NEXUS ni programa real.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {readFileSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const out='.sites-runtime/rutina-test/';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
for(const [n,f] of [['lib','app/lib/routine.ts'],['view','app/routine.tsx'],['access','build/mobile-access.ts']])
 await build({entryPoints:[f],outfile:out+n+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=n=>import(pathToFileURL(resolve(out+n+'.mjs')).href);
const L=await mod('lib'),V=await mod('view'),A=await mod('access');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const H=3600;
const apps={'code.exe':{n:'Visual Studio Code',g:false},'chrome.exe':{n:'Google Chrome',g:false},'eldenring.exe':{n:'ELDEN RING',g:true},'raro.exe':{n:'Raro',g:false}};
function day(extra={}){
 return {dia:'2026-12-14',claves:['code.exe','chrome.exe|YouTube','eldenring.exe','chrome.exe|Wikipedia','raro.exe','','privado'],titulos:['index.ts','Un vídeo','ELDEN RING','Gato','x','','Privado'],
  tramos:[
   [9*H,9*H+1800,0,0,0],          // programar 30 min
   [9*H+1830,10*H+600,0,0,0],     // 30 s después: la misma barra
   [10*H+600,10*H+1500,1,1,1],    // ver, mirando sin teclado
   [10*H+1500,10*H+1800,5,5,2],   // fuera: no cuenta
   [10*H+1800,12*H,2,2,0],        // jugar, cruza dos horas
   [12*H,12*H+30,3,3,0],          // navegar 30 s: carril de menos de un minuto, no se dibuja
   [13*H,13*H+600,6,6,0],         // privado
   [5,-1,0,0,0],[100,50,0,0,0],[0,10,99,0,0],[0,10,0,0,7], // basura: fuera de rango, al revés, índices rotos, estado raro
  ],
  capturas:[
   {t:9*H+60,k:'code.exe',ti:'index.ts',tx:'const x',largo:7,img:true,a:'Programando NEXUS',c:'programar',d:'index.ts'},
   {t:9*H+120,k:'raro.exe',ti:'x',tx:'',largo:0,img:true,a:'Editando un vídeo',c:'crear'},
   {t:9*H+180,k:'raro.exe',ti:'x',tx:'',largo:0,img:false,a:'Editando un vídeo',c:'crear'},
   {t:9*H+240,k:'raro.exe',ti:'x',tx:'',largo:0,img:true},
  ],
  apps,...extra};
}
const status=(over={})=>({version:1,programa:'NEXUS-R',activo:true,pausado:false,
 ajustes:{activo:true,capturas:true,lector:true,ia:true,pantallas:'activa',intervalo:60,ancho:1600,iaCada:10,diasCapturas:14,diasRegistro:0,ausenteTras:180,modelo:'gemma4:12b',privadoApps:['keepass.exe'],privadoTitulos:['incógnito'],juegos:[],pausaIndefinida:false,pausaHasta:''},
 ahora:{k:'code.exe',titulo:'routine.ts — NEXUS',estado:0,desde:9*H,nombre:'Visual Studio Code'},hoy:{dia:'2026-12-14',capturas:4},
 lector:{disponible:true,idioma:'es-ES'},ia:{estado:'lista',modelo:'gemma4:12b',pendientes:3,error:'',ultima:''},disco:{bytes:5_000_000,dias:2},carpeta:'C:\\Users\\x\\Documents\\NEXUS-R-programa\\rutina',hora:'2026-12-14T12:00:00',...over});

await test('parsing: a good status, day and digests pass; broken parts are dropped, never trusted',()=>{
 assert.equal(L.parseStatus(status()).ahora.nombre,'Visual Studio Code');
 assert.equal(L.parseStatus({...status(),programa:'otro'}),null);assert.equal(L.parseStatus(null),null);assert.equal(L.parseStatus({...status(),ajustes:{}}),null);
 const d=L.parseDay(day());
 assert.equal(d.tramos.length,7,'the five broken segments are gone');
 assert.equal(L.parseDay({...day(),dia:'2026-12-14\n'}),null);assert.equal(L.parseDay({...day(),capturas:[{t:99999}]}),null);
 const good={v:1,dia:'2026-12-10',estados:[100,0,0],primero:1,ultimo:2,inicio:-1,madrugada:-1,horas:[[9,'code.exe',100]],titulos:[],apps:{},titular:''};
 const list=L.parseDigests({dias:[{...good,dia:'2026-12-12'},{nope:1},good,{...good,horas:[[25,'x',1]]}]});
 assert.deepEqual(list.map(x=>x.dia),['2026-12-10','2026-12-12'],'sorted, bad ones skipped');
 assert.equal(L.parseDigests({dias:[{...good,inicio:undefined,madrugada:undefined}]})[0].inicio,-1,'an older digest without the night fields still reads');
 assert.deepEqual(L.parseDigests('x'),[]);
});

await test('categories: your choice first, then games, known sites and programs, what the AI saw, and the browser',()=>{
 assert.equal(L.categorize('eldenring.exe',apps),'jugar');
 assert.equal(L.categorize('chrome.exe|YouTube',apps),'ver');assert.equal(L.categorize('chrome.exe|GitHub',apps),'programar');
 assert.equal(L.categorize('chrome.exe|Wikipedia',apps),'navegar');assert.equal(L.categorize('code.exe',apps),'programar');
 assert.equal(L.categorize('discord.exe',{}),'comunicar');assert.equal(L.categorize('steam.exe',{}),'jugar');assert.equal(L.categorize('vlc.exe',{}),'ver');
 assert.equal(L.categorize('raro.exe',apps),'otros');
 assert.equal(L.categorize('raro.exe',apps,{crear:2,ver:1}),'crear','the AI decides only with a clear majority');
 assert.equal(L.categorize('raro.exe',apps,{crear:1,ver:1}),'otros');
 assert.equal(L.categorize('code.exe',apps,undefined,{'code.exe':'crear'}),'crear');
 assert.equal(L.categorize('code.exe',apps,undefined,{'code.exe':'hackear'}),'programar','an unknown override is ignored');
 assert.equal(L.categorize('privado',apps),'otros');
 assert.deepEqual(L.appLabel('chrome.exe|YouTube',apps),{name:'YouTube',sub:'Google Chrome'});
 assert.deepEqual(L.appLabel('nuevo.exe',{}),{name:'nuevo',sub:''});
});

await test('day: lanes by category, short gaps joined, away and tiny lanes left out, hours split, captures labelled',()=>{
 const m=L.dayModel(L.parseDay(day()));
 assert.equal(m.active,1800+(1800+600-30)+(H+1800)+30+600,'using');assert.equal(m.watching,900);assert.equal(m.away,300);
 assert.equal(m.first,9*H);assert.equal(m.last,13*H+600);
 const lane=c=>m.lanes.find(l=>l.cat===c);
 assert.deepEqual(m.lanes.map(l=>l.cat),['jugar','ver','programar','otros'],'fixed order; Navegar (30 s) is too short to draw');
 assert.equal(lane('programar').bars.length,1,'a 30 s gap does not split the bar');
 assert.deepEqual([lane('programar').bars[0].a,lane('programar').bars[0].b],[9*H,10*H+600]);
 assert.equal(lane('ver').bars[0].state,1);
 assert.equal(m.hourly[10]+m.hourly[11],600+900+1800+H,'the game splits across hours');assert.equal(m.hourly[11],H);
 assert.equal(m.apps[0].key,'eldenring.exe');assert.equal(m.apps.find(a=>a.key==='privado').name,'Privado');
 assert.equal(m.captures.find(c=>c.t===9*H+240).cat,'crear','a capture the AI has not read takes its program\'s category from the other captures');
 assert.equal(L.dayModel(L.parseDay(day()),{'eldenring.exe':'ver'}).lanes.find(l=>l.cat==='ver').seconds,900+1.5*H,'overrides move time between lanes');
 const empty=L.dayModel(L.parseDay({...day(),tramos:[],capturas:[]}));
 assert.deepEqual([empty.present,empty.lanes.length,empty.first],[0,0,-1]);
});

await test('day: the timeline window covers the activity and now, at least six hours',()=>{
 assert.deepEqual(L.timeWindow(-1,-1),[8,24]);
 assert.deepEqual(L.timeWindow(9*H,13*H+600),[9,15]);
 assert.deepEqual(L.timeWindow(9*H,10*H,20*H+5),[9,21]);
 assert.deepEqual(L.timeWindow(23*H,24*H),[18,24]);assert.deepEqual(L.timeWindow(0,600),[0,6]);
 assert.equal(L.clock(25*H+30*60),'01:30','past midnight wraps');assert.equal(L.duration(5400),'1 h 30 min');assert.equal(L.duration(40),'40 s');
 assert.equal(L.q("a (b)!"),'a%20%28b%29%21');
});

const dig=(dia,{inicio=9*H,ultimo=23*H,madrugada=-1,present=8*H,horas=[[10,'code.exe',H]]}={})=>({v:1,dia,estados:[present,0,600],primero:madrugada>=0?600:inicio,ultimo,inicio,madrugada,horas,titulos:[],apps,titular:''});
await test('routine: only finished days count, nights past midnight end the day before, busiest weekday and a 30-day series',()=>{
 const list=L.parseDigests({dias:[
  dig('2026-12-07',{ultimo:23*H}),                          // lunes
  dig('2026-12-08',{madrugada:H+1800,ultimo:22*H}),          // martes: la noche del lunes siguió hasta la 1:30
  dig('2026-12-09',{present:12*H,horas:[[10,'eldenring.exe',H],[11,'eldenring.exe',H]]}),
  dig('2026-12-10',{present:300}),                           // 5 min: no cuenta
  dig('2026-12-14',{present:10*H}),                          // hoy: a medias
 ]});
 const r=L.routineModel(list,'2026-12-14');
 assert.equal(r.days,3);assert.equal(r.from,'2026-12-07');assert.equal(r.to,'2026-12-09');
 assert.equal(r.start,9*H);
 assert.equal(r.end,23*H,'median of 25:30 (Monday, through the night), 22:00 and 23:00');
 assert.equal(L.clock(L.routineModel(list.slice(0,2),'2026-12-14').end),'23:45','two days: halfway between 22:00 (Tuesday) and 01:30 (Monday night)');
 assert.equal(r.busiest,2,'Wednesday');assert.equal(r.series.length,30);assert.equal(r.series[29].day,'2026-12-14');
 const mondayTen=r.heat[0*24+10];assert.equal(mondayTen.minutes,60);assert.equal(mondayTen.top,'code.exe');assert.equal(mondayTen.level,4);
 assert.equal(r.heat[2*24+11].top,'eldenring.exe');assert.equal(r.heat[5*24+3].level,0);
 assert.equal(r.top[0].key,'code.exe');assert.equal(r.top.find(t=>t.key==='eldenring.exe').cat,'jugar');
 const none=L.routineModel([],'2026-12-14');assert.deepEqual([none.days,none.start,none.end,none.busiest,none.average],[0,null,null,null,null]);
});

await test('screen: the consent card says what it does before anything is watched; the timeline has labels, a legend and a table',()=>{
 const consent=renderToStaticMarkup(createElement(V.Consent,{status:status({activo:false}),turnOn:()=>{},busy:false}));
 const lightConsent=renderToStaticMarkup(createElement(V.Consent,{status:status({activo:false,ajustes:{...status().ajustes,activo:false,iaJugando:true,modeloLigero:'gemma3:4b'}}),turnOn:()=>{},busy:false}));
 assert.ok(lightConsent.includes('gemma3:4b')&&lightConsent.includes('solo en el procesador, con la prioridad mínima y como mucho el 25 %'),'the light mode is told before turning it on');
 for(const text of ['Cada 5 segundos','Nunca qué teclas pulsas','Nada sale de este PC','gemma4:12b','14 días','ENCENDER EL OBSERVADOR','incógnito','Mientras juegas no toca la gráfica','espera a que termines'])
  assert.ok(consent.includes(text),text);
 const v=L.parseDay(day()),m=L.dayModel(v);
 const tl=renderToStaticMarkup(createElement(V.Timeline,{model:m,apps:v.apps,now:12*H}));
 for(const text of ['Jugar','Ver y escuchar','Programar','Mirando, sin teclado ni ratón','Ver tabla','rt-now-line'])assert.ok(tl.includes(text),text);
 assert.ok(!tl.includes('>Navegar<'),'no lane for 30 s');
 assert.match(tl,/aria-label="Programar: 1 h 10 min en 1 bloque"/);
 const tiles=renderToStaticMarkup(createElement(V.Tiles,{model:m,shots:4}));assert.ok(tiles.includes('09:00')&&tiles.includes('Capturas'));
 const weeks=renderToStaticMarkup(createElement(V.Weeks,{data:L.routineModel([],'2026-12-14')}));
 assert.ok(weeks.includes('Con unos pocos días más'),'an honest empty state');
 assert.equal(L.aiText(status({ia:{estado:'sin-modelo',modelo:'gemma4:12b',pendientes:0,error:'',ultima:''}})).text,'Falta el modelo gemma4:12b. En una terminal: ollama pull gemma4:12b');
 assert.equal(L.aiText(status({ia:{estado:'esperando',modelo:'m',pendientes:2,error:'',ultima:''}})).tone,'ok');
 // Modo ligero: lo dice tal cual (procesador, hilos, tope, sin gráfica); un observador anterior, sin esos campos, se sigue leyendo.
 const light={activo:true,modelo:'gemma3:4b',hilos:4,procesador:25};
 const playing=L.aiText(L.parseStatus(status({ia:{estado:'leyendo-ligero',modelo:'gemma4:12b',pendientes:2,error:'',ultima:'',ligero:light}})));
 assert.match(playing.text,/gemma3:4b, solo con el procesador \(4 hilos, como mucho el 25 %\) y sin tocar la gráfica/);
 assert.match(L.aiText(status({ia:{estado:'esperando',modelo:'m',pendientes:0,error:'',ultima:'',ligero:light}})).text,/solo lee en modo ligero/);
 assert.match(L.aiText(status({ia:{estado:'esperando',modelo:'m',pendientes:0,error:'',ultima:''}})).text,/no lee mientras juegas/);
 const missing=L.aiText(status({ia:{estado:'sin-modelo-ligero',modelo:'m',pendientes:0,error:'',ultima:'',ligero:light}}));
 assert.equal(missing.tone,'warn');assert.match(missing.text,/ollama pull gemma3:4b/);
 const old=L.parseStatus(status());assert.equal(old.ajustes.iaJugando,false,'an older observer has no light mode');assert.equal(old.ia.ligero,undefined);
 assert.equal(L.parseStatus(status({ajustes:{...status().ajustes,iaJugando:true,modeloLigero:'gemma3:4b'}})).ajustes.modeloLigero,'gemma3:4b');
 assert.equal(L.parseDay({...day(),capturas:[{t:600,k:'0',ti:'',tx:'',largo:0,img:true,a:'Jugando',c:'jugar',d:'',l:true}]}).capturas[0].l,true);
 assert.deepEqual(L.lines(' a.exe\n\nA.EXE\nb\nKeePass.exe\n',true),['a.exe','keepass.exe'],'trimmed, lower case, no repeats, no one-letter lines');
});

await test('two screens and the AI at once: each screen named and cropped, the old ones still read, and it says so',()=>{
 // Dos pantallas de lado (3200×900): izquierda y derecha, la de la ventana en uso marcada.
 const two={t:600,k:'0',ti:'',tx:'',largo:0,img:true,sc:[[0,0,0.5,1],[0.5,0,0.5,1]],f:1,ar:3.5556};
 const parsed=L.parseDay({...day(),capturas:[two]}).capturas[0];
 assert.deepEqual(parsed.sc,[[0,0,0.5,1],[0.5,0,0.5,1]]);
 assert.deepEqual(L.screensOf(parsed).map(x=>[x.name,x.front]),[['Izquierda',false],['Derecha',true]]);
 assert.deepEqual(L.screensOf({...two,sc:[[0,0,0.5,0.5],[0.5,0.5,0.5,0.5],[0,0.5,0.5,0.5]],f:0}).map(x=>x.name),['Pantalla 1','Pantalla 2','Pantalla 3'],'not side by side: numbered');
 assert.deepEqual(L.screensOf({t:1}),[],'one screen: nothing to choose');
 // Lo raro no se cree: fuera de 0–1, una sola pantalla o sin proporción, la captura se lee entera.
 for(const bad of [[[0,0,2,1],[0.5,0,0.5,1]],[[0,0,1,1]],'x'])assert.equal(L.parseDay({...day(),capturas:[{...two,sc:bad}]}).capturas[0].sc,undefined,JSON.stringify(bad));
 assert.deepEqual(L.screensOf(L.parseDay({...day(),capturas:[{...two,ar:undefined}]}).capturas[0]),[]);
 // La galería enseña la de en uso con su marca; el visor deja elegir.
 const g=renderToStaticMarkup(createElement(V.Gallery,{day:'2026-12-14',model:L.dayModel(L.parseDay({...day(),capturas:[{...two,a:'Jugando',c:'jugar'}]}))}));
 assert.ok(g.includes('2 pantallas')&&g.includes('rt-crop'),'the gallery crops the screen in use and says there are two');
 assert.match(g,/left:-100\.000%/,'the right half is shown');
 // Al momento: el estado lo dice, y un observador anterior sin el ajuste se sigue leyendo.
 const now=L.parseStatus(status({ajustes:{...status().ajustes,iaAlMomento:true,pantallas:'todas'},ia:{estado:'lista',modelo:'gemma4:12b',pendientes:0,error:'',ultima:'',cargada:true}}));
 assert.equal(L.aiText(now).text,'IA local lista (gemma4:12b) · lee cada captura al momento, ya cargada en la gráfica · todo leído.');
 assert.equal(L.aiText({...now,ia:{...now.ia,estado:'leyendo'}}).text,'La IA está leyendo la última captura (gemma4:12b).');
 assert.equal(L.parseStatus(status()).ajustes.iaAlMomento,false,'an older observer reads in batches');
 const consent=renderToStaticMarkup(createElement(V.Consent,{status:{...now,activo:false},turnOn:()=>{},busy:false}));
 for(const text of ['de todas tus pantallas, cada una a tamaño completo','lee cada captura al momento','el de hoy, cada hora','salen tapadas en negro'])assert.ok(consent.includes(text),text);
});

await test('observer: two screens captured apart with private windows blacked out, and the AI reads each capture at once and leaves the graphics card to games',()=>{
 const cs=readFileSync('programa/Observador.cs','utf8');
 // Cada pantalla por separado y a tamaño completo: «ancho» es por pantalla.
 assert.match(cs,/double scale = Math\.Min\(1\.0, width \/ \(double\)Math\.Max\(1, parts\.Count == 0 \? area\.Width : parts\.Max\(p => p\.Width\)\)\);/);
 assert.match(cs,/record\["sc"\] = PartsText\(stored\); record\["f"\] = frontIndex;/);
 assert.match(cs,/using \(Bitmap screen = full\.Clone\(parts\[index\], PixelFormat\.Format32bppPArgb\)\) read = ScreenReader\.Read\(screen\);/,'the reader goes screen by screen');
 // Lo privado y NEXUS se tapan en cualquier pantalla, mirado antes y después de copiar, solo lo que se ve.
 assert.match(cs,/secret = exe == "nexus-r\.exe" \|\| IsPrivate\(exe, Clean\(w\.Title, 300\)\);/);
 assert.match(cs,/using \(Region hide = SensitiveRegion\(\)\)\s*\{\s*using \(Graphics g = Graphics\.FromImage\(full\)\) g\.CopyFromScreen[^\n]*\n\s*using \(Region after = SensitiveRegion\(\)\) hide\.Union\(after\);[^]*?g\.FillRegion\(Brushes\.Black, hide\);/);
 assert.ok(cs.indexOf('g.FillRegion(Brushes.Black, hide)')<cs.indexOf('ulong[] hash = Fingerprint(full);'),'blacked out before anything reads or stores the image');
 assert.match(cs,/bool seeThrough = \(ex & \(0x80000 \| 0x20\)\) != 0;/,'a see-through window on top does not hide what is under it');
 assert.match(cs,/if \(DwmGetWindowAttribute\(w, 14, out cloaked, 4\) == 0 && cloaked != 0\) continue;/);
 // La IA: una imagen por pantalla, la de en uso primero, y sin comentar lo tapado.
 assert.match(cs,/foreach \(int index in FrontFirst\(shot\.Parts\.Count, shot\.Front\)\)/);
 assert.match(cs,/Las zonas negras son ventanas privadas tapadas a propósito: no las comentes\./);
 // Al momento: cada captura despierta a la IA; el modelo se queda cargado 5 min y se descarga al jugar, con batería, en pausa o al salir.
 assert.match(cs,/\(settings\.AiNow && newShot && !Paused\(now\)\)/);
 assert.match(cs,/request\["keep_alive"\] = light \? "2m" : now \? "5m" : "3m";/);
 assert.match(cs,/if \(game && bigWarm\) CoolDown\("hay un juego delante"\);/,'a game takes the graphics card back at once');
 assert.match(cs,/if \(!warmWanted\) CoolDown\([^)]*\);\s*else if \(SystemInformation\.PowerStatus\.PowerLineStatus == PowerLineStatus\.Offline\) CoolDown\("con batería"\);/);
 assert.match(cs,/if \(busyNow != Free && bigWarm\) UnloadBig\(model, /);
 assert.match(cs,/bigWarm = false;\s*if \(LoadedVram\(model\) < 0\) return;/,'never asks to unload a model that is not loaded (that would load it)');
 assert.match(cs,/if \(LoadedVram\(model\) >= 0\) return use >= 40 \? GpuInUse : Free;/,'its own loaded model fits by definition: only someone else working the card counts (Ollama under-reports what it reserves)');
 assert.match(cs,/if \(!now\) UnloadBig\(model, null\);/,'in batches it still unloads at the end');
 assert.match(cs,/if \(since >= 0 && since < 3000\) Thread\.Sleep\(\(int\)\(3000 - since\)\);/,'the card is measured 3 s after its own last read, not during it');
 assert.match(cs,/if \(game && exe != ""\) gamesSeen\[Path\.GetFileNameWithoutExtension\(exe\)\] = now;/,'every game seen in front is remembered');
 assert.match(cs,/if \(game \|\| GameBehind\(\)\) return Playing;/,'an alt-tab out of a match does not load the big model');
 assert.match(cs,/private const int GameBehindMinutes = 10;/);
 assert.match(cs,/Process\.GetProcessesByName\(name\)/,'only while that game is still open');
 // El resumen de hoy, cada hora y solo con algo nuevo; hoy nunca queda marcado como vacío.
 assert.match(cs,/now && readToday > 0 && \(DateTime\.Now - lastTodaySummary\)\.TotalMinutes >= 60/);
 assert.match(cs,/else if \(day != today && error\.StartsWith\("Ese día"\)\)/);
 // Mientras juegas, el modelo pequeño no se carga con cada captura: como mucho cada 5 minutos (o con 5 esperando).
 assert.match(cs,/if \(!test && waiting < 5 && \(DateTime\.Now - lastLight\)\.TotalMinutes < 5\) return;/);
});

// ---------- el portero ----------
const PC='127.0.0.1',TS='100.101.102.103';
function req({remote=PC,url='/',method='GET',host='127.0.0.1:5173',headers={}}={}){
 const h={host,...headers};const raw=[];for(const [k,v] of Object.entries(h))raw.push(k,v);
 return {url,method,headers:h,rawHeaders:raw,socket:{remoteAddress:remote}};
}
function res(){return {statusCode:200,headers:{},body:'',setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(b=''){this.body+=b;}};}
function run(gate,request){const response=res();let next=false;gate(request,response,()=>{next=true;});return {response,next};}
let n=0;
function setup({marked=false}={}){
 const dir=resolve(out,'estado-'+(++n));mkdirSync(dir,{recursive:true});
 if(marked)writeFileSync(join(dir,A.PROGRAM_MARK),'x');
 const lock=new A.ProgramLock(dir,()=>1_000_000);
 const store=new A.DeviceStore(join(dir,'movil.json'));
 const calls=[];
 const gate=A.createGate({store,lock,address:()=>({host:'0.0.0.0',port:5173}),tailscale:()=>TS,bunker:(p,r)=>r.end('b'),bot:(p,r)=>r.end('b'),
  routine:(request,response,target)=>{calls.push([request.method,target]);response.end('rutina');}});
 return {gate,calls,lock,store};
}
const post={'x-nexus':'1',origin:'http://127.0.0.1:5173','content-type':'application/json'};

await test('gate: routes map one to one; anything else, or with odd characters, does not exist',()=>{
 assert.equal(A.routineTarget('/__nexus/rutina/v1/estado','GET'),'/v1/estado');
 assert.equal(A.routineTarget('/__nexus/rutina/v1/dia','GET','?d=2026-12-14'),'/v1/dia?d=2026-12-14');
 assert.equal(A.routineTarget('/__nexus/rutina/v1/captura','GET','?d=2026-12-14&t=3600&mini=1'),'/v1/captura?d=2026-12-14&t=3600&mini=1');
 assert.equal(A.routineTarget('/__nexus/rutina/v1/icono','GET','?e=chrome.exe'),'/v1/icono?e=chrome.exe');
 assert.equal(A.routineTarget('/__nexus/rutina/v1/borrar','POST','?todo=1'),'/v1/borrar','a POST never carries a query');
 for(const [p,m,s] of [['/__nexus/rutina/v1/borrar','GET',''],['/__nexus/rutina/v1/estado','POST',''],['/__nexus/rutina/v1/estado','DELETE',''],['/__nexus/rutina/v1/otra','GET',''],
  ['/__nexus/rutina/v1/../estado','GET',''],['/__nexus/rutina/v2/estado','GET',''],['/__nexus/rutina/v1/dia','GET','?d=<x>'],['/__nexus/rutina/v1/dia','GET','?d='+'1'.repeat(400)],['/__nexus/rutina/v1/dia','GET','?d=a b']])
  assert.equal(A.routineTarget(p,m,s),null,p+' '+m+' '+s);
});

await test('gate: this PC reads; writing needs the NEXUS header, the same origin and JSON; other sites and hosts get nothing',()=>{
 const s=setup();
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/estado'})).response.body,'rutina');
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/estado',headers:{'sec-fetch-site':'same-origin'}})).response.body,'rutina');
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/captura?d=2026-12-14&t=1',headers:{'sec-fetch-site':'cross-site'}})).response.statusCode,403,'another site cannot even embed a capture');
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/estado',headers:{'sec-fetch-site':'same-site'}})).response.statusCode,403);
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/estado',host:'evil.example:5173'})).response.statusCode,404,'DNS rebinding');
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/pausa',method:'POST',headers:post})).response.body,'rutina');
 for(const bad of [{...post,'x-nexus':undefined},{...post,origin:'http://evil.example'},{...post,origin:undefined},{...post,'content-type':'text/plain'}]){
  const h=Object.fromEntries(Object.entries(bad).filter(([,v])=>v!==undefined));
  assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/borrar',method:'POST',headers:h})).response.statusCode,403,JSON.stringify(h));
 }
 assert.equal(run(s.gate,req({url:'/__nexus/rutina/v1/nada'})).response.statusCode,404);
 assert.deepEqual(s.calls,[['GET','/v1/estado'],['GET','/v1/estado'],['POST','/v1/pausa']]);
});

await test('gate: phones never see the routine, not even paired; the LAN neither; the program lock still applies',()=>{
 const s=setup();
 const code=JSON.parse(run(s.gate,req({url:'/__nexus/movil/codigo',method:'POST',headers:{'x-nexus':'1',origin:'http://127.0.0.1:5173'}})).response.body);
 const u=new URL(code.url);
 const paired=run(s.gate,req({remote:TS,host:TS+':5173',url:u.pathname+u.search,headers:{'user-agent':'Mozilla/5.0 (Linux; Android 15) Mobile'}}));
 const cookie=paired.response.headers['set-cookie'].split(';')[0];
 assert.equal(run(s.gate,req({remote:TS,host:TS+':5173',url:'/',headers:{cookie}})).next,true,'the phone is paired');
 const phone=run(s.gate,req({remote:TS,host:TS+':5173',url:'/__nexus/rutina/v1/estado',headers:{cookie}}));
 assert.equal(phone.response.statusCode,403);assert.match(phone.response.body,/solo se ve en el PC/);
 assert.equal(run(s.gate,req({remote:TS,host:TS+':5173',url:'/__nexus/rutina/v1/captura?d=2026-12-14&t=1'})).response.statusCode,401);
 assert.equal(run(s.gate,req({remote:'192.168.1.20',url:'/__nexus/rutina/v1/estado'})).response.statusCode,403);
 const locked=setup({marked:true});const key=locked.lock.current();
 assert.equal(run(locked.gate,req({url:'/__nexus/rutina/v1/estado'})).response.statusCode,403,'a browser on this PC is stopped by the lock first');
 assert.equal(run(locked.gate,req({url:'/__nexus/rutina/v1/estado',headers:{cookie:A.PROGRAM_COOKIE+'='+key}})).response.body,'rutina','the program window passes');
 assert.deepEqual(s.calls,[]);
 const none=A.createGate({store:s.store,address:()=>({host:'127.0.0.1',port:5173}),tailscale:()=>null});
 assert.equal(run(none,req({url:'/__nexus/rutina/v1/estado'})).response.statusCode,404,'without the routine option the routes do not exist');
});

// ---------- el reenvío al observador ----------
function fakeObserver(){
 const seen=[];
 const server=createServer((request,response)=>{
  let body='';request.on('data',c=>{body+=c;});request.on('end',()=>{
   seen.push({method:request.method,url:request.url,host:request.headers.host,auth:request.headers.authorization,origin:request.headers.origin,cookie:request.headers.cookie,body});
   if(request.url.startsWith('/v1/captura')){response.writeHead(200,{'Content-Type':'image/jpeg'});response.end(Buffer.from([0xff,0xd8,0xff]));return;}
   response.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});response.end('{"ok":true}');
  });
 });
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r({server,seen,port:server.address().port})));
}
function proxied(target,runtime,{method='GET',body=null,headers={}}={}){
 return new Promise(done=>{
  const listeners={};const request={method,headers:{...headers,...(body!==null?{'content-length':String(Buffer.byteLength(body))}:{})},on(ev,fn){listeners[ev]=fn;return this;}};
  const chunks=[];const response={statusCode:200,headersSent:false,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},
   write(c){chunks.push(Buffer.from(c));return true;},end(c){if(c)chunks.push(Buffer.from(c));this.headersSent=true;done({status:this.statusCode,headers:this.headers,body:Buffer.concat(chunks)});},
   on(){return this;},once(){return this;},emit(){return true;},removeListener(){return this;}};
  A.proxyRoutine(request,response,target,runtime);
  if(method==='POST'){if(body)listeners.data?.(Buffer.from(body));listeners.end?.();}
 });
}

await test('proxy: adds the key and its own Host, passes queries and JSON, never caches, and refuses junk',async()=>{
 const o=await fakeObserver();
 try{
  const runtime={port:o.port,key:'k'.repeat(43)};
  const r=await proxied('/v1/dia?d=2026-12-14',runtime,{headers:{cookie:'nexus_programa=secreta',origin:'http://127.0.0.1:5173'}});
  assert.equal(r.status,200);assert.equal(JSON.parse(r.body).ok,true);assert.equal(r.headers['cache-control'],'private, no-store');
  assert.deepEqual(o.seen[0],{method:'GET',url:'/v1/dia?d=2026-12-14',host:'127.0.0.1:'+o.port,auth:'Bearer '+'k'.repeat(43),origin:undefined,cookie:undefined,body:''},'no cookie or origin crosses over');
  const img=await proxied('/v1/captura?d=2026-12-14&t=1',runtime);assert.equal(img.headers['content-type'],'image/jpeg');assert.equal(img.body[0],0xff);
  const p=await proxied('/v1/pausa',runtime,{method:'POST',body:'{"minutos":60}'});
  assert.equal(p.status,200);assert.equal(o.seen.at(-1).body,'{"minutos":60}');assert.equal(o.seen.at(-1).method,'POST');
  assert.equal((await proxied('/v1/pausa',runtime,{method:'POST',body:''})).status,200);assert.equal(o.seen.at(-1).body,'{}');
  const before=o.seen.length;
  assert.equal((await proxied('/v1/pausa',runtime,{method:'POST',body:'{nope'})).status,400);
  assert.equal((await proxied('/v1/ajustes',runtime,{method:'POST',body:'{"a":"'+'x'.repeat(70*1024)+'"}'})).status,413);
  assert.equal(o.seen.length,before,'nothing bad reached the observer');
  assert.equal((await proxied('/v1/estado',null)).status,503,'program not running');
  o.server.close();await new Promise(r=>setTimeout(r,50));
  const down=await proxied('/v1/estado',runtime);assert.equal(down.status,503);assert.match(String(down.body),/no responde/);
 }finally{o.server.close();}
});

await test('proxy: the runtime file is read as written by the program, and only if it looks right',()=>{
 const dir=resolve(out,'runtime');mkdirSync(dir,{recursive:true});const f=join(dir,A.ROUTINE_FILE);
 assert.equal(A.readRoutineRuntime(dir),null);
 writeFileSync(f,'\uFEFF'+JSON.stringify({puerto:47915,clave:'a'.repeat(43),pid:1}));assert.deepEqual(A.readRoutineRuntime(dir),{port:47915,key:'a'.repeat(43)});
 for(const bad of [{puerto:80,clave:'a'.repeat(43)},{puerto:47915,clave:'corta'},{puerto:47915,clave:'a'.repeat(42)+'\n'},{puerto:'47915x',clave:'a'.repeat(43)}]){
  writeFileSync(f,JSON.stringify(bad));assert.equal(A.readRoutineRuntime(dir),null,JSON.stringify(bad));
 }
 writeFileSync(f,'{roto');assert.equal(A.readRoutineRuntime(dir),null);
});

// ---------- el observador (C#) ----------
await test('observer: C# 5, local only, encrypted with this Windows user, never reads the keyboard, and off until turned on',()=>{
 const cs=readFileSync('programa/Observador.cs','utf8');
 for(const [bad,why] of [[/(^|[\s(=,+:])\$"/m,'string interpolation'],[/\?\.[A-Za-z]/,'null-conditional'],[/\bnameof\(/,'nameof'],[/\bout var\b/,'out var'],[/=> *[^;{]+;\s*\n\s*(public|private|internal)/,'expression-bodied member']])
  assert.ok(!bad.test(cs),'C# 5: no '+why);
 assert.match(cs,/new TcpListener\(IPAddress\.Loopback, port\)/,'listens on loopback only');
 assert.match(cs,/if \(host != "127\.0\.0\.1:" \+ port && host != "localhost:" \+ port\)/);
 assert.match(cs,/if \(headers\.ContainsKey\("origin"\)\) \{ SendError\(stream, 403/,'no browser page can call it directly');
 assert.match(cs,/SameText\(given, "Bearer " \+ token\)/);
 assert.match(cs,/runtime\["clave"\] = token/);assert.ok(!/Log\([^\n]*token/.test(cs),'the key is never logged');
 assert.match(cs,/DataProtectionScope\.CurrentUser/);assert.match(cs,/HMACSHA256/);
 for(const api of ['SetWindowsHookEx','GetAsyncKeyState','GetKeyState','WH_KEYBOARD','GetKeyboardState','RegisterRawInputDevices'])assert.ok(!cs.includes(api),'never reads keys: '+api);
 assert.match(cs,/GetLastInputInfo/,'only when the last input was, not what it was');
 assert.match(cs,/public bool Active = false,/,'off by default');
 assert.match(cs,/exe != "nexus-r\.exe"/,'never captures its own window');
 assert.match(cs,/Native\.NoInherit\(candidate\.Server\.Handle\);[^\n]*\n\s*candidate\.Start/,'the API port is not inherited by the launcher or the server (a crash left it taken)');
 assert.match(cs,/listener == null && now >= listenRetry/,'a taken port is retried, the observer keeps working');
 // Modo ligero: servidor aparte que no ve la gráfica, en un trabajo de Windows con prioridad mínima, tope del procesador y cierre con NEXUS-R.
 assert.match(cs,/private const int LightThreads = 4, LightCpuPercent = 25;/);
 for(const hide of ['CUDA_VISIBLE_DEVICES','HIP_VISIBLE_DEVICES','GGML_VK_VISIBLE_DEVICES'])assert.ok(cs.includes('"'+hide+'"'),'the light server does not see the graphics card: '+hide);
 assert.match(cs,/options\["num_gpu"\] = 0; options\["num_thread"\] = LightThreads;/);
 assert.match(cs,/LimitFlags = 0x2000 \| 0x20;/,'kill on close + forced priority class');assert.match(cs,/PriorityClass = 0x40;/,'idle priority');
 assert.match(cs,/ControlFlags = 0x1 \| 0x4;/,'hard CPU cap');
 assert.match(cs,/lightServer = Process\.Start\(info\);\s*\/\/[^\n]*\n\s*if \(!Native\.AddToJob\(lightJob, lightServer\)\)/,'into the job right after it starts');
 assert.match(cs,/if \(busyNow != Free\) \{ ReadLight\(false\); return; \}/,'the big model never runs while playing');
 assert.match(cs,/if \(busyNow == OnBattery\) \{ aiState = "esperando"; return; \}/,'nothing on battery');
 assert.match(cs,/if \(!forced && Busy\(false\) != Free\) \{ aiState = "esperando"; break; \}/,'mid-batch only a game or the battery stop it: its own model is not "someone else using the graphics card"');
 assert.ok(!/done % 5 == 0 && GpuBusy/.test(cs),'the old check that stopped every 5 captures is gone');
 assert.match(cs,/finally \{ lightReading = false; StopLight\(\); \}/,'the light server never outlives a batch');
 assert.match(cs,/public bool Active = false, [^;]*AllScreens = true, [^;]*AiWhilePlaying = true, AiNow = true;/,'all screens and the AI at once by default (the user asked for both)');
 assert.match(cs,/"\^\[A-Za-z0-9\]\[A-Za-z0-9\._:\/-\]\{0,79\}\\\\z"/,'the model name is checked to the end');
 assert.ok(!/https?:\/\/(?!127\.0\.0\.1)[a-z]/i.test(cs.replace(/\/\/[^\n]*/g,'')),'no address outside this PC');
 const program=readFileSync('programa/NexusR.cs','utf8');
 assert.match(program,/observer = new Observer\(Path\.Combine\(o\.Data, "rutina"\), stateDir, o\.RoutinePort, Log\)/,'its data lives in the program folder, outside OneDrive');
 assert.match(program,/if \(observer != null\) \{ try \{ observer\.Dispose\(\); \} catch \{ \} \}/,'Salir closes it (and removes rutina.json)');
 const installer=readFileSync('scripts/instalar-programa.ps1','utf8');
 assert.match(installer,/'programa\\Observador\.cs'/);assert.match(installer,/'Windows\.Media'/);assert.match(installer,/'\/r:' \+ \$_/);assert.match(installer,/System\.Security\.dll/);
});

rmSync(out,{recursive:true,force:true});
console.log(passed+' routine tests passed.');
