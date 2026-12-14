// Películas: catálogo de Wikidata (lógica pura, sin red), modelo, cifras, nivel, insignias y marcado.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const files={catalog:'app/movies/catalog.ts',movies:'app/lib/movies.ts',model:'app/lib/model.ts',level:'app/lib/level.ts',badges:'app/lib/badges.ts',view:'app/movies.tsx',feed:'app/lib/feed.ts',spotlight:'app/lib/spotlight.ts',report:'app/lib/report.ts',recap:'app/lib/recap.ts',universe:'app/lib/universe.ts',missions:'app/lib/missions.ts',showcase:'app/home-showcase.tsx'};
for(const [name,file] of Object.entries(files))
 await build({entryPoints:[file],outfile:'.sites-runtime/movies/'+name+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=name=>import(pathToFileURL(resolve('.sites-runtime/movies/'+name+'.mjs')).href);
const C=await mod('catalog');
const M=await mod('movies');
const {entrySchema}=await mod('model');
const {nexusLevel}=await mod('level');
const {badges}=await mod('badges');
const {default:Movies}=await mod('view');
const {buildFeed,searchAll}=await mod('feed');
const {spotlight,pulse}=await mod('spotlight');
const {yearReport,reportYears}=await mod('report');
const {recapData}=await mod('recap');
const {galaxy,galaxyWorlds,worldColors}=await mod('universe');
const {movieMissionCard,movieMissionsCompleted,weeklyMissions}=await mod('missions');
const {Spotlight,PulseStrip}=await mod('showcase');
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}

const item=(id,value)=>({mainsnak:{datavalue:{value:typeof value==='string'?{id:value}:value}}});
const godfather={id:'Q47703',labels:{es:{value:'El padrino'}},claims:{P31:[item(1,'Q11424')],P577:[item(1,{time:'+1972-03-24T00:00:00Z'}),item(1,{time:'+1972-03-15T00:00:00Z'})],P2047:[item(1,{amount:'+175',unit:'http://www.wikidata.org/entity/Q7727'})],P57:[item(1,'Q56094')],P136:[item(1,'Q130232'),item(1,'Q7444356')],P161:[item(1,'Q36949'),item(1,'Q41163')],P495:[item(1,'Q30')]},sitelinks:{enwiki:{title:'The Godfather'},eswiki:{title:'El padrino (película)'}}};
const sequel={id:'Q184768',labels:{},claims:{P31:[item(1,'Q17123180')],P577:[item(1,{time:'+1974-12-12T00:00:00Z'})],P2047:[item(1,{amount:'+12120',unit:'http://www.wikidata.org/entity/Q11574'})],P57:[item(1,'Q56094')]},sitelinks:{enwiki:{title:'The Godfather Part II'},eswiki:{title:'El padrino II'}}};
const novel={id:'Q1139427',labels:{es:{value:'El padrino'}},claims:{P31:[item(1,'Q7725634')]},sitelinks:{}};
const search={search:[{id:'Q47703',description:'película estadounidense de 1972 dirigida por Francis Ford Coppola'},{id:'Q1139427',description:'novela de Mario Puzo'},{id:'Q184768',label:'El padrino II',description:'película de 1974 dirigida por Francis Ford Coppola'}]};
const entities={entities:{Q47703:godfather,Q184768:sequel,Q1139427:novel}};
const pages={query:{normalized:[{from:'The Godfather Part II',to:'The Godfather Part II'}],redirects:[{from:'The Godfather',to:'The Godfather (film)'}],pages:{1:{title:'The Godfather (film)',thumbnail:{source:'https://upload.wikimedia.org/wikipedia/en/1/1c/Godfather_ver1.jpg'}},2:{title:'The Godfather Part II'}}}};

await test('catalog search keeps films only, with Spanish titles, year, minutes and posters',()=>{
 const r=C.normalizeSearch(search,entities,pages);
 assert.deepEqual(r.map(m=>m.qid),['Q47703','Q184768'],'the novel is not a film');
 assert.equal(r[0].title,'El padrino');assert.equal(r[0].year,1972,'earliest publication date');assert.equal(r[0].minutes,175);
 assert.equal(r[0].poster,'https://upload.wikimedia.org/wikipedia/en/1/1c/Godfather_ver1.jpg','poster found through the redirect');
 assert.equal(r[0].original,'The Godfather','original title from the English Wikipedia');
 assert.equal(r[1].title,'El padrino II','no Spanish label: the Spanish Wikipedia title');
 assert.equal(r[1].minutes,202,'seconds are converted to minutes');assert.equal(r[1].poster,'');
 assert.equal(C.normalizeSearch({search:[]},{},null).length,0);
});
await test('durations in any unit, titles and safe posters',()=>{
 assert.equal(C.minutesOf({id:'Q1',claims:{P2047:[item(1,{amount:'+2.5',unit:'http://www.wikidata.org/entity/Q25235'})]}}),150);
 assert.equal(C.minutesOf({id:'Q1',claims:{}}),null);
 assert.equal(C.yearOf({id:'Q1',claims:{P577:[item(1,{time:'+0001-00-00T00:00:00Z'})]}}),null);
 assert.equal(C.cleanWikiTitle('Coco (2017 film)'),'Coco');assert.equal(C.cleanWikiTitle('El padrino (película)'),'El padrino');
 assert.equal(C.safePoster('https://upload.wikimedia.org/x.jpg'),'https://upload.wikimedia.org/x.jpg');
 assert.equal(C.safePoster('https://evil.example/x.jpg'),'');assert.equal(C.safePoster('http://upload.wikimedia.org/x.jpg'),'');
 assert.ok(C.isFilm({id:'Q9',claims:{P57:[item(1,'Q1')]}},'cortometraje de 1999'),'a film by description and director');
 assert.ok(!C.isFilm({id:'Q9',claims:{}},'película perdida'),'a description alone is not enough');
});
await test('catalog detail: director, cast, cleaned genres, country and synopsis',()=>{
 const labels={entities:{Q56094:{id:'Q56094',labels:{es:{value:'Francis Ford Coppola'}}},Q130232:{id:'Q130232',labels:{es:{value:'cine dramático'}}},Q7444356:{id:'Q7444356',labels:{es:{value:'cine de gánsteres'}}},Q36949:{id:'Q36949',labels:{en:{value:'Marlon Brando'}}},Q41163:{id:'Q41163',labels:{es:{value:'Al Pacino'}}},Q30:{id:'Q30',labels:{es:{value:'Estados Unidos'}}}}};
 assert.deepEqual(C.detailIds(godfather).sort(),['Q130232','Q30','Q36949','Q41163','Q56094','Q7444356'].sort());
 const d=C.normalizeDetail(godfather,labels,{extract:'El padrino es una película de 1972.',content_urls:{desktop:{page:'https://es.wikipedia.org/wiki/El_padrino_(pel%C3%ADcula)'}}},pages);
 assert.equal(d.director,'Francis Ford Coppola');assert.deepEqual(d.cast,['Marlon Brando','Al Pacino']);
 assert.deepEqual(d.genres,['Dramático','Gánsteres']);assert.equal(d.country,'Estados Unidos');
 assert.equal(d.synopsis,'El padrino es una película de 1972.');assert.match(d.wikipedia,/es\.wikipedia/);
 assert.equal(d.poster,'https://upload.wikimedia.org/wikipedia/en/1/1c/Godfather_ver1.jpg');
});
const detail={qid:'Q47703',title:'El padrino',original:'The Godfather',year:1972,minutes:175,description:'',poster:'https://upload.wikimedia.org/x.jpg',enwiki:'',eswiki:'',director:'Francis Ford Coppola',genres:['Drama','Gánsteres'],cast:['Marlon Brando'],country:'Estados Unidos',synopsis:'Una familia.',wikipedia:''};
const now=new Date(2026,10,29,12);
await test('a film from the catalog is a valid entry, seen today or on the watchlist',()=>{
 const seen=M.movieFromCatalog(detail,true,now),later=M.movieFromCatalog(detail,false,now);
 assert.ok(entrySchema.safeParse(seen).success,JSON.stringify(entrySchema.safeParse(seen).error?.issues));
 assert.equal(seen.status,'Completado');assert.deepEqual(seen.movie.watched,['2026-11-29']);assert.equal(seen.genre,'Drama, Gánsteres');
 assert.equal(later.status,'Pendiente');assert.deepEqual(later.movie.watched,[]);
 assert.match(seen.id,/^movie-Q47703-[a-z0-9]+$/);assert.notEqual(seen.id,later.id);
 assert.ok(!entrySchema.safeParse({...seen,movie:{...seen.movie,qid:'P31'}}).success,'bad Wikidata id');
 assert.ok(!entrySchema.safeParse({...seen,movie:{...seen.movie,watched:['ayer']}}).success,'bad viewing date');
 assert.ok(!entrySchema.safeParse({...seen,cover:'http://insecure.example/p.jpg'}).success,'covers are HTTPS');
 assert.ok(entrySchema.safeParse({...M.blankMovie(),title:'Mi película'}).success);
});
const m=(over)=>({...M.movieFromCatalog(detail,true,now),...over});
const archive=[
 m({id:'a',title:'El padrino',rating:9.5,movie:{...M.movieFromCatalog(detail,true,now).movie,watched:['2026-01-02','2026-11-01'],favorite:true}}),
 m({id:'b',title:'Coco',rating:8,movie:{...M.movieFromCatalog(detail,true,now).movie,qid:'Q5815826',year:2017,minutes:109,director:'Lee Unkrich',cast:['Anthony Gonzalez'],watched:['2026-11-20']}}),
 m({id:'c',title:'Dune',status:'Pendiente',movie:{...M.movieFromCatalog(detail,false,now).movie,qid:'Q1',year:2021,minutes:155,director:'Denis Villeneuve',cast:[],watched:[]}}),
 m({id:'d',title:'Amélie',status:'Completado',rating:0,movie:{...M.movieFromCatalog(detail,false,now).movie,qid:'Q2',year:2001,minutes:120,director:'Jean-Pierre Jeunet',cast:[],watched:[]}}),
];
await test('stats: seen, watchlist, viewings, hours and average rating',()=>{
 const s=M.movieStats(archive);
 assert.deepEqual({seen:s.seen,pending:s.pending,viewings:s.viewings,favorites:s.favorites},{seen:3,pending:1,viewings:4,favorites:1});
 assert.equal(s.hours,Math.round((175*2+109+120)/6)/10,'rewatches count; a film marked seen without dates counts once');
 assert.equal(s.average,8.8,'only rated films');
 assert.equal(M.movieStats([]).average,null);
});
await test('filters, search by director or actor, and every sort',()=>{
 assert.deepEqual(M.filterMovies(archive,'Por ver','').map(e=>e.id),['c']);
 assert.deepEqual(M.filterMovies(archive,'Favoritas','').map(e=>e.id),['a']);
 assert.deepEqual(M.filterMovies(archive,'Todas','villeneuve').map(e=>e.id),['c']);
 assert.deepEqual(M.filterMovies(archive,'Vistas','gonzalez').map(e=>e.id),['b']);
 assert.deepEqual(M.sortMovies(archive,'title').map(e=>e.title),['Amélie','Coco','Dune','El padrino']);
 assert.deepEqual(M.sortMovies(archive,'year').map(e=>e.id),['c','b','d','a']);
 assert.deepEqual(M.sortMovies(archive,'rating').map(e=>e.id),['a','b','d','c']);
 assert.deepEqual(M.sortMovies(archive,'recent',['d','c','b','a']).map(e=>e.id),['b','a','d','c'],'last viewing first, then the newest cards');
 assert.deepEqual(M.sortMovies(archive,'added',['d','c','b','a']).map(e=>e.id),['d','c','b','a']);
 assert.equal(M.inArchive(archive,'Q5815826').id,'b');assert.equal(M.inArchive(archive,'Q9'),null);
 assert.equal(M.runtime(175),'2 h 55 min');assert.equal(M.runtime(120),'2 h');assert.equal(M.runtime(45),'45 min');assert.equal(M.runtime(null),'');
});
await test('level and badges: films add XP and Cinéfilo; nothing changes without films',()=>{
 const none=nexusLevel([],null,[],0,null),withFilms=nexusLevel(archive,null,[],0,null);
 assert.equal(withFilms.xp-none.xp,4*40);
 assert.equal(withFilms.sources.find(s=>s.id==='movies').count,4);
 assert.ok(!badges([],null,null).some(b=>b.id==='cinephile'));
 const c=badges(archive,null,null).find(b=>b.id==='cinephile');
 assert.equal(c.value,3);assert.equal(c.tier,-1);assert.equal(c.next,5);assert.equal(c.world,'movie');
});
await test('Películas renders stats, filters and posters; empty state invites the first film',()=>{
 const html=renderToStaticMarkup(createElement(Movies,{movies:archive,order:archive.map(e=>e.id),signedIn:true,saved:()=>{},removed:()=>{}}));
 for(const t of ['Películas','AÑADIR PELÍCULA','películas vistas','por ver','horas de cine','nota media','Favoritas','POR VER','2 VECES','4 PELÍCULAS'])assert.ok(html.includes(t),'falta: '+t);
 assert.equal((html.match(/class="movie-card/g)||[]).length,4);
 assert.match(html,/aria-label="Dune \(2021\), por ver"/);
 const empty=renderToStaticMarkup(createElement(Movies,{movies:[],order:[],signedIn:true,saved:()=>{},removed:()=>{}}));
 assert.match(empty,/Tu cine empieza aquí/);assert.match(empty,/AÑADIR MI PRIMERA PELÍCULA/);
 assert.match(renderToStaticMarkup(createElement(Movies,{movies:[],order:[],signedIn:false,saved:()=>{},removed:()=>{}})),/signin-with-chatgpt/);
});

await test('global search finds films by title, original title, director and actor',()=>{
 const hits=searchAll('coppola',archive,null);
 assert.deepEqual(hits.map(h=>[h.world,h.title]),[['movie','El padrino']]);
 assert.match(hits[0].subtitle,/1972 · Francis Ford Coppola · 9,5 \/ 10/);assert.deepEqual(hits[0].target,{kind:'movie',id:'a'});
 assert.equal(searchAll('anthony',archive,null)[0].title,'Coco');
 assert.ok(searchAll('dune',archive,null)[0].subtitle.endsWith('Por ver'));
});
await test('Archivo activity: one item per viewing, rewatches marked, newest first',()=>{
 const feed=buildFeed(null,null,12,[],archive);
 assert.deepEqual(feed.map(i=>[i.title,i.detail.split(' · ')[0]]),[['Coco','Vista'],['El padrino','Vuelta a ver (2.ª vez)'],['El padrino','Vista']]);
 assert.equal(feed[0].world,'movie');assert.deepEqual(feed[0].target,{kind:'movie',id:'b'});
 assert.equal(new Date(feed[0].at).getDate(),20);
 assert.equal(buildFeed(null,null,12,[]).length,0,'without films nothing changes');
});
await test('Ahora mismo and the home numbers: last film seen, or the watchlist',()=>{
 const sp=spotlight(archive,null,null,now);
 assert.equal(sp.movie.entry.id,'b');assert.equal(sp.movie.seen,true);assert.equal(sp.movie.last,'2026-11-20');
 assert.equal(spotlight([archive[2]],null,null,now).movie.seen,false,'only the watchlist');
 assert.equal(spotlight([],null,null,now).movie,null);
 const p=pulse(archive,null);assert.equal(p.movies,3);assert.equal(p.hasMovies,true);assert.equal(pulse([],null).hasMovies,false);
 const html=renderToStaticMarkup(createElement(Spotlight,{data:sp,open(){}}));
 assert.match(html,/spotlight-grid with-movie/);assert.match(html,/TU ÚLTIMA PELÍCULA/);assert.match(html,/8 \/ 10/);
 assert.match(renderToStaticMarkup(createElement(PulseStrip,{data:p})),/pulse-strip with-movies.*Películas/);
 assert.doesNotMatch(renderToStaticMarkup(createElement(PulseStrip,{data:pulse([],null)})),/with-movies|Películas/);
});
await test('yearly report: films, viewings, hours, months, best rated, genres and years',()=>{
 const r=yearReport(2026,archive,null,null);
 assert.equal(r.movies.films,2);assert.equal(r.movies.viewings,3);assert.equal(r.movies.hours,Math.round((175*2+109)/6)/10);
 assert.equal(r.movies.months[0],1);assert.equal(r.movies.months[10],2);
 assert.deepEqual(r.movies.topRated.map(e=>e.id),['a','b']);assert.deepEqual(r.movies.genres[0],['Drama',2]);
 assert.equal(r.totals.movies,3);assert.equal(r.totals.watchlist,1);
 assert.equal(r.daysPerMonth[10],2,'viewing days count as active days');
 assert.equal(yearReport(2025,archive,null,null).movies.viewings,0);
 const old=m({id:'z',movie:{...archive[0].movie,watched:['2019-05-01']}});
 assert.ok(reportYears(null,null,now,null,[old]).includes(2019));
});
await test('Recap: lifetime films, hours, this year and the best-rated film',()=>{
 const list=badges(archive,null,null),level=nexusLevel(archive,null,list,0,null);
 const r=recapData(2026,archive,null,null,list,level).movies;
 assert.deepEqual({seen:r.seen,viewings:r.viewings,year:r.year,yearViewings:r.yearViewings},{seen:3,viewings:4,year:2,yearViewings:3});
 assert.equal(r.best.title,'El padrino');assert.equal(r.best.times,2);
 assert.equal(recapData(2026,[],null,null,[],nexusLevel([],null,[],0,null)).movies.best,null);
});
await test('galaxy: a fourth arm for films only when there are films; three arms stay exactly as before',()=>{
 const story={...M.blankMovie(),id:'s1',kind:'story',title:'Mi historia',movie:undefined,characters:[{name:'Ana',description:'',image:''}]};
 const before=galaxy([story],null),after=galaxy([story,...archive],null);
 assert.deepEqual(galaxyWorlds(before),['game','anime','story']);assert.deepEqual(galaxyWorlds(after),['game','anime','story','movie']);
 assert.equal(after.filter(s=>s.world==='movie').length,4);
 const fav=after.find(s=>s.id==='a');assert.equal(fav.perfect,true,'favourites shine');assert.match(fav.detail,/9,5 \/ 10/);
 assert.equal(worldColors.movie,'#8a4ff7');
 assert.deepEqual(galaxy([story],null),before,'stable positions');
});
await test('weekly film mission: only after a first viewing, fixed target, rewatches count, completed weeks',()=>{
 assert.equal(movieMissionCard(now,[]),null);
 const first=[m({id:'x',movie:{...archive[0].movie,watched:['2026-11-27']}})];
 assert.equal(movieMissionCard(now,first),null,'the week of the first viewing has no film mission');
 const card=movieMissionCard(now,archive);
 assert.ok([1,2,3].includes(card.target));assert.equal(card.kind,'movies');assert.equal(card.world,'movie');assert.equal(card.xp,300);
 assert.equal(card.progress,0,'nothing seen from Mon 23 to Sun 29 Nov');
 const busy=[...archive,m({id:'y',movie:{...archive[0].movie,watched:['2026-11-24','2026-11-25','2026-11-26']}})];
 const c2=movieMissionCard(now,busy);assert.equal(c2.progress,3);assert.equal(c2.done,true);
 assert.equal(movieMissionCard(new Date(2026,10,23,9),busy).target,c2.target,'same target all week');
 assert.ok(movieMissionsCompleted(now,busy)>=1);assert.equal(movieMissionsCompleted(now,[]),0);
 const src={games:[],anime:null,activity:{games:[],stories:[]},entries:archive,writing:[]};
 assert.ok(!weeklyMissions(now,src).some(x=>x.kind==='movies'),'never in the usual three');
});

console.log(passed+' movie tests passed.');
