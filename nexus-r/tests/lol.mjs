// Ruleta LoL: catálogo (Data Dragon + Meraki), campeón, build coherente/caos, runas, hechizos y equipos.
// Sin red: tests/fixtures/lol-catalog.json es el catálogo real del parche 16.23.1 (2/12/2026).
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const out='.sites-runtime/lol-test/';
for(const [n,f] of [['catalog','app/lol/catalog.ts'],['lol','app/lib/lol.ts'],['view','app/lol.tsx'],['draft','app/lol/draft.tsx'],['duel','app/lol/duel.tsx'],['skins','app/lol/skins.ts']])
 await build({entryPoints:[f],outfile:out+n+'.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',logLevel:'silent'});
const mod=n=>import(pathToFileURL(resolve(out+n+'.mjs')).href);
const C=await mod('catalog'),L=await mod('lol'),V=await mod('view');
const cat=JSON.parse(readFileSync('tests/fixtures/lol-catalog.json','utf8'));
let passed=0;async function test(name,fn){await fn();passed++;console.log('PASS '+name);}
const champ=id=>cat.champions.find(c=>c.id===id);
const has=(i,t)=>i.tags.includes(t);

await test('catalog: every champion with valid positions and classes; Summoner’s Rift legendaries, boots, runes and shards',()=>{
 assert.equal(cat.version,'16.23.1');assert.equal(cat.champions.length,173);assert.ok(cat.meraki);
 for(const c of cat.champions){assert.ok(c.positions.length&&c.positions.every(p=>C.POSITIONS.includes(p)),c.id);assert.ok(c.tags.every(t=>C.CLASSES.includes(t)),c.id);assert.ok(['AP','AD'].includes(c.damage));}
 assert.deepEqual(cat.champions.filter(c=>c.estimated).map(c=>c.id).sort(),['Locke','Zaahen'],'only the two champions Meraki does not have yet');
 assert.ok(cat.items.length>80&&cat.items.length<140);assert.ok(cat.items.every(i=>i.gold>=2200));
 assert.ok(cat.items.some(i=>i.name==='Sombrero mortal de Rabadon'));assert.ok(!cat.items.some(i=>/Poción|Guardián|Elixir/.test(i.name)));
 assert.equal(cat.boots.length,7);assert.ok(cat.boots.every(b=>has(b,'Boots')));
 assert.deepEqual(cat.trees.map(t=>t.key).sort(),['Domination','Inspiration','Precision','Resolve','Sorcery']);
 assert.equal(cat.shards.length,3);assert.ok(cat.spells.some(s=>s.id==='SummonerSmite')&&cat.spells.some(s=>s.id==='SummonerFlash'));
});

await test('catalog without Meraki: positions estimated by class, item classes from Data Dragon stats',()=>{
 const src={version:'1',champions:{Jinx:{id:'Jinx',key:'222',name:'Jinx',title:'t',tags:['Marksman'],info:{attack:9,magic:4}},Lux:{id:'Lux',key:'99',name:'Lux',title:'t',tags:['Mage','Support'],info:{attack:2,magic:9}}},
  items:{'3089':{name:'Rabadon',tags:['SpellDamage'],maps:{11:true},gold:{total:3500,purchasable:true}},'3031':{name:'Filo',tags:['Damage','CriticalStrike'],maps:{11:true},gold:{total:3400,purchasable:true}},
   '2003':{name:'Poción',tags:['Consumable'],maps:{11:true},gold:{total:50,purchasable:true}},'3020':{name:'Botas',tags:['Boots','MagicPenetration'],from:['1001'],maps:{11:true},gold:{total:1100,purchasable:true}},
   '3133':{name:'Componente',tags:['Damage'],into:['x'],maps:{11:true},gold:{total:1100,purchasable:true}},'447100':{name:'Arena',tags:['Damage'],maps:{11:true},gold:{total:3000,purchasable:true}}},
  trees:[],spells:{},meraki:null};
 const c=C.buildCatalog(src);
 assert.equal(c.meraki,false);
 assert.deepEqual(c.champions.map(x=>[x.id,x.positions,x.estimated,x.damage]),[['Jinx',['BOTTOM'],true,'AD'],['Lux',['MIDDLE','SUPPORT'],true,'AP']]);
 assert.deepEqual(c.items.map(i=>[i.name,i.classes]),[['Filo',['MARKSMAN']],['Rabadon',['MAGE']]]);
 assert.deepEqual(c.boots.map(b=>b.name),['Botas']);
 assert.equal(C.champIcon('16.23.1','Ahri'),'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/Ahri.png');
});

await test('champion: filters by position, class and «mi lista»; the last five do not repeat while others remain',()=>{
 const mid=L.championPool(cat,{position:'MIDDLE'});assert.ok(mid.length>40&&mid.every(c=>c.positions.includes('MIDDLE')));
 assert.ok(L.championPool(cat,{position:'BOTTOM',cls:'Marksman'}).every(c=>c.tags.includes('Marksman')));
 assert.deepEqual(L.championPool(cat,{pool:['Ahri','Jinx']}).map(c=>c.id).sort(),['Ahri','Jinx']);
 assert.deepEqual(L.championPool(cat,{pool:['Ahri','Jinx'],avoid:['Ahri']}).map(c=>c.id),['Jinx']);
 assert.equal(L.championPool(cat,{pool:['Ahri'],avoid:['Ahri']}).length,1,'never empty because of the history');
 assert.equal(L.pickChampion(cat,{pool:['NoExiste']},Math.random),null);
});

await test('coherent builds over every champion: right damage type, right boots, Smite in the jungle, valid runes',()=>{
 const rng=L.seeded(42);
 for(const c of cat.champions)for(const position of c.positions){
  const b=L.randomBuild(cat,c,{mode:'coherente',position},rng);
  const all=[b.boots,...b.items].filter(Boolean);
  assert.equal(all.length,6,c.id);assert.equal(new Set(all.map(i=>i.id)).size,6,c.id+' no duplicates');
  if(c.damage==='AP')assert.ok(b.items.every(i=>has(i,'SpellDamage')||(!has(i,'Damage')&&!has(i,'CriticalStrike'))),c.id+' AP: '+b.items.map(i=>i.name));
  else assert.ok(b.items.every(i=>!has(i,'SpellDamage')),c.id+' AD: '+b.items.map(i=>i.name));
  if(b.boots){
   if(has(b.boots,'MagicPenetration'))assert.equal(c.damage,'AP',c.id);
   if(has(b.boots,'AttackSpeed'))assert.ok(c.damage==='AD'&&(c.tags.includes('Marksman')||c.tags.includes('Fighter')),c.id);
  }
  assert.equal(b.spells.length,2);assert.equal(b.spells[0].id,'SummonerFlash');
  assert.equal(b.spells[1].id==='SummonerSmite',position==='JUNGLE',c.id+' '+position);
  assert.ok(b.primary.tree.slots[0].some(r=>r.id===b.primary.keystone.id));
  b.primary.runes.forEach((r,i)=>assert.ok(b.primary.tree.slots[i+1].some(x=>x.id===r.id)));
  assert.notEqual(b.secondary.tree.id,b.primary.tree.id);assert.equal(b.secondary.runes.length,2);
  const rows=b.secondary.runes.map(r=>b.secondary.tree.slots.findIndex(s=>s.some(x=>x.id===r.id)));
  assert.ok(rows.every(r=>r>=1)&&rows[0]!==rows[1],c.id+' secondary rows');
  b.shards.forEach((s,i)=>assert.ok(cat.shards[i].some(x=>x.id===s.id)));
  assert.deepEqual([...b.skills].sort(),['E','Q','W']);
 }
});

await test('Cassiopeia buys no boots: six legendaries; chaos mode mixes anything but stays valid',()=>{
 const b=L.randomBuild(cat,champ('Cassiopeia'),{mode:'coherente'},L.seeded(1));assert.equal(b.boots,null);assert.equal(b.items.length,6);
 const rng=L.seeded(9);let offType=0;
 for(let i=0;i<60;i++){const c=L.randomBuild(cat,champ('Jinx'),{mode:'caos',position:'BOTTOM'},rng);if(c.items.some(x=>has(x,'SpellDamage')))offType++;assert.equal(c.spells.length,2);assert.notEqual(c.spells[0].id,c.spells[1].id);}
 assert.ok(offType>0,'chaos really is chaos');
 assert.match(L.buildText(b,champ('Cassiopeia')),/^Cassiopeia \(Mid\) · build coherente\nObjetos: .+\nRunas: .+\nFragmentos: .+\nHechizos: Destello \+ .+\nHabilidades: R cuando se pueda, después [QWE] > [QWE] > [QWE]$/);
});

await test('same seed, same build (a spin can be repeated); different seeds differ',()=>{
 const a=L.randomBuild(cat,champ('Ahri'),{mode:'coherente'},L.seeded(5)),b=L.randomBuild(cat,champ('Ahri'),{mode:'coherente'},L.seeded(5)),c=L.randomBuild(cat,champ('Ahri'),{mode:'coherente'},L.seeded(6));
 assert.deepEqual(a,b);assert.notDeepEqual(a.items.map(i=>i.id),c.items.map(i=>i.id));
});

await test('teams 5 vs 5: a different position per team, no champion twice, the extra players sit out at random',()=>{
 assert.deepEqual(L.cleanPlayers(' Ana ,ana\nBea;  Carlos  Pérez \n\n'),['Ana','Bea','Carlos Pérez']);
 assert.equal(L.cleanPlayers(Array.from({length:14},(_,i)=>'P'+i).join('\n')).length,10);
 const twelve=Array.from({length:12},(_,i)=>'P'+i).join('\n');
 assert.equal(V.playersHint(twelve),'12 jugadores: en 5 vs 5 caben 10, así que 2 se quedan fuera, al azar. Posiciones: Top, Jungla, Mid, ADC, Support. Nadie repite campeón.');
 assert.match(V.playersHint('Ana'),/^1 jugador para 5 vs 5\. Un equipo tendrá uno menos\./);
 assert.equal(V.playersHint(''),'Escribe los nombres de los que juegan.');
 const rng=L.seeded(3);
 for(let k=0;k<30;k++){
  const t=L.randomTeams(cat,L.cleanPlayers('A\nB\nC\nD\nE\nF\nG\nH\nI\nJ'),{teams:2,mode:'coherente',builds:true},rng);
  assert.equal(t.blue.length,5);assert.equal(t.red.length,5);
  for(const team of [t.blue,t.red]){assert.equal(new Set(team.map(s=>s.position)).size,5);for(const s of team){assert.ok(s.champion.positions.includes(s.position),s.champion.id+' '+s.position);assert.equal(s.build.position,s.position);}}
  const ids=[...t.blue,...t.red].map(s=>s.champion.id);assert.equal(new Set(ids).size,10);
  assert.deepEqual([...t.blue,...t.red].map(s=>s.player).sort(),['A','B','C','D','E','F','G','H','I','J']);
 }
 const solo=L.randomTeams(cat,['A','B','C','D','E','F','G'],{teams:1,mode:'caos',builds:false},rng);
 assert.equal(solo.red.length,0);assert.equal(solo.blue.length,5);assert.equal(solo.bench.length,2);assert.equal(solo.blue[0].build,null);
 assert.deepEqual([...solo.blue.map(s=>s.player),...solo.bench].sort(),['A','B','C','D','E','F','G'],'nobody lost, nobody twice');
 const benched=new Set();for(let k=0;k<40;k++)for(const p of L.randomTeams(cat,L.cleanPlayers(twelve,30),{teams:2,mode:'caos',builds:false},rng).bench)benched.add(p);
 assert.ok(benched.size>4,'who sits out is random, not always the last ones written');
 const mine=L.randomTeams(cat,['A','B'],{teams:2,mode:'coherente',builds:false,pool:['Ahri','Jinx','Garen']},rng);
 assert.ok([...mine.blue,...mine.red].every(s=>['Ahri','Jinx','Garen'].includes(s.champion.id)),'«mi lista» is respected');
 assert.throws(()=>L.randomTeams(cat,[],{teams:2,mode:'caos',builds:false},rng),/al menos un jugador/);
});

await test('ARAM catalog: Marca and Claridad only there, no Smite or Teleport, three items not sold in the Abyss',()=>{
 assert.equal(cat.format,C.CATALOG_FORMAT);
 const only=(list,map)=>list.filter(x=>x.maps.length===1&&x.maps[0]===map).map(x=>x.id).sort();
 assert.deepEqual(only(cat.spells,'aram'),['SummonerMana','SummonerSnowball']);assert.deepEqual(only(cat.spells,'sr'),['SummonerSmite','SummonerTeleport']);
 assert.deepEqual(cat.items.filter(i=>!i.maps.includes('aram')).map(i=>i.name).sort(),['Quiebrabastiones','Soberbia','Ángel de la guarda']);
 assert.ok(cat.items.every(i=>i.maps.length)&&cat.boots.every(b=>b.maps.includes('aram')&&b.maps.includes('sr')));
 assert.equal(L.defaultMap(5),'sr');assert.equal(L.defaultMap(4),'aram');assert.equal(L.defaultMap(3),'aram');
});

await test('ARAM builds over every champion: no position, only Abyss items and spells, Flash plus an ARAM spell',()=>{
 const rng=L.seeded(77);const seconds=new Set();
 for(const c of cat.champions){
  const b=L.randomBuild(cat,c,{mode:'coherente',map:'aram',position:'JUNGLE'},rng);
  assert.equal(b.position,null,c.id);assert.equal(b.map,'aram');
  const all=[b.boots,...b.items].filter(Boolean);assert.equal(all.length,6);assert.ok(all.every(i=>i.maps.includes('aram')),c.id+': '+all.map(i=>i.name));
  assert.equal(b.spells[0].id,'SummonerFlash');assert.ok(b.spells[1].maps.includes('aram'),c.id);
  assert.ok(!['SummonerSmite','SummonerTeleport','SummonerMana'].includes(b.spells[1].id),c.id+' '+b.spells[1].id);seconds.add(b.spells[1].id);
  if(c.damage==='AD')assert.ok(b.items.every(i=>!has(i,'SpellDamage')),c.id);
  const chaos=L.randomBuild(cat,c,{mode:'caos',map:'aram'},rng);
  assert.ok(chaos.spells.every(s=>s.maps.includes('aram'))&&chaos.items.every(i=>i.maps.includes('aram')),c.id+' chaos');
 }
 assert.ok(seconds.has('SummonerSnowball')&&seconds.has('SummonerHeal'),'Marca for melee, Curar for ranged, among others');
 const snow=n=>{let k=0;const r=L.seeded(5);for(let i=0;i<200;i++)if(L.randomBuild(cat,champ(n),{mode:'coherente',map:'aram'},r).spells[1].id==='SummonerSnowball')k++;return k;};
 assert.ok(snow('Garen')>snow('Jinx'),'melee champions take Marca more often');
 assert.match(L.buildText(L.randomBuild(cat,champ('Garen'),{mode:'coherente',map:'aram'},rng),champ('Garen')),/^Garen \(ARAM\) · build coherente\n/);
 const sr=L.randomBuild(cat,champ('Garen'),{mode:'coherente'},rng);assert.equal(sr.map,'sr');assert.ok(sr.position);
});

await test('4 vs 4 and 3 vs 3 are ARAM by default: no positions, ARAM builds; 5 vs 5 stays on the Rift; the map can be forced',()=>{
 const rng=L.seeded(31),ten=L.cleanPlayers('A\nB\nC\nD\nE\nF\nG\nH\nI\nJ',30);
 for(const size of [4,3])for(let k=0;k<15;k++){
  const t=L.randomTeams(cat,ten,{teams:2,size,mode:'coherente',builds:true},rng);
  assert.equal(t.map,'aram');assert.equal(t.blue.length,size);assert.equal(t.red.length,size);assert.equal(t.bench.length,10-2*size);
  for(const s of [...t.blue,...t.red]){assert.equal(s.position,null);assert.equal(s.build.map,'aram');assert.equal(s.build.position,null);}
  assert.equal(new Set([...t.blue,...t.red].map(s=>s.champion.id)).size,2*size);
 }
 assert.equal(L.randomTeams(cat,ten,{teams:2,size:5,mode:'coherente',builds:false},rng).map,'sr');
 const aram5=L.randomTeams(cat,ten,{teams:2,size:5,map:'aram',mode:'coherente',builds:true},rng);
 assert.equal(aram5.map,'aram');assert.ok([...aram5.blue,...aram5.red].every(s=>s.position===null&&s.build.map==='aram'));assert.equal(new Set([...aram5.blue,...aram5.red].map(s=>s.champion.id)).size,10);
 assert.equal(V.playersHint('A\nB\nC\nD\nE\nF\nG',2,3,'aram'),'7 jugadores: en 3 vs 3 ARAM caben 6, así que 1 se queda fuera, al azar. ARAM: un solo carril, sin posiciones ni jungla. Nadie repite campeón.');
 assert.equal(V.playersHint('A\nB\nC\nD\nE\nF\nG\nH',2,4,'aram'),'8 jugadores para 4 vs 4 ARAM. ARAM: un solo carril, sin posiciones ni jungla. Nadie repite campeón.');
 assert.equal(L.teamLabel(2,3,'aram'),'3 vs 3 ARAM');assert.equal(L.teamLabel(2,5,'sr'),'5 vs 5');
 const b=L.randomBuild(cat,champ('Lux'),{mode:'coherente',map:'aram'},L.seeded(4));
 const html=renderToStaticMarkup(createElement(V.BuildView,{cat,build:b,champ:champ('Lux')}));
 assert.ok(html.includes('lol-chip aram')&&html.includes('>ARAM<'));
 const view=readFileSync('app/lol.tsx','utf8');
 assert.ok(view.includes('update({size:n,map:defaultMap(n)})'),'picking 4 vs 4 or 3 vs 3 switches to ARAM');assert.ok(view.includes('aria-label="Mapa"'));
});

await test('on the Rift by choice: 4 vs 4 without support, 3 vs 3 with Top, Jungla and Mid; one team of 3; odd numbers; unknown size falls back to 5',()=>{
 const rng=L.seeded(11);
 for(const [size,expected] of [[4,['BOTTOM','JUNGLE','MIDDLE','TOP']],[3,['JUNGLE','MIDDLE','TOP']]]){
  for(let k=0;k<20;k++){
   const t=L.randomTeams(cat,L.cleanPlayers('A\nB\nC\nD\nE\nF\nG\nH\nI\nJ',30),{teams:2,size,map:'sr',mode:'coherente',builds:true},rng);
   assert.equal(t.size,size);assert.equal(t.map,'sr');assert.equal(t.blue.length,size);assert.equal(t.red.length,size);assert.equal(t.bench.length,10-2*size);
   for(const team of [t.blue,t.red]){assert.deepEqual(team.map(s=>s.position).sort(),expected);for(const s of team){assert.ok(s.champion.positions.includes(s.position));assert.equal(s.build.position,s.position);}}
   assert.equal(new Set([...t.blue,...t.red].map(s=>s.champion.id)).size,2*size);
  }
 }
 assert.equal(V.playersHint('A\nB\nC\nD\nE\nF\nG\nH',2,4),'8 jugadores para 4 vs 4. Posiciones: Top, Jungla, Mid, ADC. Nadie repite campeón.');
 assert.equal(V.playersHint('A\nB\nC\nD\nE\nF\nG',2,3),'7 jugadores: en 3 vs 3 caben 6, así que 1 se queda fuera, al azar. Posiciones: Top, Jungla, Mid. Nadie repite campeón.');
 assert.match(V.playersHint('A\nB\nC\nD\nE',2,3),/^5 jugadores para 3 vs 3\. Un equipo tendrá uno menos\./);
 assert.match(V.playersHint('A\nB',1,3),/^2 jugadores para un equipo de 3\./);
 const odd=L.randomTeams(cat,['A','B','C','D','E'],{teams:2,size:3,mode:'coherente',builds:false},rng);
 assert.deepEqual([odd.blue.length,odd.red.length,odd.bench.length],[3,2,0]);
 const one=L.randomTeams(cat,['A','B','C','D'],{teams:1,size:3,mode:'coherente',builds:false},rng);
 assert.deepEqual([one.blue.length,one.red.length,one.bench.length],[3,0,1]);
 assert.equal(L.randomTeams(cat,['A'],{teams:2,size:7,mode:'caos',builds:false},rng).size,5);
 assert.equal(L.teamLabel(2,4),'4 vs 4');assert.equal(L.teamLabel(1,3),'un equipo de 3');
});

await test('build view: items, runes, shards, spells and skills, with Data Dragon images',()=>{
 const b=L.randomBuild(cat,champ('Ahri'),{mode:'coherente',position:'MIDDLE'},L.seeded(2));
 const html=renderToStaticMarkup(createElement(V.BuildView,{cat,build:b,champ:champ('Ahri')}));
 for(const t of ['Objetos','Fragmentos','Hechizos','Habilidades','Destello','Ahri'])assert.ok(html.includes(t),t);
 assert.equal(html.split('<img src="https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/').length-1,6,'six items (React 19 also adds preload links)');
 assert.ok(html.includes('https://ddragon.leagueoflegends.com/cdn/img/perk-images/'));
 const nx=readFileSync('app/nexus.tsx','utf8');
 for(const t of ["section==='lol'?<LolRoulette","s==='lol'","{id:'lol',label:'Ruleta LoL'"])assert.ok(nx.includes(t),t);
 assert.match(nx,/<WorldNav current=\{section\}/);
 const nav=readFileSync('app/world-nav.tsx','utf8');
 assert.deepEqual([...nav.matchAll(/\{id:'([^']+)',label:/g)].slice(0,4).map(x=>x[1]),['home','game','lol','anime']);
 assert.match(readFileSync('app/lol.tsx','utf8'),/no está respaldado por Riot Games/,'Riot’s fan-project notice');
});

await test('reroll one player: only that pick changes, same position, a champion nobody has and none already rejected',()=>{
 const rng=L.seeded(123),ten=L.cleanPlayers('A\nB\nC\nD\nE\nF\nG\nH\nI\nJ',30);
 let t=L.randomTeams(cat,ten,{teams:2,size:5,mode:'coherente',builds:true},rng);
 const snap=x=>JSON.stringify([x.blue,x.red].map(team=>team.map(s=>[s.player,s.position,s.champion.id])));
 for(let k=0;k<25;k++){
  const side=k%2?'red':'blue',i=k%5,before=t,old=before[side][i];
  t=L.rerollPlayer(cat,before,side,i,rng);
  const now=t[side][i];
  assert.notEqual(now.champion.id,old.champion.id);assert.equal(now.player,old.player);assert.equal(now.position,old.position);
  assert.ok(now.champion.positions.includes(now.position),'still fits the position');
  assert.ok(!old.seen.includes(now.champion.id),'never one this player already rejected');
  assert.deepEqual(now.seen,[...old.seen,now.champion.id]);
  assert.equal(now.build.champion,now.champion.id);assert.equal(now.build.position,now.position);
  assert.equal(new Set([...t.blue,...t.red].map(s=>s.champion.id)).size,10,'still no champion twice in the game');
  const others=x=>JSON.stringify([...x.blue,...x.red].filter(s=>s.player!==old.player));
  assert.equal(others(t),others(before),'everyone else untouched, builds included');
  assert.notEqual(snap(t),snap(before));assert.equal(snap(before),snap(before),'the previous state is not mutated');
 }
 assert.equal(L.rerollPlayer(cat,t,'blue',9,rng),t,'no such player: nothing changes');
});

await test('reroll in ARAM and with «mi lista»: ARAM build without position; the list is respected and cycles when exhausted',()=>{
 const rng=L.seeded(8);
 let a=L.randomTeams(cat,['A','B','C','D','E','F'],{teams:2,size:3,mode:'coherente',builds:true},rng);
 a=L.rerollPlayer(cat,a,'red',1,rng);
 assert.equal(a.map,'aram');assert.equal(a.red[1].position,null);assert.equal(a.red[1].build.map,'aram');assert.equal(a.red[1].seen.length,2);
 let m=L.randomTeams(cat,['A'],{teams:1,size:3,map:'aram',mode:'caos',builds:false,pool:['Ahri','Jinx','Garen']},rng);
 const got=[m.blue[0].champion.id];
 for(let k=0;k<2;k++){m=L.rerollPlayer(cat,m,'blue',0,rng);got.push(m.blue[0].champion.id);}
 assert.deepEqual([...got].sort(),['Ahri','Garen','Jinx'],'three rolls, the three champions of the list');assert.equal(m.blue[0].build,null);
 const last=m.blue[0].champion.id;m=L.rerollPlayer(cat,m,'blue',0,rng);
 assert.ok(['Ahri','Jinx','Garen'].includes(m.blue[0].champion.id)&&m.blue[0].champion.id!==last,'list exhausted: back to one of the list, never the same one');
 let two=L.randomTeams(cat,['A','B'],{teams:1,size:3,map:'aram',mode:'caos',builds:false,pool:['Ahri','Jinx']},rng);
 two=L.rerollPlayer(cat,two,'blue',0,rng);
 assert.ok(!['Ahri','Jinx'].includes(two.blue[0].champion.id),'the whole list is taken: any free champion, never the teammate’s');
 const view=readFileSync('app/lol.tsx','utf8');
 assert.ok(view.includes("aria-label={'Otro campeón para '+s.player}")&&view.includes('rerollPlayer(cat,teams,side,index,Math.random)'));
});

await test('preferred positions: granted, one per team; two who want the same go to opposite teams',()=>{
 const rng=L.seeded(2024),ten=L.cleanPlayers('Ana\nBea\nCarlos\nDani\nEva\nFran\nGus\nHugo\nIris\nJuan',30);
 const wishes={ana:'JUNGLE',bea:'JUNGLE',carlos:'TOP',dani:'SUPPORT'};
 const anaSides=new Set();
 for(let k=0;k<60;k++){
  const t=L.randomTeams(cat,ten,{teams:2,size:5,mode:'coherente',builds:true,wishes},rng);
  const find=p=>{for(const side of ['blue','red']){const s=t[side].find(x=>x.player===p);if(s)return {side,s};}};
  const ana=find('Ana'),bea=find('Bea');
  assert.equal(ana.s.position,'JUNGLE');assert.equal(bea.s.position,'JUNGLE');assert.notEqual(ana.side,bea.side,'opposite teams');
  assert.equal(find('Carlos').s.position,'TOP');assert.equal(find('Dani').s.position,'SUPPORT');
  for(const p of ['Ana','Bea','Carlos','Dani'])assert.equal(find(p).s.wished,true);
  assert.equal(find('Eva').s.wished,false);assert.deepEqual(t.denied,[]);
  for(const team of [t.blue,t.red]){assert.equal(team.length,5);assert.equal(new Set(team.map(s=>s.position)).size,5);for(const s of team){assert.ok(s.champion.positions.includes(s.position));assert.equal(s.build.position,s.position);}}
  assert.equal(new Set([...t.blue,...t.red].map(s=>s.champion.id)).size,10);
  anaSides.add(ana.side);
 }
 assert.equal(anaSides.size,2,'teams are still random');
 const t=L.randomTeams(cat,ten,{teams:2,size:5,mode:'coherente',builds:true,wishes},rng);
 const side=t.blue.some(s=>s.player==='Ana')?'blue':'red',i=t[side].findIndex(s=>s.player==='Ana');
 const r=L.rerollPlayer(cat,t,side,i,rng)[side][i];
 assert.equal(r.position,'JUNGLE');assert.equal(r.wished,true);assert.ok(r.champion.positions.includes('JUNGLE'),'a reroll keeps the chosen position');
});

await test('too many for one position: the extra ones are drawn at random and reported; names ignore case; odd teams stay balanced',()=>{
 const rng=L.seeded(77),ten=L.cleanPlayers('Ana\nBea\nCarlos\nDani\nEva\nFran\nGus\nHugo\nIris\nJuan',30);
 const wishes={ana:'MIDDLE',bea:'MIDDLE',carlos:'MIDDLE',dani:'MIDDLE'};const losers=new Set();
 for(let k=0;k<50;k++){
  const t=L.randomTeams(cat,ten,{teams:2,size:5,mode:'coherente',builds:false,wishes},rng);
  const all=[...t.blue,...t.red];
  assert.equal(all.filter(s=>s.position==='MIDDLE').length,2);assert.equal(all.filter(s=>s.wished).length,2);
  assert.equal(t.denied.length,2);assert.ok(t.denied.every(d=>d.position==='MIDDLE'&&wishes[d.player.toLowerCase()]));
  for(const d of t.denied){const s=all.find(x=>x.player===d.player);assert.ok(s.position&&s.position!=='MIDDLE'&&!s.wished);losers.add(d.player);}
  for(const team of [t.blue,t.red])assert.equal(new Set(team.map(s=>s.position)).size,5);
 }
 assert.equal(losers.size,4,'who loses the draw is random');
 const one=L.randomTeams(cat,['Ana','Bea','Carlos'],{teams:1,size:5,mode:'coherente',builds:false,wishes:{ana:'TOP',bea:'TOP'}},rng);
 assert.equal(one.blue.filter(s=>s.position==='TOP').length,1);assert.equal(one.denied.length,1);
 const cased=L.randomTeams(cat,['ANA','bea'],{teams:2,size:5,mode:'coherente',builds:false,wishes:{[L.wishKey(' Ana ')]:'SUPPORT'}},rng);
 assert.equal([...cased.blue,...cased.red].find(s=>s.player==='ANA').position,'SUPPORT');
 for(let k=0;k<30;k++){
  const odd=L.randomTeams(cat,['A','B','C','D','E','F','G'],{teams:2,size:5,mode:'coherente',builds:false,wishes:{a:'TOP',b:'TOP',c:'JUNGLE',d:'JUNGLE',e:'MIDDLE'}},rng);
  assert.deepEqual([odd.blue.length,odd.red.length].sort(),[3,4]);assert.deepEqual(odd.denied,[]);
  for(const team of [odd.blue,odd.red])assert.equal(new Set(team.map(s=>s.position)).size,team.length);
 }
 assert.deepEqual(L.wishWarnings(ten,wishes,2,5,'sr'),['4 quieren Mid y solo caben 2, uno por equipo: 2 se quedarán sin ella, al azar.']);
 assert.deepEqual(L.wishWarnings(['Ana','Bea'],{ana:'TOP',bea:'TOP'},1,5,'sr'),['2 quieren Top y solo cabe 1: uno se quedará sin ella, al azar.']);
 assert.deepEqual(L.wishWarnings(ten,{ana:'TOP',bea:'TOP'},2,5,'sr'),[]);
});

await test('wishes that do not exist in the format are ignored: support in a 4 vs 4 on the Rift, anything in ARAM',()=>{
 const rng=L.seeded(5),eight=['A','B','C','D','E','F','G','H'];
 const sr4=L.randomTeams(cat,eight,{teams:2,size:4,map:'sr',mode:'coherente',builds:false,wishes:{a:'SUPPORT',b:'TOP'}},rng);
 const all=[...sr4.blue,...sr4.red];
 assert.ok(all.every(s=>s.position!=='SUPPORT'));assert.equal(all.find(s=>s.player==='A').wished,false);assert.equal(all.find(s=>s.player==='B').position,'TOP');assert.deepEqual(sr4.denied,[]);
 const aram=L.randomTeams(cat,eight,{teams:2,size:4,mode:'coherente',builds:false,wishes:{a:'JUNGLE',b:'TOP'}},rng);
 assert.equal(aram.map,'aram');assert.ok([...aram.blue,...aram.red].every(s=>s.position===null&&!s.wished));assert.deepEqual(aram.denied,[]);
 assert.deepEqual(L.wishWarnings(eight,{a:'TOP',b:'TOP',c:'TOP'},2,4,'aram'),[]);
 const view=readFileSync('app/lol.tsx','utf8');
 assert.ok(view.includes("aria-label={'Posición de '+n}")&&view.includes('wishes:prefs.wishes')&&view.includes("prefs.map==='sr'&&names.length>0"));
});

await test('only teams: who plays with whom without champions; sizes, bench, positions and wishes like the full draw',()=>{
 const rng=L.seeded(909),twelve=L.cleanPlayers(Array.from({length:12},(_,i)=>'P'+i).join('\n'),30);
 const firstBlue=new Set();
 for(let k=0;k<40;k++){
  const s=L.randomSplit(twelve,{teams:2,size:5,wishes:{p0:'JUNGLE',p1:'JUNGLE'}},rng);
  assert.equal(s.map,'sr');assert.equal(s.blue.length,5);assert.equal(s.red.length,5);assert.equal(s.bench.length,2);
  assert.deepEqual([...s.blue,...s.red].map(x=>x.player).concat(s.bench).sort(),[...twelve].sort(),'everyone once');
  for(const team of [s.blue,s.red]){assert.equal(new Set(team.map(x=>x.position)).size,5);assert.ok(team.every(x=>!('champion' in x)));}
  const side=p=>s.blue.some(x=>x.player===p)?'blue':s.red.some(x=>x.player===p)?'red':'bench';
  if(side('P0')!=='bench'&&side('P1')!=='bench')assert.notEqual(side('P0'),side('P1'));
  firstBlue.add(s.blue[0].player);
 }
 assert.ok(firstBlue.size>5,'really random');
 const aram=L.randomSplit(['A','B','C','D','E','F','G'],{teams:2,size:3},rng);
 assert.equal(aram.map,'aram');assert.ok([...aram.blue,...aram.red].every(x=>x.position===null));assert.equal(aram.bench.length,1);
 const one=L.randomSplit(['A','B','C','D'],{teams:1,size:3},rng);assert.deepEqual([one.blue.length,one.red.length,one.bench.length],[3,0,1]);
 assert.throws(()=>L.randomSplit([],{teams:2},rng),/al menos un jugador/);
});

await test('the name wheel alternates teams; the text to paste; champions can be drawn later without moving anyone',()=>{
 const rng=L.seeded(31),s=L.randomSplit(['A','B','C','D','E','F','G'],{teams:2,size:5,map:'sr',wishes:{a:'TOP'}},rng);
 const order=L.revealOrder(s);
 assert.equal(order.length,7);assert.deepEqual(order.slice(0,4),[{side:'blue',index:0},{side:'red',index:0},{side:'blue',index:1},{side:'red',index:1}]);
 assert.equal(new Set(order.map(o=>o.side+o.index)).size,7,'each seat exactly once');
 const text=L.splitText(s).split('\n');
 assert.equal(text[0],'5 VS 5');assert.equal(text[2],'AZUL');assert.ok(text.includes('ROJO'));assert.ok(text.some(l=>l==='A (Top)'));
 assert.equal(L.splitText(L.randomSplit(['A','B','C','D'],{teams:2,size:3},rng)).split('\n')[0],'3 VS 3 ARAM');
 assert.match(L.splitText(L.randomSplit(['A','B','C','D'],{teams:1,size:3},rng)),/\n\nFUERA: [A-D]$/);
 const t=L.assignChampions(cat,s,{mode:'coherente',builds:true},rng);
 const seat=x=>[x.player,x.position,x.wished];
 assert.deepEqual(t.blue.map(seat),s.blue.map(seat));assert.deepEqual(t.red.map(seat),s.red.map(seat));assert.deepEqual(t.bench,s.bench);
 assert.equal(new Set([...t.blue,...t.red].map(x=>x.champion.id)).size,7);assert.ok([...t.blue,...t.red].every(x=>x.champion.positions.includes(x.position)&&x.build.position===x.position));
 const view=readFileSync('app/lol.tsx','utf8');
 for(const piece of ['aria-label="Qué se sortea"','Solo equipos','Saltar la ruleta','Sortear campeones para estos equipos','assignChampions(cat,split,'])assert.ok(view.includes(piece),piece);
});

await test('lobby shows occupied seats, overflow and single-team formats',async()=>{
 const {Roster}=await mod('draft');
 const render=(count,sides=2)=>renderToStaticMarkup(createElement(Roster,{count,size:5,sides}));
 assert.equal(render(7).match(/blue filled/g).length,4);
 assert.equal(render(7).match(/red filled/g).length,3);
 assert.match(render(12),/2 fuera del reparto/);
 assert.equal(render(12).match(/ filled/g).length,10);
 assert.doesNotMatch(render(4,1),/red filled/);
 assert.equal(render(4,1).match(/blue filled/g).length,4);
});
await test('champion presentation reveals alternate sides and keeps seats on a new draw',async()=>{
 const {Duel}=await mod('duel'),rng=L.seeded(44);
 const first=L.randomTeams(cat,['Alice','Bob','Caro','Daniel','Eli','Fede'],{teams:2,size:3,map:'aram',mode:'caos',builds:false},rng);
 const next=L.assignChampions(cat,first,first,rng);
 const seat=({player,position,wished})=>[player,position,wished];
 for(const side of ['blue','red'])assert.deepEqual(next[side].map(seat),first[side].map(seat));
 const render=shown=>renderToStaticMarkup(createElement(Duel,{split:next,shown,instant:false,reroll:()=>{},close:()=>{}}));
 const early=render(2);
 assert.ok(!early.includes('duel-portrait'));
 assert.ok(early.includes(C.champSplash(next.blue[0].champion.id)));
 assert.ok(early.includes(C.champSplash(next.red[0].champion.id)));
 assert.equal(early.match(/class="duel-champion"/g).length,2);
 assert.equal(early.match(/class="duel-player"/g).length,2);
 assert.equal(early.match(/class="duel-wait/g).length,4);
 assert.ok(!early.includes('duel-dice'));
 assert.equal(render(6).match(/class="duel-dice"/g).length,6);
});
await test('cinema intro, unavailable skin fallback and stable art for the same deal',async()=>{
 const {Duel}=await mod('duel'),{skinArt}=await mod('skins');
 const split=L.randomSplit(['A','B'],{teams:2},L.seeded(3));
 const intro=renderToStaticMarkup(createElement(Duel,{split,beat:3,shown:0,instant:false}));
 assert.match(intro,/duel-intro/);
 assert.doesNotMatch(intro,/duel-card/);
 const request=globalThis.fetch,image=globalThis.Image;
 let attempts=0;
 try{
  globalThis.fetch=async()=>Response.json({data:{Demo:{skins:[{num:0,name:'default'},{num:4,name:'A'},{num:32,name:'B'}]}}});
  globalThis.Image=class{set src(url){attempts++;if(attempts===1)this.onerror();else this.onload()}};
  const art=await skinArt('test','Demo',42);
  assert.match(art.url,/Demo_(4|32)\.jpg$/);
  assert.equal(art,await skinArt('test','Demo',42));
  assert.equal(attempts,2);
 }finally{globalThis.fetch=request;if(image)globalThis.Image=image;else delete globalThis.Image}
});
console.log(passed+' LoL tests passed.');
