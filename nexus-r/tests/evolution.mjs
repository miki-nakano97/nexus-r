// Gaming history, unified feed, global search and the yearly report (pure logic and markup).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const files={calendar:'app/lib/game-calendar.ts',assistant:'app/lib/assistant.ts',preferences:'app/lib/preferences.ts',activity:'app/lib/activity.ts',feed:'app/lib/feed.ts',report:'app/lib/report.ts',chart:'app/column-chart.tsx','gaming-activity':'app/gaming-activity.tsx','year-report':'app/year-report.tsx','archive-feed':'app/archive-feed.tsx',spotlight:'app/lib/spotlight.ts',artwork:'app/lib/artwork.ts',palette:'app/global-search.tsx',showcase:'app/home-showcase.tsx','game-detail':'app/game-detail.tsx',badges:'app/lib/badges.ts','badges-view':'app/badges.tsx',roulette:'app/lib/roulette.ts','roulette-view':'app/backlog-roulette.tsx',cinema:'app/cinema.tsx',ambient:'app/lib/ambient.ts',level:'app/lib/level.ts','level-view':'app/level-view.tsx',missions:'app/lib/missions.ts','missions-view':'app/missions.tsx',universe:'app/lib/universe.ts','universe-view':'app/universe.tsx',recap:'app/lib/recap.ts','recap-view':'app/recap.tsx',sound:'app/lib/sound.ts',confetti:'app/lib/confetti.ts',holo:'app/lib/holo.ts',chronicle:'app/lib/chronicle.ts','chronicle-view':'app/chronicle.tsx','game-achievements':'app/game-achievements.tsx',writing:'app/lib/writing.ts',forge:'app/lib/forge.ts',workshop:'app/stories/workshop.tsx','chapter-reader':'app/stories/chapter-reader.tsx',relations:'app/stories/relations.tsx',timeline:'app/stories/timeline.tsx','character-card':'app/stories/character-card.tsx',album:'app/lib/album.ts','album-view':'app/stories/album-view.tsx',model:'app/lib/model.ts'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:'.sites-runtime/evolution/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/evolution/'+name+'.mjs')).href);
const {playtimeSummary,localDay,startOfWeek,formatDuration,relativeDay,describeEvent,gameHistory,achievementCount}=await mod('activity');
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
 assert.equal(describeEvent(ev('a',0,1,'perfect')),'100 % conseguido · 1 logro');
 assert.equal(achievementCount(1),'1 logro');assert.equal(achievementCount(12345),'12.345 logros');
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
 assert.deepEqual(searchAll('elan',entries,anime).map(h=>[h.title,h.subtitle]),[['Élan','Personaje principal en Cuando el cielo olvidó']]);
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
 assert.deepEqual(r.totals,{games:2,hours:70,perfect:1,anime:2,episodes:77,stories:1,movies:0,watchlist:0});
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
 assert.deepEqual(spotlight([],null,null,now),{game:null,anime:null,story:null,movie:null});
 const sameSync=[{...ev('steam-3',0,0.1),at:at(0)},{...ev('steam-2',0,15.9),at:at(0)},{...ev('steam-1',0,0.5),at:at(0)}];
 assert.equal(spotlight(games,{games:sameSync,stories:[]},anime,now).game.entry.id,'steam-2','one sync, several games: the longest session wins');
});
await test('100 % shelf, pulse and achievement progress',()=>{
 assert.deepEqual(perfectShelf(games).map(e=>e.title),['Terraria','Hades'],'only verified Steam 100 %, most played first');
 assert.deepEqual(pulse(games,anime),{hours:270,games:4,perfect:2,episodes:77,series:2,characters:2,movies:0,hasMovies:false});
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
 assert.equal(renderToStaticMarkup(createElement(Spotlight,{data:{game:null,anime:null,story:null,movie:null},open(){}})),'');
 const shelf=renderToStaticMarkup(createElement(PerfectShelf,{games:perfectShelf(games),open(){},seeAll(){}}));assert.ok(shelf.includes('2 JUEGOS CON TODOS SUS LOGROS'));assert.ok(shelf.includes('Terraria'));
 assert.equal(renderToStaticMarkup(createElement(PerfectShelf,{games:[],open(){},seeAll(){}})),'');
 const d=renderToStaticMarkup(createElement(GameDetail,{entry:games[1],events:[ev('steam-2',0,1.5),ev('steam-2',1,2,'achievements',{total:5})],busy:false,edit(){},remove(){}}));
 assert.ok(d.includes('id="detail-title"'));assert.ok(d.includes('role="meter"'));assert.ok(d.includes('aria-valuenow="5"'));assert.ok(d.includes('variant=hero'));assert.ok(d.includes('Horas por semana'));assert.ok(d.includes('VER EN STEAM'));
 const ps=renderToStaticMarkup(createElement(GameDetail,{entry:games[3],events:[],busy:false,edit(){},remove(){}}));assert.ok(ps.includes('sin verificación de trofeos'));assert.ok(!ps.includes('VER EN STEAM'));assert.ok(ps.includes('Todavía no hay cambios registrados'));
});

// ---- Play layer: badges, roulette, cinema, ambient colour and the Konami code ----
const badgeLib=await mod('badges');
const {badges,nextBadge,longestStreak,bestWeek,tierNames,badgeUnit}=badgeLib;
const {BadgeGrid,BadgeTeaser}=await mod('badges-view');
const {roulettePool,spinSequence,spinDelays}=await mod('roulette');
const {default:BacklogRoulette}=await mod('roulette-view');
const {default:Cinema}=await mod('cinema');
const {vividColor,sequenceDetector,KONAMI}=await mod('ambient');
await test('badge tiers, progress and thresholds come from real numbers',()=>{
 const list=badges(games,anime,{games:[ev('steam-1',0,6),ev('steam-1',1,6),ev('steam-1',2,1),ev('steam-1',9,2)],stories:[]});
 const by=Object.fromEntries(list.map(b=>[b.id,b]));
 assert.equal(list.length,13);assert.equal(by.quill.value,0);assert.equal(by.architect.tier,-1);assert.equal(by.hunter.value,0);assert.equal(by.trajectory.tier,-1);
 assert.equal(by.completist.value,2);assert.equal(by.completist.tier,-1);assert.equal(by.completist.tierName,null);assert.equal(by.completist.next,5);assert.equal(by.completist.progress,0.4);
 assert.equal(by.veteran.value,270);assert.equal(by.veteran.tierName,'Acero','250 h, between Bronce and Plata');assert.equal(by.veteran.next,500);
 assert.equal(by.marathon.value,13,'Mon 23 Nov week: 6 + 6 + 1');assert.equal(by.streak.value,3);assert.equal(by.streak.tierName,'Bronce');
 assert.equal(by.otaku.value,77);assert.equal(by.creator.value,2);assert.equal(by.metamorphosis.value,0);
 assert.equal(by.collector.tier,-1);
 const many=n=>badges(Array.from({length:n},(_,i)=>({id:'g'+i,kind:'game',title:'G'+i,platform:'PlayStation',hours:0,characters:[]})),null,null).find(b=>b.id==='collector');
 const legend=many(1200);assert.equal(legend.tierName,'Leyenda');assert.equal(legend.next,1250,'Leyenda is no longer the top');assert.equal(legend.progress,0.8);
 const top=many(8000);assert.equal(top.tierName,'NEXUS');assert.equal(top.tier,19);assert.equal(top.next,null);assert.equal(top.progress,1);assert.equal(tierNames.length,20);
});
await test('streak and best week read the history correctly',()=>{
 assert.equal(longestStreak([ev('a',0,1),ev('a',1,1),ev('b',1,2),ev('a',2,1),ev('a',5,1),ev('a',6,1)]),3);
 assert.equal(longestStreak([ev('a',0,1,'achievements')]),0,'achievements alone are not play days');
 assert.equal(longestStreak([]),0);assert.equal(bestWeek([]),0);
 assert.equal(bestWeek([ev('a',0,2),ev('a',1,3),ev('a',8,10)]),10);
});
await test('next badge is the closest one to its next tier',()=>{
 const list=badges(games,anime,null);const next=nextBadge(list);
 assert.ok(next&&next.next!==null);assert.ok(list.filter(b=>b.next!==null&&b.value>0).every(b=>b.progress<=next.progress));
 assert.equal(nextBadge([]),null);
 const streak=list.find(b=>b.id==='streak');assert.equal(badgeUnit(streak,1),'día seguido');assert.equal(badgeUnit(streak,3),'días seguidos');assert.equal(badgeUnit(streak,0),'días seguidos');
 const one={...streak,value:2,next:3,progress:0.5,tier:-1};
 assert.ok(renderToStaticMarkup(createElement(BadgeTeaser,{badge:one,open(){}})).includes('Te falta 1 día seguido'));
 assert.ok(renderToStaticMarkup(createElement(BadgeGrid,{list:[{...streak,value:1}]})).includes('día seguido<'));
});
await test('twenty tiers: increasing ladders that keep the old five, eras and the same XP for old tiers',async()=>{
 const {TIER_COUNT,LEGEND,tierLore,eraOf,eraNames,eraStarts}=badgeLib;const {nexusLevel}=await mod('level');
 assert.equal(TIER_COUNT,20);assert.equal(tierNames[LEGEND],'Leyenda');assert.equal(tierNames[19],'NEXUS');assert.equal(tierLore.length,20);
 assert.deepEqual([0,2,4,6,8].map(i=>tierNames[i]),['Bronce','Plata','Oro','Platino','Leyenda']);
 assert.equal(eraNames.length,eraStarts.length);assert.deepEqual([-1,0,6,7,8,9,11,14,16,17,19].map(eraOf),[-1,0,0,1,1,2,3,4,4,5,5]);
 const all=badges([...games,{id:'m',kind:'movie',title:'M',status:'Completado',characters:[]}],anime,null,null,null,null);
 const old={completist:[5,15,50,100,200],collector:[25,100,250,500,1000],veteran:[100,500,1000,2500,5000],marathon:[5,10,20,35,50],streak:[3,7,14,30,60],hunter:[1,10,50,150,400],trajectory:[1,3,5,8,12],otaku:[50,200,500,1000,2000],constellation:[3,10,25,50,100],creator:[1,5,15,30,60],metamorphosis:[1,3,10,25,50],quill:[1000,10000,50000,100000,250000],architect:[1,10,30,75,150],cinephile:[5,25,100,250,500]};
 for(const b of all){
  assert.equal(b.tiers.length,20,b.id);assert.ok(b.tiers.every((t,i)=>i===0||t>b.tiers[i-1]),b.id+' increasing');
  if(old[b.id])assert.deepEqual([0,2,4,6,8].map(i=>b.tiers[i]),old[b.id],b.id+' keeps the old five');
 }
 // XP: a badge sitting on an old tier gives exactly what it gave before (400 per old tier).
 for(let t=0;t<5;t++){
  const b={...all[0],tier:t*2};const lv=nexusLevel([],null,[b],0),by=Object.fromEntries(lv.sources.map(s=>[s.id,s]));
  assert.equal(by.unlocked.xp+by.badges.xp,(t+1)*400,'old tier '+t);
 }
 assert.equal(nexusLevel([],null,[{...all[0],tier:-1}],0).xp,0,'a locked badge gives nothing');
});
await test('badge grid: rank strip by era, the whole ladder of each badge and the teaser level',()=>{
 const list=badges(games,anime,{games:[ev('steam-1',0,6),ev('steam-1',1,6),ev('steam-1',2,1)],stories:[]});
 const html=renderToStaticMarkup(createElement(BadgeGrid,{list}));
 for(const t of ['Metales','Cumbre','Mitos','Estrellas','Cosmos','Absolutos','Singularidad','Ver los 20 niveles','Ninguna aún','DE 260 NIVELES'])assert.ok(html.includes(t),t);
 const vet=list.find(b=>b.id==='veteran');assert.equal(vet.tier,1);
 const card=renderToStaticMarkup(createElement(BadgeGrid,{list:[vet]}));
 assert.match(card,/Acero<span class="badge-rank">2\/20/);assert.match(card,/class="done now"/);assert.match(card,/Faltan 230/);
 assert.equal((card.match(/<li class="[^"]*"><i/g)||[]).length,20,'20 rows in the ladder');
 assert.match(renderToStaticMarkup(createElement(BadgeTeaser,{badge:vet,open(){}})),/NIVEL 3 DE 20/);
 const top={...vet,tier:19,tierName:'NEXUS',next:null,progress:1};
 const max=renderToStaticMarkup(createElement(BadgeGrid,{list:[top]}));assert.match(max,/Nivel máximo alcanzado/);assert.match(max,/emblem era-5 nexus/);
 assert.equal(renderToStaticMarkup(createElement(BadgeTeaser,{badge:top,open(){}})),'');
});
await test('roulette pools, reels without consecutive repeats and an easing that slows down',()=>{
 const lib=[...games,{id:'steam-9',kind:'game',title:'Nuevo',platform:'Steam',appid:9,hours:0,status:'Pendiente',characters:[]}];
 assert.deepEqual(roulettePool(lib,'fresh').map(e=>e.id),['steam-9']);
 assert.deepEqual(roulettePool(lib,'close').map(e=>e.id),['steam-2'],'started, verified, not complete');
 assert.equal(roulettePool(lib,'any').length,5);
 let seed=0.42;const rng=()=>(seed=(seed*9301+0.49297)%1);
 const reel=spinSequence(['a','b','c'],40,rng);assert.equal(reel.length,40);assert.ok(reel.every((x,i)=>i===0||x!==reel[i-1]));
 assert.deepEqual(spinSequence(['solo'],5,rng),['solo','solo','solo','solo','solo']);assert.deepEqual(spinSequence([],5),[]);
 const d=spinDelays(22);assert.equal(d.length,22);assert.equal(d[0],55);assert.equal(d.at(-1),420);assert.ok(d.every((x,i)=>i===0||x>=d[i-1]));
});
await test('ambient colour favours vivid pixels and ignores grey, dark and transparent ones',()=>{
 const px=(...colors)=>colors.flat();
 assert.equal(vividColor(px([128,128,128,255],[20,20,20,255],[255,0,0,0])),null,'grey, black and transparent: keep the NEXUS red');
 const c=vividColor(px([200,30,60,255],[128,128,128,255],[190,40,70,255]));
 assert.ok(c[0]>c[1]&&c[0]>c[2]);assert.equal(Math.max(...c),225,'brightened to a fixed peak');
 const blue=vividColor(px([40,90,220,255],[30,80,200,255]));assert.ok(blue[2]===225&&blue[0]<blue[2]);
});
await test('Konami detector: full sequence, case-insensitive, resets on mistakes',()=>{
 const d=sequenceDetector();assert.deepEqual(KONAMI.map(k=>d(k)),[...Array(9).fill(false),true]);
 const e=sequenceDetector();for(const k of ['ArrowUp','ArrowUp','ArrowDown','x'])e(k);assert.equal(KONAMI.map(k=>e(k)).at(-1),true,'a mistake resets, then the full code works');
 const f=sequenceDetector();assert.equal([...KONAMI.slice(0,8),'B','A'].map(k=>f(k)).at(-1),true);
 const g=sequenceDetector();assert.equal(['ArrowUp',...KONAMI].map(k=>g(k)).at(-1),true,'an extra first arrow still works');
});
await test('badges, roulette and cinema render accessible markup',()=>{
 const list=badges(games,anime,null);
 const grid=renderToStaticMarkup(createElement(BadgeGrid,{list}));assert.ok(grid.includes('Insignias NEXUS'));assert.ok(grid.includes('role="meter"'));assert.ok(grid.includes('Completista'));assert.ok(grid.includes('DESBLOQUEADAS'));
 const t=renderToStaticMarkup(createElement(BadgeTeaser,{badge:nextBadge(list),open(){}}));assert.ok(t.includes('PRÓXIMA INSIGNIA'));
 assert.equal(renderToStaticMarkup(createElement(BadgeTeaser,{badge:null,open(){}})),'');
 const r=renderToStaticMarkup(createElement(BacklogRoulette,{entries:games,close(){},open(){}}));assert.ok(r.includes('role="dialog"'));assert.ok(r.includes('role="radiogroup"'));assert.ok(r.includes('GIRAR'));
 const c=renderToStaticMarkup(createElement(Cinema,{games:perfectShelf(games),close(){},open(){}}));assert.ok(c.includes('Modo cine'));assert.ok(c.includes('Terraria'));assert.ok(c.includes('1 de 2'));assert.ok(c.includes('variant=hero'));
 assert.equal(renderToStaticMarkup(createElement(Cinema,{games:[],close(){},open(){}})),'');
});

// ---- Cosmos layer: NEXUS level, weekly missions, galaxy map, Recap, sound and confetti ----
const {nexusLevel,xpForLevel,levelFor,rankFor,nextRank}=await mod('level');
const {LevelPanel,SidebarLevel,LevelUp}=await mod('level-view');
const {weeklyMissions,missionFor,missionsCompleted,timeLeft,weekOf,MISSION_XP}=await mod('missions');
const {default:MissionBoard}=await mod('missions-view');
const {galaxy,project,pickStar,zoomAt,worldColors,dust}=await mod('universe');
const {default:Universe}=await mod('universe-view');
const {archetype,recapData}=await mod('recap');
const {default:Recap}=await mod('recap-view');
const {sfx,setSound}=await mod('sound');
const {confetti}=await mod('confetti');
const {installHolo}=await mod('holo');
await test('NEXUS level: XP curve, ranks and every source from real numbers',()=>{
 for(const l of [1,2,14,49,80])assert.equal(levelFor(xpForLevel(l)),l);
 assert.equal(levelFor(xpForLevel(15)-1),14);assert.equal(levelFor(0),1);assert.equal(levelFor(-5),1);
 assert.equal(rankFor(1),'Novato');assert.equal(rankFor(17),'Explorador');assert.equal(rankFor(18),'Cazador');assert.equal(rankFor(200),'Mito');
 assert.deepEqual(nextRank(14),[18,'Cazador']);assert.equal(nextRank(90),null);
 const list=badges(games,anime,null);const lv=nexusLevel(games,anime,list,2);
 const by=Object.fromEntries(lv.sources.map(s=>[s.id,s]));
 assert.equal(by.hours.count,270);assert.equal(by.achievements.count,22,'verified Steam unlocks only');assert.equal(by.perfect.count,2);
 assert.equal(by.episodes.count,77);assert.equal(by.anime.count,2);assert.equal(by.stories.count,1);assert.equal(by.characters.count,2);assert.equal(by.forms.count,0);
 assert.equal(by.badges.count,list.reduce((n,b)=>n+b.tier+1,0));assert.equal(by.missions.xp,2*MISSION_XP);
 assert.equal(lv.xp,lv.sources.reduce((n,s)=>n+s.xp,0));assert.equal(lv.xp,7265,'7065 before the 20 tiers, plus 200 for Veterano Acero (250 h)');
 assert.equal(lv.level,14);assert.equal(lv.rank,'Explorador');assert.ok(lv.floor<=lv.xp&&lv.xp<lv.next);assert.ok(lv.progress>=0&&lv.progress<1);
 assert.equal(nexusLevel([],null,[],0).level,1);
});
const msrc={games:[ev('steam-1',0,2),ev('steam-2',1,1.5),ev('steam-1',2,1),ev('steam-9',0,1,'playtime',{total:1.5}),ev('steam-2',0,4,'achievements',{total:16}),ev('steam-3',1,7,'perfect',{total:7}),ev('steam-1',10,8),ev('steam-2',20,4)],
 anime,activity:{games:[],stories:[{id:'story-1',title:'x',updated:at(1)}]},entries:games};
await test('missions measure the week from real history, with targets from the weeks before',()=>{
 const m=k=>missionFor(k,now,msrc);
 const hours=m('hours');assert.equal(hours.target,3,'(8 + 4) h over the previous 4 weeks = 3 h a week');assert.equal(hours.progress,5.5);assert.equal(hours.done,true);assert.ok(hours.detail.includes('3 h'));
 assert.equal(m('days').progress,3);assert.ok([3,4,5].includes(m('days').target));
 assert.equal(m('variety').progress,3,'Hades, Celeste and the new game');
 assert.equal(m('achievements').progress,4);
 assert.equal(m('backlog').progress,1,'steam-9 had half an hour before this session');assert.equal(m('backlog').done,true);
 assert.equal(m('close').progress,1,'Celeste: 16 of 20 after the new achievements');
 assert.equal(m('perfect').progress,1);
 assert.equal(m('episodes').progress,12,'only this week: the +2 on Saturday belongs to last week');
 assert.equal(m('finish').progress,1);assert.equal(m('story').progress,1);
 const quiet=missionFor('hours',now,{...msrc,games:[]});assert.equal(quiet.progress,0);assert.equal(quiet.done,false);assert.ok([4,6,8].includes(quiet.target));
 assert.equal(m('hours').id,'2026-11-23:hours');assert.equal(m('hours').xp,MISSION_XP);
});
await test('three stable missions a week: volume, challenge and another world',()=>{
 const a=weeklyMissions(now,msrc),b=weeklyMissions(new Date(2026,10,29,23,0),msrc);
 assert.equal(a.length,3);assert.deepEqual(a.map(x=>x.id),b.map(x=>x.id),'Sunday night is still the same week');
 assert.ok(['hours','days','variety'].includes(a[0].kind));assert.ok(['achievements','backlog','close','perfect'].includes(a[1].kind));assert.ok(['episodes','finish','story'].includes(a[2].kind));
 const solo=weeklyMissions(now,{games:msrc.games,anime:null,activity:null,entries:games.filter(e=>e.kind==='game')});
 assert.equal(new Set(solo.map(x=>x.kind)).size,3,'without anime or stories the third is another volume goal');
 let differs=false;for(let w=1;w<12&&!differs;w++){const d=new Date(now);d.setDate(d.getDate()+7*w);differs=weeklyMissions(d,msrc).map(x=>x.kind).join()!==a.map(x=>x.kind).join();}
 assert.ok(differs,'other weeks bring other missions');
 assert.equal(weekOf(now).key,'2026-11-23');assert.equal(timeLeft(now),'Quedan 4 días');assert.equal(timeLeft(new Date(2026,10,29,23,0)),'Último día');
 const weeks=[new Date(2026,10,2),new Date(2026,10,9),new Date(2026,10,16),new Date(2026,10,23)];
 assert.equal(missionsCompleted(now,msrc),weeks.reduce((n,w)=>n+weeklyMissions(w,msrc).filter(x=>x.done).length,0));
 assert.equal(missionsCompleted(now,{games:[],anime:null,activity:null,entries:[]}),0);
});
await test('galaxy: one arm per world, heaviest near the core, stable positions and screen picking',()=>{
 const stars=galaxy(games,anime);
 assert.equal(stars.length,7,'4 games, 1 story and 2 anime series');assert.deepEqual(galaxy(games,anime),stars);
 const by=Object.fromEntries(stars.map(s=>[s.id,s]));const r=s=>Math.hypot(s.x,s.y);
 assert.ok(r(by['steam-3'])<r(by['ps-1']),'120 h is closer to the core than 20 h');
 assert.ok(stars.every(s=>r(s)<1.1));
 assert.equal(by['steam-1'].perfect,true);assert.equal(by['steam-2'].perfect,false);
 assert.equal(by['anime-kitsu-1'].detail,'2 temporadas · 37 episodios vistos');assert.deepEqual(by['anime-kitsu-1'].target,{kind:'anime',id:'kitsu-1'});assert.equal(by['anime-kitsu-1'].perfect,true);
 assert.equal(by['story-1'].detail,'Fantasía · 2 personajes');assert.equal(by['steam-9'],undefined);
 assert.deepEqual(worldColors,{game:'#ff304a',anime:'#3399e8',story:'#c4861e',movie:'#8a4ff7'});
 const cam={w:800,h:600,x:0,y:0,scale:1,angle:0.7};const s=by['steam-2'],p=project(cam,s.x,s.y);
 assert.equal(pickStar(cam,stars,p.x+3,p.y-2)?.id,'steam-2');assert.equal(pickStar(cam,stars,-500,-500),null);
 const z={...cam,...zoomAt(cam,2.5,p.x,p.y)},q=project(z,s.x,s.y);assert.ok(Math.abs(q.x-p.x)<1e-6&&Math.abs(q.y-p.y)<1e-6,'zoom keeps the cursor point');
 assert.equal(zoomAt(cam,100,0,0).scale,9);assert.equal(dust(50).length,50);
});
await test('Recap data, class and the stories markup',()=>{
 assert.equal(archetype(games,anime),'devoted','67 h per played game');
 assert.equal(archetype([],null),'explorer');
 const list=badges(games,anime,null),lv=nexusLevel(games,anime,list,0);
 const d=recapData(2026,games,anime,{games:[],stories:[]},list,lv);
 assert.equal(d.top[0].title,'Terraria');assert.equal(d.hours,270);assert.equal(d.perfect,2);assert.equal(d.achievements,22);
 assert.equal(d.episodes,77);assert.equal(d.series,2);assert.equal(d.favourite.title,'Shingeki no Kyojin');assert.equal(d.favourite.rating,9);
 assert.equal(d.characters,2);assert.equal(d.badges.total,13);assert.equal(d.archetype.name,'El devoto');
 const html=renderToStaticMarkup(createElement(Recap,{data:d,close(){}}));
 assert.ok(html.includes('NEXUS RECAP · 2026'));assert.ok(html.includes('role="dialog"'));assert.ok(html.includes('1 / 9'));assert.ok(html.includes('Jugador, esto es lo que has construido'));
 const noAnime=renderToStaticMarkup(createElement(Recap,{data:{...d,series:0},close(){}}));assert.ok(noAnime.includes('1 / 8'),'no anime, no anime slide');
});
await test('missions, level and universe render accessible markup; sound and confetti are safe on the server',()=>{
 const ms=weeklyMissions(now,msrc);const board=renderToStaticMarkup(createElement(MissionBoard,{missions:ms,now}));
 assert.ok(board.includes('Misiones de la semana'));assert.ok(board.includes('role="meter"'));assert.ok(board.includes('QUEDAN 4 DÍAS'));assert.ok(board.includes('+300 XP'));
 assert.equal(renderToStaticMarkup(createElement(MissionBoard,{missions:[],now})),'');
 const lv=nexusLevel(games,anime,badges(games,anime,null),2);
 const panel=renderToStaticMarkup(createElement(LevelPanel,{data:lv}));assert.ok(panel.includes('Nivel NEXUS'));assert.ok(panel.includes('De dónde sale tu XP'));assert.ok(panel.includes('aria-current="step"'));assert.ok(panel.includes('7265')||panel.includes('7.265'));assert.ok(panel.includes('Insignias desbloqueadas'));
 assert.ok(renderToStaticMarkup(createElement(SidebarLevel,{data:lv,open(){}})).includes('NIVEL 14 · EXPLORADOR'));
 assert.ok(renderToStaticMarkup(createElement(LevelUp,{level:15,rank:'Explorador',newRank:false,close(){}})).includes('¡SUBES DE NIVEL!'));
 const u=renderToStaticMarkup(createElement(Universe,{entries:games,anime,close(){},open(){}}));
 assert.ok(u.includes('role="dialog"'));assert.ok(u.includes('Tu universo'));assert.ok(u.includes('aria-pressed="true"'));assert.ok(u.includes('4 juegos, 2 series, 1 historia'));
 setSound(true);sfx.tick();sfx.land();sfx.whoosh();confetti();assert.equal(typeof installHolo(),'function');
});
// Capa crónica: the dated achievement log.
const {parseLog,emptyLog,iconUrl,rarityTier,rarityBreakdown,formatPercent,rarest,dayCounts,longestRun,chronicleYears,yearlyCounts,heatmap,yearSummary,rhythm,perfectTimeline,onThisDay,chronicleRecords,routeTo,spanLabel}=await mod('chronicle');
const {default:Chronicle,ThisDayTeaser,AchievementIcon}=await mod('chronicle-view');
const {default:GameAchievements}=await mod('game-achievements');
const {yearReport:yearReportLog,reportYears:reportYearsLog}=await mod('report');
const T=(y,m,d,h=20)=>Math.floor(new Date(y,m-1,d,h).getTime()/1000);
const rawLog={steamId:'765',games:{'1':'steam-1','2':'steam-2','3':'steam-3'},unlocks:[
 ...Array.from({length:10},(_,i)=>[1,T(2024,3,1+Math.floor(i/4),10+i),i===9?0.6:40,'Hades '+i,'h'+i+'.jpg']),
 [3,T(2019,11,27,23),70,'Primer golpe','t0.jpg'],...Array.from({length:5},(_,i)=>[3,T(2023,6,10+i,23),12-i*2,'Terraria '+i,'t'+(i+1)+'.jpg']),[3,T(2025,1,5,2),3.5,'Moon Lord','tm.jpg'],
 [2,T(2026,11,27,0),25,'Fresa','c1.jpg'],[2,0,null,'Sin fecha','c2.jpg'],
 ['x',1,2,'bad'],[4,'nope',null,5],null,
]};
const log=parseLog(rawLog);
await test('achievement log parses defensively and builds icon URLs only from safe names',()=>{
 assert.equal(log.unlocks.length,19);assert.equal(log.steamId,'765');
 assert.equal(log.unlocks[0].game,'steam-1');assert.equal(log.unlocks.find(u=>u.name==='Sin fecha').at,null);
 assert.equal(parseLog(null).unlocks.length,0);assert.equal(parseLog({unlocks:'x'}).unlocks.length,0);
 assert.equal(iconUrl(1,'h0.jpg'),'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/1/h0.jpg');
 assert.equal(iconUrl(1,'https://cdn.fastly.steamstatic.com/a.jpg'),'https://cdn.fastly.steamstatic.com/a.jpg');
 assert.equal(iconUrl(1,'../evil'),'');assert.equal(iconUrl(1,''),'');
});
await test('rarity tiers, breakdown, rarest and percentages',()=>{
 assert.deepEqual([50,49.9,20,5,4.99,1,0.99].map(p=>rarityTier(p).name),['Común','Poco común','Poco común','Raro','Épico','Épico','Legendario']);
 assert.equal(rarityTier(null),null);
 const b=rarityBreakdown(log.unlocks);
 assert.deepEqual(b.tiers.map(t=>t.count),[1,10,4,2,1]);assert.equal(b.unknown,1);assert.equal(b.known,18);
 assert.deepEqual(rarest(log.unlocks,2).map(u=>u.name),['Hades 9','Moon Lord']);
 assert.equal(formatPercent(0.05),'<0,1 %');assert.equal(formatPercent(3.5),'3,5 %');assert.equal(formatPercent(42),'42 %');
});
await test('days, streaks, years and the calendar grid',()=>{
 assert.deepEqual(longestRun(['2024-03-01','2024-03-02','2024-03-03','2024-03-05','2024-03-03']),{length:3,start:'2024-03-01',end:'2024-03-03'});
 assert.equal(longestRun([]).length,0);
 const days=dayCounts(log.unlocks);
 assert.equal(days.get('2024-03-01').count,4);assert.equal(days.get('2024-03-01').games.get('steam-1'),4);
 assert.deepEqual(chronicleYears(log.unlocks),[2026,2025,2024,2023,2019]);
 assert.deepEqual(yearlyCounts(log.unlocks,2026).map(y=>[y.year,y.count]),[[2019,1],[2020,0],[2021,0],[2022,0],[2023,5],[2024,10],[2025,1],[2026,1]]);
 const map=heatmap(2024,days,new Date(2026,10,27));
 assert.equal(map.weeks.length,53);assert.ok(map.weeks.every(w=>w.length===7));assert.equal(map.max,4);
 assert.equal(map.weeks[0][0].day,'2024-01-01','1 Jan 2024 is a Monday');
 const cell=day=>map.weeks.flat().find(c=>c.day===day);
 assert.equal(cell('2024-03-01').level,4);assert.equal(cell('2024-03-03').level,3);assert.equal(cell('2024-03-04').level,0);
 assert.equal(cell('2025-01-05').inYear,false);assert.equal(map.months.length,12);assert.deepEqual(map.months[2],{label:'mar',week:8});
 const s=yearSummary(2024,log.unlocks);
 assert.equal(s.total,10);assert.equal(s.activeDays,3);assert.deepEqual(s.best,{day:'2024-03-01',count:4,game:'steam-1'});assert.equal(s.streak.length,3);assert.equal(s.months[2],10);assert.equal(s.games,1);
});
await test('rhythm, 100 % timeline, this day and records',()=>{
 const r=rhythm(log.unlocks);
 assert.equal(r.total,18);assert.equal(r.peak,23);assert.equal(r.profile.id,'owl');assert.equal(r.hours[23],6);assert.equal(r.weekdays.reduce((a,b)=>a+b,0),18);
 const {runs,undated}=perfectTimeline(games,log.unlocks);
 assert.deepEqual(runs.map(x=>[x.n,x.entry.id,x.milestone]),[[1,'steam-1',true],[2,'steam-3',false]]);assert.equal(undated,0);
 assert.equal(spanLabel(runs[0].days),'en 2 días');assert.equal(runs[1].count,7);
 const memories=onThisDay(log.unlocks,new Date(2026,10,27,12));
 assert.deepEqual(memories.map(m=>[m.year,m.ago,m.items.map(u=>u.name)]),[[2019,7,['Primer golpe']]],'the same day this year does not count');
 const rec=chronicleRecords(log.unlocks,runs);
 assert.equal(rec.first.name,'Primer golpe');assert.deepEqual(rec.bestDay,{day:'2024-03-01',count:4,game:'steam-1'});
 assert.equal(rec.streak.length,5);assert.equal(rec.streak.start,'2023-06-10');assert.equal(rec.fastest.entry.id,'steam-1');assert.equal(rec.longest.entry.id,'steam-3');
 assert.equal(rec.rarest.name,'Hades 9');assert.equal(rec.years,5);assert.equal(rec.activeDays,11);
 assert.deepEqual(routeTo([3,1,2]),[{at:1,count:1},{at:2,count:2},{at:3,count:3}]);
 assert.deepEqual([0.5,1,45,400,1866].map(spanLabel),['en un solo día','en 1 día','en 45 días','en 13 meses','en 5,1 años']);
});
await test('the log feeds badges, the yearly report and the Recap',()=>{
 const by=Object.fromEntries(badges(games,anime,null,log).map(b=>[b.id,b]));
 assert.equal(by.hunter.value,5);assert.equal(by.hunter.tierName,'Acero');assert.equal(by.trajectory.value,5);assert.equal(by.trajectory.tierName,'Oro');
 assert.equal(by.streak.value,5,'achievement days count towards the streak');
 assert.equal(longestStreak([],['2026-01-01','2026-01-02']),2);
 const r=yearReportLog(2024,games,{games:[],stories:[]},anime,log);
 assert.equal(r.gaming.achievements,10);assert.deepEqual(r.gaming.perfect.map(e=>[e.game,e.delta]),[['steam-1',10]]);assert.equal(r.daysPerMonth[2],3);
 assert.equal(new Date(r.since.achievements).getFullYear(),2019);assert.equal(r.since.gaming,null);
 assert.ok(reportYearsLog(null,null,new Date(2026,10,27),log).includes(2019));
 assert.equal(yearReportLog(2024,games,{games:[],stories:[]},anime).gaming.achievements,0,'without a log, the activity history decides');
 const list=badges(games,anime,null,log),d=recapData(2026,games,anime,{games:[],stories:[]},list,nexusLevel(games,anime,list,0),log);
 assert.deepEqual(d.rare,{name:'Fresa',percent:25,appid:2,icon:'c1.jpg',game:'Celeste',ofYear:true});
 assert.equal(recapData(2026,games,anime,null,list,nexusLevel(games,anime,list,0)).rare,null);
 assert.ok(renderToStaticMarkup(createElement(Recap,{data:d,close(){}})).includes('Recap'));
});
await test('Crónica, the home teaser and the game list render real, accessible markup',()=>{
 assert.ok(renderToStaticMarkup(createElement(Chronicle,{entries:games,log:null,open(){},syncing:false,progress:null})).includes('Abriendo tu crónica'));
 const empty=renderToStaticMarkup(createElement(Chronicle,{entries:games,log:emptyLog,open(){},syncing:true,progress:{checked:120,remaining:480,unavailable:0,total:600}}));
 assert.ok(empty.includes('Tu crónica se está escribiendo'));assert.ok(empty.includes('120 de 600 juegos revisados'));
 const html=renderToStaticMarkup(createElement(Chronicle,{entries:games,log,open(){},syncing:false,progress:null}));
 for(const text of ['Crónica','Calendario 2026','aria-pressed="true"','Línea de platinos','PRIMER 100 %','Hades','Rarezas','Legendario','Búho nocturno','Récords personales','Tu 100 % más rápido','Guía de caza','role="img"','Ver por meses','desde 2019'])assert.ok(html.includes(text),'missing '+text);
 const now=new Date(),past=new Date(now.getFullYear()-3,now.getMonth(),now.getDate(),12);
 const teaser=renderToStaticMarkup(createElement(ThisDayTeaser,{log:parseLog({games:{'1':'steam-1'},unlocks:[[1,Math.floor(past.getTime()/1000),2,'Recuerdo','r.jpg']]}),entries:games,open(){}}));
 assert.ok(teaser.includes('TAL DÍA COMO HOY · HACE 3 AÑOS'));assert.ok(teaser.includes('«Recuerdo»'));assert.ok(teaser.includes('Hades'));
 assert.equal(renderToStaticMarkup(createElement(ThisDayTeaser,{log:emptyLog,entries:games,open(){}})),'');
 assert.ok(renderToStaticMarkup(createElement(GameAchievements,{entry:games[1]})).includes('Cargando logros'));
 assert.equal(renderToStaticMarkup(createElement(GameAchievements,{entry:games[3]})),'');
 const icon=renderToStaticMarkup(createElement(AchievementIcon,{appid:1,icon:'h0.jpg'}));
 assert.ok(icon.includes('src="https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/1/h0.jpg"'));assert.ok(icon.includes('referrerPolicy="no-referrer"')||icon.includes('referrerpolicy="no-referrer"'));
});
// Capa creación: La Forja.
const W=await mod('writing'),F=await mod('forge');
const {default:Workshop,GoalRing}=await mod('workshop');
const {default:ChapterReader,Prose}=await mod('chapter-reader');
const {RelationsMap,RelationsEditor}=await mod('relations');
const {WorldTimeline,TimelineEditor}=await mod('timeline');
const {exportable}=await mod('character-card');
const {missionFor:missionForW,weeklyMissions:weeklyW}=await mod('missions');
const {buildFeed:buildFeedW}=await mod('feed');
const wev=(daysAgo,delta,extra={})=>({id:'w'+(n++),story:'story-1',chapter:'c1',storyTitle:'Cuando el cielo olvidó',title:'El despertar',started:at(daysAgo),at:at(daysAgo),delta,total:100,...extra});
await test('words, reading time and a safe little Markdown',()=>{
 assert.equal(W.countWords("Élan abrió los ojos. L'aube medio-elfa — 3 lunas."),8);
 assert.equal(W.countWords('**Negrita** y *cursiva*\n\n***\n\n## Título'),4);assert.equal(W.countWords('   '),0);
 assert.equal(W.readingMinutes(0),0);assert.equal(W.readingMinutes(100),1);assert.equal(W.readingMinutes(2300),10);
 assert.deepEqual(W.blocks('# Uno\n\nTexto con\nsalto.\n\n***\n\n> cita\n> sigue\n\n## Dos\nFinal'),[
  {type:'h1',text:'Uno'},{type:'p',text:'Texto con\nsalto.'},{type:'break',text:''},{type:'quote',text:'cita\nsigue'},{type:'h2',text:'Dos'},{type:'p',text:'Final'}]);
 assert.deepEqual(W.inline('a **b** c *d*'),[{t:'text',v:'a '},{t:'b',v:'b'},{t:'text',v:' c '},{t:'i',v:'d'}]);
 const html=renderToStaticMarkup(createElement(Prose,{body:'Hola **mundo** <script>alert(1)</script>\n\n---\n\n> Dijo *nadie*'}));
 assert.ok(html.includes('<strong>mundo</strong>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('⁂'));assert.ok(html.includes('<blockquote>Dijo <em>nadie</em></blockquote>'));
 assert.equal(W.manuscript({title:'Mi libro',genre:'Fantasía'},[{title:'Dos',body:'B',position:2},{title:'Uno',body:'A ',position:1}]),'# Mi libro\n\n*Fantasía*\n\n## Uno\n\nA\n\n## Dos\n\nB\n');
 assert.equal(W.fileName('Cuando el Cielo Olvidó Nuestro Nombre'),'cuando-el-cielo-olvido-nuestro-nombre');assert.equal(W.fileName('¿?'),'historia');
});
await test('writing stats: today, week, streak from yesterday, best day and the last 30 days',()=>{
 const log=[wev(0,120),wev(0,-20),wev(1,300),wev(2,50),wev(4,999),wev(40,10)];
 const st=W.writingStats(log,now);
 assert.equal(st.today,120,'deleting words never takes from the goal');assert.equal(st.streak,3);assert.equal(st.best.words,999);assert.equal(st.activeDays,5);assert.equal(st.written,1479);
 assert.equal(st.week,120+300+50,'Mon 23 to Thu 26 Nov: Sunday 22 belongs to last week');
 assert.equal(W.writingStats([wev(1,10),wev(2,10)],now).streak,2,'today still blank: the streak counts from yesterday');
 assert.equal(W.writingStats([wev(2,10)],now).streak,0);
 const days=W.lastDays(log,30,now);assert.equal(days.length,30);assert.equal(days.at(-1).words,120);assert.equal(days.at(-5).words,999);
 assert.equal(W.totalWords({stories:{a:{chapters:2,words:900},b:{chapters:1,words:100}},log:[]}),1000);assert.equal(W.totalChapters(null),0);
});
const cast=[{id:'elan',name:'Élan',description:'',image:'',role:'character'},{id:'noct',name:'Noct',description:'',image:'',role:'antagonist'},{id:'ilya',name:'Ilya',description:'',image:''},{id:'vor',name:'Vor',description:'',image:''},{name:'Sin id',description:'',image:''}];
const tale={id:'story-1',kind:'story',title:'Cuando el cielo olvidó',genre:'Fantasía',cover:'',pdf:'',synopsis:'',status:'En curso',platform:'',hours:0,rating:0,seasons:[],characters:cast,
 relations:[{a:'elan',b:'noct',kind:'rival',note:''},{a:'elan',b:'noct',kind:'familia',note:'Hermanos'},{a:'elan',b:'ilya',kind:'aliado',note:''},{a:'ilya',b:'vor',kind:'mentor',note:''},{a:'elan',b:'elan',kind:'amor',note:''},{a:'elan',b:'ghost',kind:'enemigo',note:''}],
 timeline:[{id:'e1',when:'Año 0',title:'La caída',text:'',characters:['elan','ghost']},{id:'e2',when:'',title:'El pacto',text:'Noct cede.',characters:['noct']}]};
await test('relations: stable ids, pruning, a calm layout and phrasing from each side',()=>{
 const ids=F.ensureIds([{name:'A'},{id:'x',name:'B'},{id:'x',name:'C'}]);
 assert.equal(ids[1].id,'x');assert.ok(ids[0].id&&ids[2].id&&ids[2].id!=='x');assert.equal(new Set(ids.map(c=>c.id)).size,3);
 const pruned=F.pruneWorld(tale);
 assert.equal(pruned.relations.length,4,'self and dangling relations are dropped');assert.deepEqual(pruned.timeline[0].characters,['elan']);
 const g=F.relationGraph(cast,pruned.relations,800,560);
 assert.equal(g.nodes[0].id,'elan','the most connected character sits in the centre');assert.deepEqual([g.nodes[0].x,g.nodes[0].y],[400,280]);
 assert.equal(g.nodes.length,4);assert.deepEqual(g.loners.map(c=>c.name),[],'characters without id are not drawn');
 const pair=g.edges.filter(e=>e.b==='noct');assert.equal(pair.length,2);assert.notEqual(pair[0].path,pair[1].path,'parallel relations bend apart');
 assert.deepEqual(g.counts.filter(c=>c.count).map(c=>c.kind+':'+c.count),['aliado:1','mentor:1','rival:1','familia:1']);
 assert.deepEqual(F.relationsOf('noct',cast,pruned.relations).map(r=>r.kind+' '+r.name),['rival Élan','familia Élan']);
 assert.deepEqual(F.timelineView(pruned).map(e=>[e.n,e.cast.map(c=>c.name)]),[[1,['Élan']],[2,['Noct']]]);
 assert.deepEqual(F.move([1,2,3],0,1),[2,1,3]);assert.deepEqual(F.move([1,2,3],0,-1),[1,2,3]);
 assert.equal(F.relationKinds.length,6);assert.ok(F.relationKinds.every(k=>/^#[0-9a-f]{6}$/.test(F.relationStyle[k].color)));
});
await test('La Forja feeds badges, level, missions, feed, report and Recap',()=>{
 const stories=[{...tale,relations:F.pruneWorld(tale).relations}];
 const writing={stories:{'story-1':{chapters:3,words:12345,updated:at(0),last:{id:'c1',title:'El despertar'}}},log:[wev(9,400),wev(10,600),wev(0,250)]};
 const by=Object.fromEntries(badges(stories,null,null,null,writing).map(b=>[b.id,b]));
 assert.equal(by.quill.value,12345);assert.equal(by.quill.tierName,'Plata');assert.equal(by.architect.value,6,'4 relations + 2 events');assert.equal(by.architect.tierName,'Acero');
 const lv=nexusLevel(stories,null,[],0,writing),src=Object.fromEntries(lv.sources.map(s=>[s.id,s]));
 assert.equal(src.words.xp,123*5);assert.equal(src.chapters.xp,180);assert.equal(src.world.xp,150);
 assert.equal(nexusLevel(stories,null,[],0).sources.find(s=>s.id==='words').xp,0);
 const msrcW={games:[],anime:null,activity:{games:[],stories:[]},entries:stories,writing:writing.log};
 const m=missionForW('words',now,msrcW);
 assert.equal(m.world,'story');assert.equal(m.target,300,'(400+600)/4 × 1.15 → 300 minimum');assert.equal(m.progress,250);assert.equal(m.done,false);
 assert.ok(!weeklyW(new Date(2026,10,9),{...msrcW,writing:[]}).some(x=>x.kind==='words'),'no words mission before any writing');
 const feed=buildFeedW(null,null,12,[wev(0,100),wev(0,50),wev(1,-5,{chapter:'c2',title:'Revisión'})]);
 assert.deepEqual(feed.map(i=>i.detail),['Escritas 150 palabras · «El despertar»','Revisión · «Revisión»']);assert.deepEqual(feed[0].target,{kind:'story',id:'story-1'});
 const r=yearReportLog(2026,stories,{games:[],stories:[]},null,null,writing.log);
 assert.equal(r.stories.words,1250);assert.equal(r.stories.writingDays,3);
 const d=recapData(2026,stories,null,{games:[],stories:[]},[],lv,null,writing);
 assert.equal(d.words,12345);assert.equal(d.wordsYear,1250);assert.equal(d.chapters,3);
 assert.ok(renderToStaticMarkup(createElement(Recap,{data:{...d,characters:5},close(){}})).length>0);
});
await test('La Forja renders accessible markup: Taller, reader, map, timeline and the goal ring',()=>{
 assert.ok(renderToStaticMarkup(createElement(Workshop,{story:tale,summary:null,changed(){},read(){}})).includes('Cargando capítulos'));
 assert.ok(renderToStaticMarkup(createElement(ChapterReader,{story:tale})).includes('Abriendo el libro'));
 const ring=renderToStaticMarkup(createElement(GoalRing,{value:250,goal:500}));assert.ok(ring.includes('role="meter"'));assert.ok(ring.includes('50%'));
 assert.ok(renderToStaticMarkup(createElement(GoalRing,{value:900,goal:500})).includes('✓'));
 const map=renderToStaticMarkup(createElement(RelationsMap,{story:F.pruneWorld(tale),open(){}}));
 for(const t of ['Mapa de personajes','role="img"','Élan','Noct','Rival','Familia','aria-pressed="true"','Ver como lista','Hermanos','stroke-dasharray="3 4"'])assert.ok(map.includes(t),'map missing '+t);
 assert.ok(renderToStaticMarkup(createElement(RelationsMap,{story:{...tale,relations:[]},open(){}})).includes('Todavía no hay relaciones'));
 const edit=renderToStaticMarkup(createElement(RelationsEditor,{characters:cast,relations:[{a:'elan',b:'elan',kind:'amor',note:''}],change(){}}));
 assert.ok(edit.includes('Elige dos personajes distintos'));assert.ok(edit.includes('Añadir relación'));
 const line=renderToStaticMarkup(createElement(WorldTimeline,{story:F.pruneWorld(tale),open(){}}));
 assert.ok(line.includes('Cronología del mundo'));assert.ok(line.includes('Año 0'));assert.ok(line.includes('Acontecimiento 2'),'events without a date get their number');
 assert.ok(renderToStaticMarkup(createElement(TimelineEditor,{characters:cast,timeline:tale.timeline,change(){}})).includes('type="checkbox"'));
 assert.equal(exportable('/api/files?key=u%2Fimg','https://nexus.test'),true);assert.equal(exportable('https://nexus.test/a.png','https://nexus.test'),true);
 assert.equal(exportable('https://cdn.example.com/a.png','https://nexus.test'),false);assert.equal(exportable('','https://nexus.test'),false);
});
// El álbum de las historias: nueve secciones.
await test('album: nine sections, beings vs lore, variants gather every form, and old entries stay main characters',async()=>{
 const A=await mod('album'),{entrySchema}=await mod('model');
 assert.deepEqual(A.ALBUM.map(s=>s.role),['character','ally','antagonist','demon','tournament','variant','creature','object','place']);
 assert.deepEqual(A.ALBUM.map(s=>s.label),['Personajes principales','Aliados y personajes secundarios','Antagonistas','Demonios y posesiones','Participantes del torneo regional','Transformaciones y variantes','Criaturas e invocaciones','Objetos, símbolos y reliquias','Escenarios y localizaciones']);
 const world=[{name:'Xer',description:'Sin magia.',image:'',transformations:[{name:'Oni',description:'Cuernos rojos.',image:'/oni.png',abilities:'',trigger:''}]},
  {name:'Ornn',description:'',image:'/ornn.png',role:'ally'},{name:'Diray',description:'',image:'',role:'demon',transformations:[{name:'Hacha gigante',description:'',image:'',abilities:'Hemorragia',trigger:''}]},
  {name:'Cuerno de Lucifer',description:'Reliquia negra.',image:'',role:'object'},{name:'Rumil',description:'',image:'',role:'place'},{name:'La ira de Xer',description:'',image:'',role:'variant'},{name:'Kaizen',description:'Magia de Mantis.',image:'',role:'tournament'}];
 assert.equal(A.roleOf(world[0]),'character','no role means a main character, like every entry before the album');
 assert.equal(A.countBeings([{characters:world}]),4);assert.equal(A.countLore([{characters:world}]),3);assert.equal(A.countForms([{characters:world}]),2);
 const v=A.albumCards(world,'variant');
 assert.deepEqual(v.map(c=>[c.name,c.form,c.detail]),[['Oni',0,'Forma de Xer'],['Hacha gigante',0,'Forma de Diray'],['La ira de Xer',-1,'Variante']]);
 assert.equal(v[0].image,'/oni.png');assert.equal(v[1].image,'','a form without image falls back to its owner (none here)');
 const all=A.album(world);assert.equal(all.length,9);assert.equal(all.find(s=>s.section.role==='object').cards[0].name,'Cuerno de Lucifer');
 assert.deepEqual(A.album(world,'mantis').filter(s=>s.cards.length).map(s=>s.section.role),['tournament'],'search reads descriptions without accents or case');
 assert.deepEqual(A.album(world,'hemorragia').filter(s=>s.cards.length).map(s=>s.cards.map(c=>c.name)),[['Hacha gigante']],'search reads form abilities in the variants section');
 assert.equal(A.sectionOf({role:'demon'}).one,'Demonio o posesión');assert.equal(A.sectionFor('nope'),undefined);assert.equal(A.sectionFor(null),undefined);
 const story=entrySchema.parse({id:'s',kind:'story',title:'T',characters:world.map(c=>({...c,image:'',transformations:c.transformations?.map(t=>({...t,image:''}))}))});assert.equal(story.characters.length,7);
 assert.equal(entrySchema.safeParse({id:'s',kind:'story',title:'T',characters:[{name:'X',description:'',image:'',role:'dios'}]}).success,false);
 assert.equal(entrySchema.safeParse({id:'s',kind:'story',title:'T',characters:Array.from({length:300},(_,i)=>({name:'F'+i,description:'',image:'',role:'place'}))}).success,true);
 assert.equal(entrySchema.safeParse({id:'s',kind:'story',title:'T',characters:Array.from({length:301},(_,i)=>({name:'F'+i,description:'',image:'',role:'place'}))}).success,false);
 // Counting: only beings are characters (level, badge, Recap); objects and places give their own XP.
 const lv=nexusLevel([{...tale,characters:world}],null,[],0),src=Object.fromEntries(lv.sources.map(s=>[s.id,s]));
 assert.equal(src.characters.count,4);assert.equal(src.lore.count,3);assert.equal(src.lore.xp,120);
 assert.equal(nexusLevel([tale],null,[],0).sources.find(s=>s.id==='lore').xp,0,'stories without lore keep their XP');
 assert.equal(searchAll('cuerno',[{...tale,characters:world}],null).find(h=>h.title==='Cuerno de Lucifer').subtitle,'Objeto, símbolo o reliquia en Cuando el cielo olvidó');
 // Relations only link beings, and a big cast grows the map instead of crowding it.
 const big=Array.from({length:40},(_,i)=>({id:'p'+i,name:'P'+i,description:'',image:'',role:i%2?'ally':'antagonist'})).concat([{id:'obj',name:'Objeto',description:'',image:'',role:'object'}]);
 const rel=big.slice(1,40).map(c=>({a:'p0',b:c.id,kind:'aliado',note:''})).concat([{a:'p0',b:'obj',kind:'aliado',note:''}]);
 const g=F.relationGraph(big,rel,800,560);assert.equal(g.nodes.length,40);assert.ok(!g.nodes.some(n=>n.id==='obj'));assert.ok(g.width>800&&g.height>560);
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);let min=Infinity;for(let i=0;i<g.nodes.length;i++)for(let j=i+1;j<g.nodes.length;j++)min=Math.min(min,dist(g.nodes[i],g.nodes[j]));
 assert.ok(min>=80,'no two characters overlap ('+Math.round(min)+' px)');
 const small=F.relationGraph(cast,F.pruneWorld(tale).relations,800,560);assert.deepEqual([small.width,small.height],[800,560],'small casts keep their layout');
});
await test('album view: chips with counts, sections, placeholders by section and a profile that opens at a form',async()=>{
 const {default:AlbumView}=await mod('album-view');
 const world=[{id:'x',name:'Xer',description:'Sin magia.',image:'',transformations:[{name:'Oni',description:'Cuernos rojos.',image:'',abilities:'',trigger:''}]},{name:'Rumil',description:'Aldea.',image:'',role:'place'}];
 const html=renderToStaticMarkup(createElement(AlbumView,{story:{...tale,characters:world,relations:[]}}));
 for(const t of ['Álbum','Buscar en el álbum','Todo <b>3</b>','Personajes principales','Transformaciones y variantes','Escenarios y localizaciones','album-placeholder','Forma de Xer','Sin fichas todavía'])assert.ok(html.includes(t),'album missing '+t);
 const only=renderToStaticMarkup(createElement(AlbumView,{story:{...tale,characters:world,relations:[]},start:'demon'}));
 assert.ok(only.includes('Todavía no hay fichas aquí'));assert.ok(!only.includes('Escenarios y localizaciones</h3>'));
 const form=renderToStaticMarkup(createElement(AlbumView,{story:{...tale,characters:world,relations:[]},focus:{index:0,form:0}}));
 assert.ok(form.includes('Cuernos rojos.'),'opens at the chosen form');assert.ok(form.includes('Carta de personaje'));
 const place=renderToStaticMarkup(createElement(AlbumView,{story:{...tale,characters:world,relations:[]},focus:{index:1,form:-1}}));
 assert.ok(place.includes('Carta de la ficha'));assert.ok(place.includes('Descripción'));assert.ok(!place.includes('story-form-tabs'),'no form tabs without forms');
});


await test('daily achievements keep separate games and days and count a perfect only once',async()=>{
 const {achievementDays}=await mod('activity');
 const rows=achievementDays([ev('a',1,2,'achievements'),ev('a',0,4,'achievements'),ev('a',0,10,'perfect'),ev('b',0,1,'achievements'),ev('a',0,6,'achievements'),ev('a',0,42)]);
 assert.deepEqual(rows.map(r=>[r.event.game,r.gained,r.perfect]),[['a',10,true],['b',1,false],['a',2,false]]);
});

await test('home counts characters and excludes places in the same album',()=>{
 const story={...tale,characters:[{name:'Ada'},{name:'Isla',role:'place'}]};
 const html=renderToStaticMarkup(createElement(Spotlight,{data:spotlight([story],null,null,now),open(){}}));
 assert.match(html,/1 personaje/);
 assert.doesNotMatch(html,/2 personajes/);
});
await test('preferences tolerate damaged storage and restore missing widgets',async()=>{
 const {parsePrefs,defaults}=await mod('preferences');
 assert.deepEqual(parsePrefs('{'),defaults);
 assert.equal(parsePrefs('{"color":"menta"}').minimal,true);
 assert.equal(parsePrefs('{"minimal":false}').minimal,false);
 const p=parsePrefs(JSON.stringify({color:'bad',order:['badge','badge','other'],hidden:['feed','feed','bogus']}));
 assert.deepEqual(p.hidden,['feed']);assert.equal(p.color,defaults.color);
 assert.equal(p.order[0],'badge');assert.equal(p.order.length,defaults.order.length);
});
await test('assistant calculates progress and monthly words without counting perfect games or deleted words',async()=>{
 const {answer}=await mod('assistant');
 const source={entries:[1,9,10].map(n=>({kind:'game',id:String(n),platform:'Steam',title:'Game '+n,hours:n,achievements:{state:'verified',unlocked:n,total:10}})),anime:null,activity:null,writing:{log:[{delta:120,at:at(1)},{delta:-4,at:at(2)},{delta:22,at:at(35)}]}};
 assert.deepEqual(answer('close',source).links.map(x=>x.target.id),['9','1']);
 assert.equal(answer('games',source).links[0].target.id,'10');
 assert.match(answer('writing',source,now).text,/120 palabras/);
 assert.match(answer('anime',source).text,/no está disponible/);
 assert.match(answer('week',source).text,/no está disponible/);
 assert.match(answer('unknown',source).text,/No he identificado/);
});
await test('game calendar: leap day, local midnight, two games, no double count at 100%',async()=>{
 const {gameCalendar}=await mod('calendar');
 const stamp=new Date(2024,1,29,23,59).toISOString();
 const data=gameCalendar([ev('a',0,1.5,'playtime',{at:stamp}),ev('b',0,2,'playtime',{at:stamp}),ev('a',0,1,'achievements',{at:stamp}),ev('a',0,60,'perfect',{at:stamp}),ev('a',0,2,'achievements',{at:new Date(2024,2,1,0,1).toISOString()}),ev('a',0,7,'playtime',{at:new Date(2023,11,31).toISOString()})],2024,new Date(2024,2,2));
 assert.equal(data.months[1].hours,3.5);assert.equal(data.hours,3.5);assert.equal(data.unlocks,3);
 assert.equal(data.months[1].unlocks,1);assert.equal(data.days.get('2024-02-29').games.size,2);
 assert.equal(data.days.get('2024-02-29').games.get('a').perfect,true);
 assert.equal(data.grid.weeks.flat().filter(c=>c.inYear).length,366);
});
console.log(passed+' evolution tests passed.');
