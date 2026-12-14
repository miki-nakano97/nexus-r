// Disciplina: datos de Bunker Diario (lógica pura y marcado). Sin servidor ni búnker real.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const files={bunker:'app/lib/bunker.ts',badges:'app/lib/badges.ts',level:'app/lib/level.ts',missions:'app/lib/missions.ts','discipline-view':'app/discipline.tsx','missions-view':'app/missions.tsx','badges-view':'app/badges.tsx'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:'.sites-runtime/discipline/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/discipline/'+name+'.mjs')).href);
const B=await mod('bunker');
const {badges}=await mod('badges');
const {nexusLevel}=await mod('level');
const {bunkerMissionCard,weeklyMissions}=await mod('missions');
const {default:Discipline,BunkerTeaser,LineChart}=await mod('discipline-view');
const {default:MissionBoard}=await mod('missions-view');
const {BadgeGrid}=await mod('badges-view');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const now=new Date(2026,10,29,12,0); // Sunday 29 Nov 2026
const day=(daysAgo)=>{const d=new Date(now);d.setDate(d.getDate()-daysAgo);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function sample(over={}){
 const dias={};
 for(let i=20;i>=1;i--)dias[day(i)]=i===6?'W':i===9?'S':'C';
 return {app:'BunkerDiario',version:'2.2',generado:day(0)+'T12:00:00',saludo:'Buenos días, Miki',
  hoy:{fecha:day(0),activo:true,estado:'pendiente',hora:'08:00',hechas:2,total:5,tareas:[{nombre:'Hacer la cama',tipo:'foto',hecha:true},{nombre:'Lavarme los dientes',tipo:'simple',hecha:true},{nombre:'Rutina de ejercicio',tipo:'rutina',hecha:false}]},
  racha:7,mejorRacha:12,inicio:day(20),dias,comodines:{porSemana:1,restantes:0},
  ejercicios:[{nombre:'Flexiones',unidad:'reps',enRutina:true,serie:[[day(3),20],[day(2),21],[day(1),23]]},{nombre:'Plancha',unidad:'seg',enRutina:true,serie:[[day(2),60]]},{nombre:'Dominadas',unidad:'reps',enRutina:false,serie:[[day(10),5]]}],
  peso:[{fecha:day(14),kg:80.2,foto:'a.jpg'},{fecha:day(7),kg:79.5,foto:null},{fecha:day(0),kg:78.9,foto:'b.jpg'}],
  medidas:[{nombre:'Cintura',serie:[[day(14),92],[day(0),90.5]]},{nombre:'Pecho',serie:[]}],
  frase:{texto:'El trabajo duro nunca traiciona.',autor:'Genji Kamogawa · Hajime no Ippo'},...over};
}

await test('the Bunker Diario summary is accepted and anything else is rejected',()=>{
 const d=B.parseBunker(sample());
 assert.ok(d);assert.equal(d.racha,7);assert.equal(Object.keys(d.dias).length,20);
 assert.equal(B.parseBunker({...sample(),app:'Otra'}),null);
 assert.equal(B.parseBunker({...sample(),dias:{[day(1)]:'X'}}),null,'unknown day codes are rejected');
 assert.equal(B.parseBunker({...sample(),hoy:{...sample().hoy,estado:'raro'}}),null);
 assert.equal(B.parseBunker('nada'),null);
 assert.ok(B.parseBunker({...sample(),saludo:null}),'saludo is optional');
});
await test('day counts, XP sources and badge values',()=>{
 const d=B.parseBunker(sample());
 assert.deepEqual(B.dayCounts(d),{C:18,W:1,S:1,F:0});
 assert.deepEqual(B.bunkerXp(d),{days:18,weighins:3,sessions:4},'training days count each date once');
 assert.deepEqual(B.bunkerXp(null),{days:0,weighins:0,sessions:0});
 assert.deepEqual(B.bunkerBadgeValues(d),{iron:12,survivor:18,transformation:2});
});
await test('the weekly bunker mission: stable target, only completed days count',()=>{
 const d=B.parseBunker(sample());
 const m=B.bunkerMission(now,d);
 assert.ok([4,5,6].includes(m.target));
 assert.equal(m.key,'2026-11-23');
 assert.equal(m.progress,5,'Mon 23 to Sat 28: six days, one of them a comodín');
 assert.equal(B.bunkerMission(new Date(2026,10,23,9),d).target,m.target,'same target all week');
 const card=bunkerMissionCard(now,d);
 assert.equal(card.kind,'bunker');assert.equal(card.world,'discipline');assert.equal(card.xp,300);
 assert.match(card.title,/^Completa el búnker [456] días$/);
 assert.equal(B.bunkerMissionsCompleted(now,null),0);
 const done=B.bunkerMissionsCompleted(now,d);
 assert.ok(done>=1&&done<=4,'between the first day and today: '+done);
});
await test('badges: Disciplina only appears with Bunker Diario data',()=>{
 const without=badges([],null,null,null,null);
 const withB=badges([],null,null,null,null,B.parseBunker(sample()));
 assert.equal(withB.length,without.length+3);
 assert.ok(!without.some(b=>b.world==='discipline'),'the archive without the bunker keeps its badges');
 const iron=withB.find(b=>b.id==='iron');
 assert.equal(iron.value,12);assert.equal(iron.tierName,'Plata');assert.equal(iron.next,30);
 assert.equal(withB.find(b=>b.id==='survivor').tierName,'Bronce');
 assert.equal(withB.find(b=>b.id==='transformation').tierName,'Bronce');
 const html=renderToStaticMarkup(createElement(BadgeGrid,{list:withB}));
 assert.match(html,/Disciplina de hierro/);assert.match(html,/Superviviente/);
});
await test('level: bunker XP is added on top and nothing changes without it',()=>{
 const d=B.parseBunker(sample());
 const base=nexusLevel([],null,[],0,null);
 const withB=nexusLevel([],null,[],0,null,d);
 assert.equal(withB.xp-base.xp,18*50+3*30+4*15);
 assert.deepEqual(withB.sources.filter(s=>['bunker','weighins','training'].includes(s.id)).map(s=>[s.id,s.count,s.xp]),[['bunker',18,900],['weighins',3,90],['training',4,60]]);
 assert.equal(base.sources.find(s=>s.id==='bunker').xp,0);
});
await test('weekly missions without the bunker stay exactly the same',()=>{
 const src={games:[],anime:null,activity:{games:[],stories:[]},entries:[],writing:[]};
 const a=weeklyMissions(now,src).map(m=>m.kind);
 assert.equal(a.length,3);assert.ok(!a.includes('bunker'));
});
await test('heatmap: 26 weeks of seven days ending this week, future days marked',()=>{
 const d=B.parseBunker(sample());
 const h=B.heatmap(d,now);
 assert.equal(h.length,26);assert.ok(h.every(w=>w.length===7));
 const last=h[25];
 assert.equal(last[0].day,'2026-11-23');assert.equal(last[6].day,'2026-11-29');
 assert.equal(last[6].future,false);assert.equal(last[6].code,null,'today is still open');
 assert.equal(last[0].code,'W');assert.equal(B.heatmap(d,new Date(2026,10,25))[25][6].future,true);
});
await test('helpers: change, days ago, photo URL and cache',()=>{
 assert.equal(B.change([['a',80.2],['b',78.9]]),-1.3);assert.equal(B.change([['a',1]]),null);
 assert.equal(B.daysAgo(day(0),now),'hoy');assert.equal(B.daysAgo(day(1),now),'ayer');assert.equal(B.daysAgo(day(5),now),'hace 5 días');
 assert.equal(B.photoUrl('pesaje ñ 1.jpg'),'/__nexus/bunker/v1/foto/pesaje%20%C3%B1%201.jpg');
 const store={getItem:k=>k===B.BUNKER_CACHE?JSON.stringify(sample()):null};
 assert.equal(B.readCache(store).racha,7);
 assert.equal(B.readCache({getItem:()=>'{roto'}),null);assert.equal(B.readCache(null),null);
});
await test('Disciplina renders today, stats, heatmap, before/after, body and training',()=>{
 const d=B.parseBunker(sample());
 const html=renderToStaticMarkup(createElement(Discipline,{data:d,live:true,reload:()=>{},now}));
 for(const t of ['Disciplina','Búnker a las 08:00','2 de 5 tareas hechas','BUNKER DIARIO CONECTADO','Tus días','Antes y después','Peso','Medidas','Entrenamiento','Flexiones','FUERA DE LA RUTINA','El trabajo duro nunca traiciona.'])assert.ok(html.includes(t),'falta: '+t);
 assert.match(html,/src="\/__nexus\/bunker\/v1\/foto\/a\.jpg"/,'through the NEXUS server, so it also works on the phone');
 assert.match(html,/role="meter"/);
 assert.equal((html.match(/class="c-/g)||[]).length,26*7+5,'one cell per day plus the five legend swatches');
 const off=renderToStaticMarkup(createElement(Discipline,{data:d,live:false,reload:()=>{},now}));
 assert.match(off,/SIN CONEXIÓN · DATOS DE HOY/);assert.match(off,/Reintentar/);
 const none=renderToStaticMarkup(createElement(Discipline,{data:null,live:false,reload:()=>{},now}));
 assert.match(none,/Conecta tu búnker/);assert.match(none,/127\.0\.0\.1:47913/);
});
await test('teaser, mission card and line chart markup',()=>{
 const d=B.parseBunker(sample());
 assert.match(renderToStaticMarkup(createElement(BunkerTeaser,{data:d,open:()=>{}})),/2 de 5 tareas · búnker a las 08:00/);
 assert.equal(renderToStaticMarkup(createElement(BunkerTeaser,{data:null,open:()=>{}})),'');
 const done=B.parseBunker(sample({hoy:{...sample().hoy,estado:'completado',hechas:5}}));
 assert.match(renderToStaticMarkup(createElement(BunkerTeaser,{data:done,open:()=>{}})),/Completado/);
 const board=renderToStaticMarkup(createElement(MissionBoard,{missions:[bunkerMissionCard(now,d)],now}));
 assert.match(board,/mission-discipline/);assert.match(board,/Completa el búnker/);
 const chart=renderToStaticMarkup(createElement(LineChart,{points:[[day(2),1],[day(1),2]],unit:'kg',label:'Peso'}));
 assert.match(chart,/vector-effect="non-scaling-stroke"/);assert.match(chart,/Ver tabla/);
 assert.match(renderToStaticMarkup(createElement(LineChart,{points:[],unit:'kg',label:'Peso'})),/Sin registros/);
});

console.log(passed+' discipline tests passed.');
