// Nexus-R, el bot de Discord, dentro de NEXUS: enlace de invitación, lectura del resumen del bot,
// pantalla con y sin bot, y el proxy de solo lectura del portero. Sin servidor de NEXUS ni bot
// real (el bot es un servidor falso).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync,rmSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const out='.sites-runtime/bot-test/';
for(const [n,f] of [['lib','app/lib/discord-bot.ts'],['view','app/lol-bot.tsx'],['access','build/mobile-access.ts']])
 await build({entryPoints:[f],outfile:out+n+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=n=>import(pathToFileURL(resolve(out+n+'.mjs')).href);
const L=await mod('lib'),V=await mod('view'),A=await mod('access');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const NOW=new Date('2026-12-14T12:00:00Z');
const summary=()=>({
 version:1,generado:'2026-12-14T11:59:30.000Z',
 bot:{nombre:'Nexus-R',usuario:'Nexus-R#2479',avatar:'https://cdn.discordapp.com/avatars/1/a.webp?size=256',clientId:L.BOT_CLIENT_ID,invitacion:L.inviteUrl(),conectado:true,encendidoDesde:'2026-12-14T09:00:00.000Z',riot:true},
 totales:{servidores:2,jugadores:14,cuentasVinculadas:9,partidas:7,terminadas:4,enMarcha:2,canceladas:1},
 servidores:[
  {id:'111111111111111111',nombre:'Los de siempre',icono:'https://cdn.discordapp.com/icons/1/b.webp?size=64',miembros:15,presente:true,partidas:6,terminadas:4,enMarcha:1,ultima:'2026-12-14T11:00:00.000Z'},
  {id:'222222222222222222',nombre:'Otro <servidor>',icono:null,miembros:1,presente:true,partidas:1,terminadas:0,enMarcha:1,ultima:null},
 ],
 recientes:[
  {servidor:'Los de siempre',numero:6,formato:5,estado:'in_progress',ganador:null,fecha:'2026-12-14T11:40:00.000Z'},
  {servidor:'Los de siempre',numero:5,formato:4,estado:'finished',ganador:'red',fecha:'2026-12-13T22:00:00.000Z'},
 ],
 comandos:[{nombre:'partida crear',descripcion:'Crea una partida y abre las inscripciones'},{nombre:'invitar',descripcion:'Enlace para añadir el bot a otro servidor'}],
});

await test('invite link: this bot, guild install, only the three harmless permissions',()=>{
 const u=new URL(L.inviteUrl());
 assert.equal(u.origin+u.pathname,'https://discord.com/oauth2/authorize');
 assert.match(u.searchParams.get('client_id'),/^\d{17,20}$/);assert.equal(u.searchParams.get('client_id'),L.BOT_CLIENT_ID);
 assert.deepEqual(u.searchParams.get('scope').split(' ').sort(),['applications.commands','bot']);
 assert.equal(u.searchParams.get('integration_type'),'0');
 // 1024 ver canales + 2048 enviar mensajes + 16384 insertar enlaces. Nada de administrar ni de leer el historial.
 assert.equal(BigInt(u.searchParams.get('permissions')),1024n+2048n+16384n);
 assert.equal(new URL(L.inviteUrl('123456789012345678')).searchParams.get('client_id'),'123456789012345678');
});

await test('summary: a valid one passes; anything else is refused; links and images never taken on trust',()=>{
 const ok=L.parseBot(summary());
 assert.equal(ok.bot.nombre,'Nexus-R');assert.equal(ok.totales.partidas,7);assert.equal(ok.servidores.length,2);
 assert.equal(ok.bot.invitacion,L.inviteUrl());
 for(const bad of [null,undefined,'x',{}, {...summary(),version:2}, {...summary(),totales:{...summary().totales,partidas:-1}}, {...summary(),bot:{...summary().bot,clientId:'abc'}}, {...summary(),servidores:'muchos'}])
  assert.equal(L.parseBot(bad),null);
 // Un enlace de invitación que no es el de Discord se sustituye por el bueno; las imágenes de fuera se quitan.
 for(const evil of ['https://evil.example/oauth2/authorize?client_id='+L.BOT_CLIENT_ID,'javascript:alert(1)','https://discord.com/oauth2/authorize?client_id=999999999999999999','https://discord.com.evil.example/oauth2/authorize'])
  assert.equal(L.parseBot({...summary(),bot:{...summary().bot,invitacion:evil}}).bot.invitacion,L.inviteUrl(),evil);
 const dirty=summary();dirty.bot.avatar='https://evil.example/a.png';dirty.servidores[0].icono='http://cdn.discordapp.com/icons/1/b.webp';
 const clean=L.parseBot(dirty);assert.equal(clean.bot.avatar,null);assert.equal(clean.servidores[0].icono,null);
 assert.equal(L.discordImage('https://cdn.discordapp.com/avatars/1/a.webp'),'https://cdn.discordapp.com/avatars/1/a.webp');
 for(const no of [null,'','nada','data:image/png;base64,AAAA','https://cdn.discordapp.com.evil.example/a.png'])assert.equal(L.discordImage(no),null);
});

await test('labels: match states, time ago, plurals and what to say about the bot',()=>{
 assert.equal(L.matchLabel('finished','blue'),'Ganó el Azul');assert.equal(L.matchLabel('finished','red'),'Ganó el Rojo');assert.equal(L.matchLabel('finished',null),'Terminada');
 assert.equal(L.matchLabel('open',null),'Inscripciones abiertas');assert.equal(L.matchLabel('awaiting_result',null),'Esperando confirmación');assert.equal(L.matchLabel('algo-nuevo',null),'En marcha');
 assert.equal(L.formatLabel(5),'5 vs 5');assert.equal(L.matchNumber(7),'#007');assert.equal(L.matchNumber(1234),'#1234');
 assert.equal(L.plural(1,'servidor','servidores'),'1 servidor');assert.equal(L.plural(2,'servidor','servidores'),'2 servidores');assert.equal(L.plural(0,'servidor','servidores'),'0 servidores');
 const at=min=>new Date(NOW.getTime()-min*60_000).toISOString();
 assert.equal(L.ago(at(0),NOW),'ahora mismo');assert.equal(L.ago(at(5),NOW),'hace 5 min');assert.equal(L.ago(at(120),NOW),'hace 2 h');assert.equal(L.ago(at(60*24),NOW),'hace 1 día');assert.equal(L.ago(at(60*24*3),NOW),'hace 3 días');
 assert.equal(L.ago(at(-10),NOW),'ahora mismo','a clock slightly ahead never gives negative time');
 assert.equal(L.ago('no es una fecha',NOW),'');assert.equal(L.ago(null,NOW),'');
 const data=L.parseBot(summary());
 assert.equal(L.botState(data,true),'online');assert.equal(L.botState({...data,bot:{...data.bot,conectado:false}},true),'connecting');
 assert.equal(L.botState(data,false),'silent');assert.equal(L.botState(null,false),'unknown');assert.equal(L.botState(null,true),'unknown');
 assert.ok(L.BOT_COMMANDS.some(c=>c.nombre==='partida crear')&&L.BOT_COMMANDS.some(c=>c.nombre==='invitar'));
 assert.equal(new Set(L.BOT_COMMANDS.map(c=>c.nombre)).size,L.BOT_COMMANDS.length);
});

const render=props=>renderToStaticMarkup(createElement(V.BotView,{now:NOW,...props}));
const invite=L.inviteUrl().replaceAll('&','&amp;');

await test('view without the bot (another PC, NEXUS online): invite, steps and commands, and no claim about its state',()=>{
 const html=render({data:null,live:false});
 assert.ok(html.includes('href="'+invite+'"'),'invite link');
 assert.match(html,/target="_blank" rel="noopener noreferrer"/);
 assert.match(html,/AÑADIR A UN SERVIDOR/);assert.match(html,/COPIAR ENLACE/);
 assert.match(html,/El estado en directo solo se ve en el PC donde vive el bot/);
 assert.doesNotMatch(html,/EN LÍNEA|SIN RESPUESTA|apagado/i,'it does not say on or off when it cannot know');
 assert.doesNotMatch(html,/nxbot-stats|nxbot-servers|nxbot-matches/);
 for(const c of L.BOT_COMMANDS)assert.ok(html.includes('/'+c.nombre+'</code>'),c.nombre);
 assert.match(html,/Gestionar servidor/);assert.match(html,/no lee los mensajes/);
});

await test('view with the bot running: state, figures, servers and last matches; nothing unescaped',()=>{
 const html=render({data:L.parseBot(summary()),live:true,reload(){}});
 assert.match(html,/nxbot-pill online/);assert.match(html,/EN LÍNEA/);
 assert.match(html,/En línea como <b>Nexus-R#2479<\/b> · encendido hace 3 h · 2 servidores\./);
 for(const [n,label] of [[2,'Servidores'],[14,'Jugadores'],[9,'Cuentas vinculadas'],[7,'Partidas'],[4,'Terminadas'],[2,'En marcha']])assert.ok(html.includes('<b>'+n+'</b><small>'+label+'</small>'),label);
 assert.match(html,/Los de siempre/);assert.match(html,/15 miembros/);assert.match(html,/1 miembro</);
 assert.ok(html.includes('Otro &lt;servidor&gt;'),'server names are escaped');assert.ok(!html.includes('<servidor>'));
 assert.match(html,/#006<\/td><td>Los de siempre<\/td><td>5 vs 5<\/td><td class="nxbot-match in_progress">En juego<\/td><td>hace 20 min/);
 assert.match(html,/#005.*4 vs 4.*class="nxbot-match red">Ganó el Rojo/);
 assert.ok(html.includes('src="https://cdn.discordapp.com/avatars/1/a.webp?size=256"'));assert.match(html,/referrerPolicy="no-referrer"|referrerpolicy="no-referrer"/);
 assert.match(html,/Actualizar/);
 assert.doesNotMatch(html,/Sin clave de Riot/);
 const noRiot=summary();noRiot.bot.riot=false;
 assert.match(render({data:L.parseBot(noRiot),live:true}),/Sin clave de Riot/);
 // Los comandos que enseña son los que dice el bot, no la lista fija.
 assert.ok(html.includes('/partida crear</code>')&&!html.includes('/admin anular</code>'));
});

await test('view with the bot stopped on its own PC: last reading, greyed figures and how to start it',()=>{
 const html=render({data:L.parseBot(summary()),live:false});
 assert.match(html,/nxbot-pill silent/);assert.match(html,/SIN RESPUESTA/);
 assert.match(html,/está apagado\. Última lectura ahora mismo/);assert.match(html,/mantener-encendido\.ps1/);
 assert.match(html,/nxbot-stats stale/);
 assert.ok(html.includes('href="'+invite+'"'),'the invite still works: it does not depend on the bot being on');
 const connecting=summary();connecting.bot.conectado=false;
 assert.match(render({data:L.parseBot(connecting),live:true}),/CONECTANDO/);
});

// ── El detalle que el bot añadió el 14/12/2026: actividad, lados, duración ──
const detailed=()=>{
 const s=summary();
 s.detalle={victoriasAzul:3,victoriasRojo:1,formatos:[{formato:5,partidas:3},{formato:4,partidas:1}],duracionMedia:95,jugadoresActivos:12,
  actividad:Array.from({length:14},(_,i)=>({dia:new Date(Date.UTC(2026,11,1+i)).toISOString().slice(0,10),partidas:i===13?2:i===9?1:0}))};
 Object.assign(s.servidores[0],{canceladas:1,jugadores:11,victoriasAzul:3,victoriasRojo:1});
 Object.assign(s.servidores[1],{canceladas:0,jugadores:1,victoriasAzul:0,victoriasRojo:0});
 Object.assign(s.recientes[0],{jugadores:10,minutos:null});Object.assign(s.recientes[1],{jugadores:8,minutos:42});
 return s;
};

await test('detail: optional for an older bot, validated when present, and only counts',()=>{
 assert.equal(L.parseBot(summary()).detalle,undefined,'an older bot without the detail still reads');
 const ok=L.parseBot(detailed());
 assert.equal(ok.detalle.actividad.length,14);assert.equal(ok.servidores[0].jugadores,11);assert.equal(ok.recientes[1].minutos,42);
 const broken=(change)=>{const s=detailed();change(s);return L.parseBot(s);};
 assert.equal(broken(s=>{s.detalle.victoriasAzul=-1;}),null);
 assert.equal(broken(s=>{s.detalle.actividad[0].dia='ayer';}),null);
 assert.equal(broken(s=>{s.detalle.duracionMedia=99999;}),null);
 assert.equal(broken(s=>{s.recientes[0].jugadores='muchos';}),null);
 assert.equal(L.minutesLabel(42),'42 min');assert.equal(L.minutesLabel(60),'1 h');assert.equal(L.minutesLabel(95),'1 h 35 min');
 assert.equal(L.dayLabel('2026-12-09'),'9 dic');assert.equal(L.dayLabel('2026-01-31'),'31 ene');assert.equal(L.dayLabel('pronto'),'pronto');
 assert.deepEqual(L.sideShare(3,1),{azul:75,rojo:25});assert.deepEqual(L.sideShare(1,2),{azul:33,rojo:67});assert.equal(L.sideShare(0,0),null);
 assert.ok(L.BOT_COMMANDS.some(c=>c.nombre==='versus')&&L.BOT_COMMANDS.some(c=>c.nombre==='estadisticas'));
});

await test('view with the detail: activity chart, sides with names and numbers, facts and the extra columns',()=>{
 const html=render({data:L.parseBot(detailed()),live:true});
 assert.match(html,/<h3>Actividad<\/h3>/);
 assert.match(html,/Partidas por día/);assert.match(html,/Terminadas · 14 días/);
 assert.ok(html.includes('aria-label="14 dic: 2 partidas"'),'every column says its day and its value');assert.ok(html.includes('aria-label="10 dic: 1 partida"'));
 assert.match(html,/<summary>Ver tabla<\/summary>/,'the chart has its table');
 assert.ok(html.includes('aria-label="Azul 3 (75 %), Rojo 1 (25 %)"'));
 assert.match(html,/<b>3<\/b> Azul · 75 %/);assert.match(html,/Rojo · 25 % <b>1<\/b>/);assert.match(html,/style="width:75%"/);
 for(const [label,value] of [['Duración media','1 h 35 min'],['Jugadores activos · 30 días','12'],['Canceladas','1'],['Formatos','5 vs 5 · 3, 4 vs 4 · 1']])assert.ok(html.includes('<dt>'+label+'</dt><dd>'+value+'</dd>'),label);
 assert.match(html,/15 miembros · 11 jugadores/);assert.match(html,/<small>Azul 3 – 1 Rojo<\/small>/);
 assert.equal((html.match(/Azul \d+ – \d+ Rojo/g)||[]).length,1,'a server without finished matches shows no score');
 assert.match(html,/<th scope="col" class="nxbot-extra">Jugadores<\/th>/);assert.match(html,/<th scope="col" class="nxbot-extra">Duración<\/th>/);
 assert.match(html,/#006<\/td><td>Los de siempre<\/td><td>5 vs 5<\/td><td class="nxbot-extra">10 de 10<\/td><td class="nxbot-match in_progress">En juego<\/td><td class="nxbot-extra"><\/td>/);
 assert.match(html,/#005.*<td class="nxbot-extra">8 de 8<\/td>.*Ganó el Rojo<\/td><td class="nxbot-extra">42 min<\/td>/);
 // Con el bot apagado, el detalle también sale apagado.
 assert.match(render({data:L.parseBot(detailed()),live:false}),/nxbot-detail stale/);
 // Sin partidas terminadas no hay gráfico vacío: se explica qué saldrá.
 const none=detailed();none.totales.terminadas=0;none.detalle.victoriasAzul=0;none.detalle.victoriasRojo=0;
 const empty=render({data:L.parseBot(none),live:true});
 assert.match(empty,/Todavía no hay ninguna partida terminada/);assert.doesNotMatch(empty,/Partidas por día|Victorias por lado/);
 // Un bot anterior, sin detalle: ni bloque de actividad ni columnas nuevas.
 const old=render({data:L.parseBot(summary()),live:true});
 assert.doesNotMatch(old,/<h3>Actividad<\/h3>|nxbot-extra|nxbot-detail/);
});

// ── El portero: /__nexus/bot/v1/resumen ──
const TS='100.101.102.103',PC='127.0.0.1';
function req({remote=TS,url='/',method='GET',host=TS+':5173',headers={}}={}){
 const h={host,...headers};const raw=[];for(const [k,v] of Object.entries(h))raw.push(k,v);
 return {url,method,headers:h,rawHeaders:raw,socket:{remoteAddress:remote}};
}
function res(){
 return {statusCode:200,headers:{},body:'',ended:false,headersSent:false,
  setHeader(k,v){this.headers[k.toLowerCase()]=v;},getHeader(k){return this.headers[k.toLowerCase()];},
  end(b=''){this.body+=b;this.ended=true;this.headersSent=true;},destroy(){this.ended=true;}};
}
function run(gate,request){const response=res();let passedOn=false;gate(request,response,()=>{passedOn=true;});return {response,next:passedOn};}

await test('gate: the bot summary is read-only, only for this PC and paired phones, and only that one path',()=>{
 rmSync(out+'movil.json',{force:true});mkdirSync(out,{recursive:true});
 const store=new A.DeviceStore(resolve(out+'movil.json'));
 const calls=[];
 const gate=A.createGate({store,address:()=>({host:'0.0.0.0',port:5173}),tailscale:()=>TS,bunker:(p,r)=>{r.end('bunker '+p);},bot:(p,r)=>{calls.push(p);r.statusCode=200;r.end('bot '+p);}});
 assert.equal(A.botTarget('/__nexus/bot/v1/resumen'),'/v1/resumen');
 for(const bad of ['/__nexus/bot/v1/resumen/','/__nexus/bot/v1/otra','/__nexus/bot/','/__nexus/bot/v1/../v1/resumen','/__nexus/bot/v2/resumen','/__nexus/bot/v1/resumen%2F..'])assert.equal(A.botTarget(bad),null,bad);

 assert.equal(run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/__nexus/bot/v1/resumen'})).response.body,'bot /v1/resumen');
 assert.equal(run(gate,req({remote:PC,host:'localhost:5173',url:'/__nexus/bot/v1/resumen?x=1'})).response.body,'bot /v1/resumen');
 assert.equal(run(gate,req({remote:PC,host:'evil.example',url:'/__nexus/bot/v1/resumen'})).response.statusCode,404,'DNS rebinding');
 for(const method of ['POST','PUT','DELETE'])assert.equal(run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/__nexus/bot/v1/resumen',method})).response.statusCode,404,method);
 const other=run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/__nexus/bot/v1/otra'}));
 assert.equal(other.response.statusCode,404);assert.equal(other.next,false,'never reaches the app');

 assert.equal(run(gate,req({remote:'192.168.1.20',host:'192.168.1.5:5173',url:'/__nexus/bot/v1/resumen'})).response.statusCode,403,'LAN');
 assert.equal(run(gate,req({url:'/__nexus/bot/v1/resumen'})).response.statusCode,401,'unpaired phone');
 const {code}=store.newCode();
 const paired=run(gate,req({url:'/__nexus/movil/emparejar?c='+code,headers:{'user-agent':'Android'}})).response;
 const cookie=String(paired.headers['set-cookie']).split(';')[0];
 assert.equal(run(gate,req({url:'/__nexus/bot/v1/resumen',headers:{cookie}})).response.body,'bot /v1/resumen');
 assert.equal(run(gate,req({url:'/__nexus/bot/v1/resumen',method:'POST',headers:{cookie}})).response.statusCode,404,'read only');
 assert.equal(calls.length,3);
 // El búnker sigue yendo a su sitio.
 assert.equal(run(gate,req({remote:PC,host:'127.0.0.1:5173',url:'/__nexus/bunker/v1/resumen'})).response.body,'bunker /v1/resumen');
});

function httpRes(){
 let done;const finished=new Promise(r=>{done=r;});
 const chunks=[];
 const r={statusCode:200,headers:{},headersSent:false,
  setHeader(k,v){this.headers[k.toLowerCase()]=v;},
  write(c){chunks.push(Buffer.from(c));this.headersSent=true;return true;},
  end(c){if(c)chunks.push(Buffer.from(c));this.headersSent=true;done();},
  destroy(){done();},on(){return this;},once(){return this;},emit(){return true;}};
 return {r,finished,body:()=>Buffer.concat(chunks).toString('utf8')};
}

await test('proxy: forwards the summary with a local Host and no cookies; 503 when the bot is off',async()=>{
 const seen=[];
 const fake=createServer((q,s)=>{seen.push({url:q.url,host:q.headers.host,cookie:q.headers.cookie,origin:q.headers.origin});s.setHeader('content-type','application/json; charset=utf-8');s.end(JSON.stringify(summary()));});
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));
 const port=fake.address().port;
 const a=httpRes();A.proxyBot('/v1/resumen',a.r,port);await a.finished;
 assert.equal(a.r.statusCode,200);assert.match(a.r.headers['content-type'],/json/);assert.equal(a.r.headers['cache-control'],'private, no-store');
 assert.equal(L.parseBot(JSON.parse(a.body())).bot.nombre,'Nexus-R');
 assert.deepEqual(seen,[{url:'/v1/resumen',host:'127.0.0.1:'+port,cookie:undefined,origin:undefined}]);
 await new Promise(r=>fake.close(r));
 const b=httpRes();A.proxyBot('/v1/resumen',b.r,port);await b.finished;
 assert.equal(b.r.statusCode,503);assert.match(b.body(),/Nexus-R \(el bot de Discord\) no responde/);
 // El del búnker conserva su mensaje.
 const c=httpRes();A.proxyBunker('/v1/resumen',c.r,port);await c.finished;
 assert.match(c.body(),/Bunker Diario no responde/);
});

await test('wiring: fourth tab of Ruleta LoL, deep link, palette, Connections and no player data anywhere',()=>{
 const lol=readFileSync('app/lol.tsx','utf8'),nx=readFileSync('app/nexus.tsx','utf8'),view=readFileSync('app/lol-bot.tsx','utf8'),lib=readFileSync('app/lib/discord-bot.ts','utf8');
 for(const t of ["['bot','Nexus-R',Bot]","if(tab==='bot')return","'/?s=lol&t=bot'","start==='bot'"])assert.ok(lol.includes(t),t);
 assert.ok(lol.indexOf("if(tab==='bot')return")<lol.indexOf('if(!signedIn)return'),'the bot tab works without session and without the LoL catalog');
 for(const t of ["p.get('t')==='bot'","{id:'bot',label:'Nexus-R en Discord'","{id:'bot-invite'","start={lolTab}","Discord / {BOT_NAME}","botInviteUrl()"])assert.ok(nx.includes(t),t);
 assert.ok(view.includes("BOT_PROXY+'/v1/resumen'"));assert.doesNotMatch(view+lib,/127\.0\.0\.1:47914\/|fetch\('http/,'the browser never calls the bot directly');
 assert.doesNotMatch(view+lib,/method:\s*'(POST|PUT|DELETE)'/,'NEXUS never writes to the bot');
 assert.doesNotMatch(lib,/discord_id|puuid|displayName|jugadorId/,'no player data in the contract');
 assert.match(readFileSync('app/lol.css','utf8'),/\.nxbot-hero\{/);
 assert.match(readFileSync('package.json','utf8'),/"test:bot": "node tests\/bot\.mjs"/);
});

console.log(passed+' bot tests passed.');
