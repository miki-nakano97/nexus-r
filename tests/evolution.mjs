// Gaming history, unified feed, global search and the yearly report (pure logic and markup).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const files={activity:'app/lib/activity.ts',feed:'app/lib/feed.ts',report:'app/lib/report.ts',chart:'app/column-chart.tsx','gaming-activity':'app/gaming-activity.tsx','year-report':'app/year-report.tsx','archive-feed':'app/archive-feed.tsx',spotlight:'app/lib/spotlight.ts',artwork:'app/lib/artwork.ts',palette:'app/global-search.tsx',showcase:'app/home-showcase.tsx','game-detail':'app/game-detail.tsx'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:'.sites-runtime/evolution/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/evolution/'+name+'.mjs')).href);
const {playtimeSummary,localDay,startOfWeek,formatDuration,relativeDay,describeEvent,gameHistory}=await mod('activity');
const {buildFeed,searchAll}=await mod('feed');
const {yearReport,reportYears}=await mod('report');
const {niceCeil}=await mod('chart');
const {default:GamingActivity}=await mod('gaming-activity');
const {default:YearReport}=await mod('year-report');
const {default:ArchiveFeed}=await mod('archive-feed');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const now=new Date(2026,10,26,20,0); // Thursday 26 Nov 2026, 20:00 local
const at=(daysAgo,hour=18)=>{const d=new Date(now);d.setDate(d.getDate()-daysAgo);d.setHours(hour,0,0,0);return d.toISOString();};
let n=0;const ev=(game,daysAgo,delta,kind='playtime',extra={})=>({id:'e'+(n++),game,title:game.toUpperCase(),kind,at:at(daysAgo),since:null,delta,total:10,source:'steam',...extra});

await test('local days and Monday week starts',()=>{
 assert.equal(localDay(new Date(2026,0,5,23,59)),'2026-01-05');
 assert.equal(localDay(startOfWeek(now)),'2026-11-23');
 assert.equal(localDay(startOfWeek(new Date(2026,10,23,0,1))),'2026-11-23');
 assert.equal(localDay(startOfWeek(new Date(2026,10,22,12))),'2026-11-16','Sunday belongs to the previous week');
});
await test('playtime summary: week, month, recent games, weekly buckets and achievements',()=>{
 const events=[ev('hades',0,1.5),ev('hades',1,0.5),ev('celeste',3,2),ev('celeste',20,4),ev('old',100,9),ev('hades',2,3,'achievements'),ev('hades',2,10,'perfect')];
 const s=playtimeSummary(events,now);
 assert.equal(s.weekHours,4);assert.equal(s.weekGames,2);assert.equal(s.monthHours,8);
 assert.deepEqual(s.recent.map(r=>[r.game,r.hours]),[['hades',2],['celeste',2]]);
 assert.equal(s.weeks.length,12);assert.equal(s.weeks.at(-1).start,'2026-11-23');
 assert.equal(s.weeks.at(-1).hours,4,'this week: Mon 23 onwards');assert.equal(s.weeks.at(-4).start,'2026-11-02');assert.equal(s.weeks.at(-4).hours,4,'the 20-days-ago session (Fri 6 Nov) is in the week of Mon 2 Nov');
 assert.equal(s.weeks.reduce((a,w)=>a+w.hours,0),8,'the 100-days-ago session is outside the 12 weeks');
 assert.equal(s.newAchievements,3);assert.equal(s.achievements.length,2);
 assert.equal(s.first,at(100));
});
await test('streak counts back from today, or from yesterday when today is still empty',()=>{
 assert.equal(playtimeSummary([ev('a',0,1),ev('a',1,1),ev('a',2,1),ev('a',4,1)],now).streak,3);
 assert.equal(playtimeSummary([ev('a',1,1),ev('a',2,1)],now).streak,2);
 assert.equal(playtimeSummary([ev('a',3,1)],now).streak,0);
 assert.equal(playtimeSummary([ev('a',0,2,'achievements')],now).streak,0,'achievements alone are not play days');
});
await test('durations, relative days and event descriptions read naturally',()=>{
 assert.equal(formatDuration(0.25),'15 min');assert.equal(formatDuration(1.5),'1 h 30 min');assert.equal(formatDuration(2),'2 h');assert.equal(formatDuration(1/60),'1 min');
 assert.equal(relativeDay(at(0),now),'hoy');assert.equal(relativeDay(at(1),now),'ayer');assert.equal(relativeDay(at(3),now),'hace 3 días');
 assert.equal(describeEvent(ev('a',0,1,'achievements',{total:5})),'+1 logro · 5 en total');
 assert.equal(describeEvent(ev('a',0,12,'perfect')),'100 % conseguido · 12 logros');
 assert.equal(describeEvent(ev('a',0,0.5,'playtime',{source:'manual'})),'+30 min (registro manual)');
 assert.deepEqual(gameHistory([ev('x',3,1),ev('y',0,1),ev('x',0,1)],'x').map(e=>e.at),[at(0),at(3)]);
});
await test('axis tops are clean numbers',()=>{
 assert.deepEqual([0,0.3,1,1.2,3,7,11,48,120].map(niceCeil),[1,0.5,1,2,5,10,20,50,200]);
});

const anime={library:[
 {media:{id:'kitsu-1',title:'Shingeki no Kyojin',original:'進撃の巨人',english:'Attack on Titan',genres:['Action','Drama'],episodes:25},personal:{status:'Completado',watched:25,rating:9,finished:'2026-03-10',group:'',seriesId:'kitsu-1',tags:[]},revision:1,added:'',updated:''},
 {media:{id:'kitsu-2',title:'Shingeki no Kyojin Season 2',original:'',english:'Attack on Titan Season 2',genres:['Action'],episodes:12},personal:{status:'Completado',watched:12,rating:8.5,finished:'',group:'',seriesId:'kitsu-1',tags:[]},revision:1,added:'',updated:''},
 {media:{id:'kitsu-3',title:'Pokémon',original:'',english:'Pokemon',genres:['Adventure'],episodes:null},personal:{status:'Viendo',watched:40,rating:null,finished:'',group:'',seriesId:'kitsu-3',tags:['infancia']},revision:1,added:'',updated:''},
],series:[{id:'kitsu-1',title:'Attack on Titan',poster:'',synopsis:'',revision:1},{id:'kitsu-3',title:'Pokémon',poster:'',synopsis:'',revision:1}],
activity:[
 {id:'a1',title:'Shingeki no Kyojin Season 2',date:at(0,10),delta:3,status:'Viendo'},
 {id:'a2',title:'Shingeki no Kyojin Season 2',date:at(0,11),delta:9,status:'Completado'},
 {id:'a3',title:'Pokémon',date:at(5),delta:2,status:'Viendo'},
 {id:'a4',title:'Desconocido',date:at(6),delta:0,status:'En pausa'},
 {id:'a5',title:'Pokémon',date:at(5,20),delta:-1,status:'Viendo'},
],shelves:[],characters:[],prefs:{}};
const entries=[
 {id:'steam-1',kind:'game',title:'Hades',platform:'Steam',hours:50,status:'Pendiente',characters:[],achievements:{state:'verified',unlocked:10,total:10}},
 {id:'ps-1',kind:'game',title:'Horizon',platform:'PlayStation',hours:20,status:'En curso',characters:[]},
 {id:'story-1',kind:'story',title:'Cuando el cielo olvidó',genre:'Fantasía',characters:[{name:'Élan',role:'character',transformations:[{name:'Forma astral'}]},{name:'Noct',role:'antagonist'}]},
];

await test('unified feed merges per game and day, per anime and day, and adds story edits',()=>{
 const activity={games:[ev('steam-1',0,0.5),ev('steam-1',0,1),ev('steam-1',0,2,'achievements'),ev('steam-1',1,1)],stories:[{id:'story-1',title:'Cuando el cielo olvidó',updated:at(2)}]};
 const feed=buildFeed(activity,anime,20);
 const today=feed.filter(i=>i.world==='game'&&localDay(i.at)===localDay(at(0)));
 assert.equal(today.length,1);assert.equal(today[0].detail,'Jugado 1 h 30 min · +2 logros');assert.deepEqual(today[0].target,{kind:'game',id:'steam-1'});
 const titan=feed.find(i=>i.world==='anime'&&i.title==='Shingeki no Kyojin Season 2');
 assert.equal(titan.detail,'+12 episodios · Completado');assert.deepEqual(titan.target,{kind:'anime',id:'kitsu-2'});
 assert.equal(feed.find(i=>i.title==='Desconocido').target,null,'an anime no longer in the library has no link');
 assert.ok(feed.some(i=>i.world==='story'&&i.detail==='Historia actualizada'));
 assert.ok(feed.every((i,k)=>k===0||feed[k-1].at>=i.at),'newest first');
 assert.equal(buildFeed(activity,anime,3).length,3);
 assert.deepEqual(buildFeed(null,null),[]);
});
await test('global search folds accents, ranks prefixes first, groups anime by series and finds characters',()=>{
 assert.deepEqual(searchAll('h',entries,anime),[],'needs two characters');
 assert.deepEqual(searchAll('pokemon',entries,anime).map(h=>h.title),['Pokémon']);
 const titan=searchAll('attack',entries,anime);assert.equal(titan.length,1);assert.equal(titan[0].title,'Attack on Titan');assert.equal(titan[0].subtitle,'2 temporadas y obras');
 assert.deepEqual(searchAll('elan',entries,anime).map(h=>[h.title,h.subtitle]),[['Élan','Personaje en Cuando el cielo olvidó']]);
 assert.deepEqual(searchAll('astral',entries,anime).map(h=>h.title),['Élan'],'transformation names find their character');
 assert.equal(searchAll('infancia',entries,anime)[0].title,'Pokémon','tags are searchable');
 const ho=searchAll('ho',entries,anime).filter(h=>h.world==='game').map(h=>h.title);assert.deepEqual(ho,['Horizon']);
 assert.equal(searchAll('ad',entries,anime).filter(h=>h.world==='game')[0].title,'Hades','substring matches still count');
});
await test('yearly report: hours by month, top games, 100 %, anime completions, busiest month and totals',()=>{
 const activity={games:[ev('steam-1',0,2),ev('steam-1',30,1),ev('ps-1',0,4,'playtime',{source:'manual'}),ev('steam-1',1,10,'perfect'),ev('steam-1',1,3,'achievements'),{...ev('steam-1',0,5),at:'2025-06-01T10:00:00.000Z'}],stories:[{id:'story-1',title:'Cuando el cielo olvidó',updated:at(2)}]};
 const r=yearReport(2026,entries,activity,anime);
 assert.equal(r.gaming.hours,7);assert.equal(r.gaming.games,2);
 assert.deepEqual(r.gaming.top.map(g=>[g.game,g.hours]),[['ps-1',4],['steam-1',3]]);
 assert.equal(r.gaming.months[10],6);assert.equal(r.gaming.months[9],1);
 assert.equal(r.gaming.achievements,3);assert.equal(r.gaming.perfect.length,1);
 assert.equal(r.anime.completed,2,'one by finish date, one by a Completado event');assert.equal(r.anime.episodes,13,'+3 +9 +2 and a -1 correction');
 assert.deepEqual(r.anime.topRated.map(x=>x.media.id),['kitsu-1','kitsu-2']);assert.deepEqual(r.anime.genres[0],['Action',2]);
 assert.equal(r.busiest,10);assert.equal(r.stories.edited,1);assert.equal(r.stories.characters,2);assert.equal(r.stories.transformations,1);
 assert.deepEqual(r.totals,{games:2,hours:70,perfect:1,anime:2,episodes:77,stories:1});
 assert.equal(yearReport(2025,entries,activity,anime).gaming.hours,5);
 const inflated={...anime,activity:[...anime.activity,{id:'a9',title:'Pokémon',date:at(1),delta:500,status:'Viendo'}]};
 assert.equal(yearReport(2026,entries,activity,inflated).anime.episodes,77,'the year never exceeds the episodes watched today');
 assert.deepEqual(reportYears(activity,anime,now),[2026,2025]);
});
await test('views render real numbers, honest empty states and escape titles',()=>{
 const html=renderToStaticMarkup(createElement(GamingActivity,{events:[ev('steam-1',0,1.5),{...ev('steam-1',0,2,'achievements'),title:'<script>'}],entries,onOpen(){}}));
 assert.ok(html.includes('Tu actividad'));assert.ok(html.includes('1 h 30 min'));assert.ok(html.includes('Ver tabla'));assert.ok(!html.includes('<script>'));
 assert.ok(renderToStaticMarkup(createElement(GamingActivity,{events:[],entries,onOpen(){}})).includes('Tu historial empieza ahora'));
 assert.ok(renderToStaticMarkup(createElement(GamingActivity,{events:null,entries,onOpen(){}})).includes('Cargando tu historial'));
 const report=renderToStaticMarkup(createElement(YearReport,{entries,activity:{games:[],stories:[]},anime,loading:false,open(){}}));
 assert.ok(report.includes('Informe '+new Date().getFullYear()));assert.ok(report.includes('Desde siempre'));
 const feed=renderToStaticMarkup(createElement(ArchiveFeed,{items:[],loading:false,open(){}}));assert.ok(feed.includes('Todavía no hay movimientos'));
});
// ---- Showcase: home spotlight, pulse, 100 % shelf, hero art, palette and the cinematic game page ----
const {spotlight,perfectShelf,pulse,achievementProgress}=await mod('spotlight');
const {heroCandidates,artworkCandidates}=await mod('artwork');
const {matchActions}=await mod('palette');
const {PulseStrip,Spotlight,PerfectShelf}=await mod('showcase');
const {default:GameDetail}=await mod('game-detail');
const games=[
 {id:'steam-1',kind:'game',title:'Hades',platform:'Steam',appid:1,hours:50,status:'Pendiente',cover:'',synopsis:'',rating:0,characters:[],achievements:{state:'verified',unlocked:10,total:10}},
 {id:'steam-2',kind:'game',title:'Celeste',platform:'Steam',appid:2,hours:80,status:'Pendiente',cover:'',synopsis:'',rating:0,characters:[],achievements:{state:'verified',unlocked:5,total:20}},
 {id:'steam-3',kind:'game',title:'Terraria',platform:'Steam',appid:3,hours:120,status:'Pendiente',cover:'',synopsis:'',rating:0,characters:[],achievements:{state:'verified',unlocked:7,total:7}},
 {id:'ps-1',kind:'game',title:'Horizon',platform:'PlayStation',hours:20,status:'Completado',cover:'',synopsis:'',rating:0,characters:[]},
 {id:'story-1',kind:'story',title:'Cuando el cielo olvidó',genre:'Fantasía',cover:'',pdf:'/api/files?key=u%2Fp',characters:[{name:'Élan'},{name:'Noct'}]},
];
await test('spotlight picks the last game played, the anime being watched and the last edited story',()=>{
 const activity={games:[ev('steam-2',3,1),ev('steam-1',0,2),ev('deleted',0,5)],stories:[{id:'story-1',title:'x',updated:at(1)}]};
 const s=spotlight(games,activity,anime,now);
 assert.equal(s.game.entry.id,'steam-1','the deleted game is ignored');assert.equal(s.game.lastPlayed,at(0));assert.equal(s.game.weekHours,2);
 assert.equal(s.anime.item.media.id,'kitsu-3');assert.equal(s.anime.watching,true);assert.equal(s.anime.title,'Pokémon');
 assert.equal(s.story.entry.id,'story-1');assert.equal(s.story.updated,at(1));
});
await test('spotlight falls back honestly: most played game, latest anime, no story',()=>{
 const finished={...anime,library:anime.library.filter(x=>x.personal.status==='Completado')};
 const s=spotlight(games.filter(e=>e.kind==='game'),null,finished,now);
 assert.equal(s.game.entry.title,'Terraria');assert.equal(s.game.lastPlayed,null);
 assert.equal(s.anime.watching,false);assert.equal(s.anime.title,'Attack on Titan','grouped seasons show their series');assert.equal(s.anime.season,'Shingeki no Kyojin');
 assert.equal(s.story,null);
 assert.deepEqual(spotlight([],null,null,now),{game:null,anime:null,story:null});
 const sameSync=[{...ev('steam-3',0,0.1),at:at(0)},{...ev('steam-2',0,15.9),at:at(0)},{...ev('steam-1',0,0.5),at:at(0)}];
 assert.equal(spotlight(games,{games:sameSync,stories:[]},anime,now).game.entry.id,'steam-2','one sync, several games: the longest session wins');
});
await test('100 % shelf, pulse and achievement progress',()=>{
 assert.deepEqual(perfectShelf(games).map(e=>e.title),['Terraria','Hades'],'only verified Steam 100 %, most played first');
 assert.deepEqual(pulse(games,anime),{hours:270,games:4,perfect:2,episodes:77,series:2,characters:2});
 assert.deepEqual(achievementProgress(games[1]),{unlocked:5,total:20,percent:25});
 assert.equal(achievementProgress(games[3]),null,'PlayStation is not verified');
});
await test('hero art tries the wide banner first and keeps the cover chain as fallback',()=>{
 assert.deepEqual(heroCandidates('',42),['/api/steam-art?appid=42&variant=hero&v=1','/api/steam-art?appid=42&v=4']);
 assert.deepEqual(heroCandidates('https://x.example/c.png',42),['/api/steam-art?appid=42&variant=hero&v=1','https://x.example/c.png','/api/steam-art?appid=42&v=4']);
 assert.deepEqual(heroCandidates('https://x.example/c.png'),['https://x.example/c.png']);
 assert.deepEqual(artworkCandidates('',42),['/api/steam-art?appid=42&v=4']);
});
await test('palette actions match labels, hints and keywords without accents',()=>{
 const actions=[{id:'r',label:'Ver el informe',hint:'Tu año en NEXUS-R',keywords:'resumen estadisticas'},{id:'d',label:'Tus datos',hint:'Copia completa',keywords:'backup'},{id:'s',label:'Sincronizar Steam ahora',hint:'Biblioteca'}];
 assert.equal(matchActions(actions,'').length,3);
 assert.deepEqual(matchActions(actions,'año').map(a=>a.id),['r']);assert.deepEqual(matchActions(actions,'ESTADÍSTICAS').map(a=>a.id),['r']);
 assert.deepEqual(matchActions(actions,'backup').map(a=>a.id),['d']);assert.deepEqual(matchActions(actions,'sinc').map(a=>a.id),['s']);
 assert.deepEqual(matchActions(actions,'zzz'),[]);
});
await test('showcase and game page render real data, accessible meters and escaped titles',()=>{
 const p=renderToStaticMarkup(createElement(PulseStrip,{data:pulse(games,anime)}));
 assert.ok(p.includes('aria-label="270 h"'),'screen readers get the final number, not the animation');assert.ok(p.includes('Al 100 %'));
 const s=renderToStaticMarkup(createElement(Spotlight,{data:spotlight(games,{games:[{...ev('steam-2',0,1),title:'<b>x</b>'}],stories:[]},anime,now),open(){}}));
 assert.ok(s.includes('Ahora mismo'));assert.ok(s.includes('5 / 20 logros · 25 %'));assert.ok(s.includes('VIENDO AHORA'));assert.ok(s.includes('Seguir leyendo'));assert.ok(!s.includes('<b>x</b>'));
 assert.equal(renderToStaticMarkup(createElement(Spotlight,{data:{game:null,anime:null,story:null},open(){}})),'');
 const shelf=renderToStaticMarkup(createElement(PerfectShelf,{games:perfectShelf(games),open(){},seeAll(){}}));assert.ok(shelf.includes('2 JUEGOS CON TODOS SUS LOGROS'));assert.ok(shelf.includes('Terraria'));
 assert.equal(renderToStaticMarkup(createElement(PerfectShelf,{games:[],open(){},seeAll(){}})),'');
 const d=renderToStaticMarkup(createElement(GameDetail,{entry:games[1],events:[ev('steam-2',0,1.5),ev('steam-2',1,2,'achievements',{total:5})],busy:false,edit(){},remove(){}}));
 assert.ok(d.includes('id="detail-title"'));assert.ok(d.includes('role="meter"'));assert.ok(d.includes('aria-valuenow="5"'));assert.ok(d.includes('variant=hero'));assert.ok(d.includes('Horas por semana'));assert.ok(d.includes('VER EN STEAM'));
 const ps=renderToStaticMarkup(createElement(GameDetail,{entry:games[3],events:[],busy:false,edit(){},remove(){}}));assert.ok(ps.includes('sin verificación de trofeos'));assert.ok(!ps.includes('VER EN STEAM'));assert.ok(ps.includes('Todavía no hay cambios registrados'));
});
console.log(passed+' evolution tests passed.');
