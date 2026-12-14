'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Bot,Dices,Swords,Users,Hammer,Copy,Check,ListChecks,X,Search,LoaderCircle,RefreshCw,Shuffle} from 'lucide-react';
import {POSITIONS,CLASSES,MAPS,positionLabel,classLabel,mapLabel,type GameMap,champIcon,champSplash,itemIcon,runeIcon,spellIcon,type Catalog,type Champion,type Position,type ChampClass} from './lol/catalog';
import {championPool,randomBuild,randomTeams,randomSplit,assignChampions,revealOrder,splitText,type Split,rerollPlayer,wishWarnings,wishKey,type Wishes,type TeamSide,buildText,cleanPlayers,TEAM_SIZES,TEAM_POSITIONS,teamLabel,defaultMap,type Build,type Mode,type Teams,type TeamSize} from './lib/lol';
import {spinSequence,spinDelays} from './lib/roulette';
import {sfx} from './lib/sound';
import {confetti} from './lib/confetti';
import NexusBot from './lol-bot';

/**
 * Ruleta LoL (/?s=lol): campeón al azar (con filtros y «mi lista»), build al azar (objetos, runas,
 * hechizos y orden de habilidades) y equipos para partidas personalizadas con amigos.
 * Datos: Data Dragon de Riot (+ posiciones de Meraki Analytics) a través de /api/lol/catalog.
 * Preferencias en localStorage `nexus-lol` (de este aparato).
 * La cuarta pestaña (`&t=bot`) es Nexus-R, el bot de Discord (app/lol-bot.tsx): no necesita el catálogo ni la sesión.
 */
type Tab='champ'|'build'|'teams'|'bot';
type Prefs={pool:string[];recent:string[];players:string;mode:Mode;teams:1|2;size:TeamSize;map:GameMap;buildMap:GameMap;builds:boolean;usePool:boolean;wishes:Wishes;only:boolean};
const PREFS='nexus-lol';
const defaults:Prefs={pool:[],recent:[],players:'',mode:'coherente',teams:2,size:5,map:'sr',buildMap:'sr',builds:true,usePool:false,wishes:{},only:false};
const MAX_NAMES=30;
function loadPrefs():Prefs{try{const saved=JSON.parse(localStorage.getItem(PREFS)||'{}') as Partial<Prefs>,p={...defaults,...saved};return saved.map?p:{...p,map:defaultMap(p.size)};}catch{return defaults;}}
const reduceMotion=()=>typeof window!=='undefined'&&!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Cuántos juegan, cuántos caben en el formato elegido y qué se reparte (posiciones en la Grieta; en ARAM, solo campeón). */
export function playersHint(text:string,teams:1|2=2,size:TeamSize=5,map:GameMap='sr'){
 const n=cleanPlayers(text,MAX_NAMES).length,cap=teams*size,label=teamLabel(teams,size,map);
 if(!n)return 'Escribe los nombres de los que juegan.';
 const who=n===1?'1 jugador':n+' jugadores';
 const fit=n>cap?`${who}: en ${label} caben ${cap}, así que ${n-cap===1?'1 se queda fuera':(n-cap)+' se quedan fuera'}, al azar.`
  :`${who} para ${label}.`+(teams===2&&n%2===1?' Un equipo tendrá uno menos.':'');
 return fit+(map==='aram'?' ARAM: un solo carril, sin posiciones ni jungla.':' Posiciones: '+TEAM_POSITIONS[size].map(p=>positionLabel[p]).join(', ')+'.')+' Nadie repite campeón.';
}

export function ChampFace({cat,c,big}:{cat:Catalog;c:Champion;big?:boolean}){
 return <span className={'lol-face'+(big?' big':'')}><img src={champIcon(cat.version,c.id)} alt="" width={big?120:48} height={big?120:48}/><span><b>{c.name}</b><small>{c.title}</small></span></span>;
}

export function BuildView({cat,build,champ}:{cat:Catalog;build:Build;champ:Champion}){
 const [copied,setCopied]=useState(false);
 async function copy(){try{await navigator.clipboard.writeText(buildText(build,champ));setCopied(true);window.setTimeout(()=>setCopied(false),1800);}catch{/* sin portapapeles */}}
 const items=[build.boots,...build.items].filter((i):i is NonNullable<typeof i>=>!!i);
 return <div className="lol-build" key={build.champion+build.items.map(i=>i.id).join()}>
  <div className="lol-build-head"><ChampFace cat={cat} c={champ}/><span className={'lol-chip'+(build.position?'':' aram')}>{build.position?positionLabel[build.position]:mapLabel[build.map]}</span><span className={'lol-chip '+build.mode}>{build.mode==='caos'?'Caos':'Coherente'}</span>
   <button className="outline" onClick={()=>void copy()}>{copied?<Check size={14}/>:<Copy size={14}/>} {copied?'Copiada':'Copiar'}</button></div>
  <h4>Objetos</h4>
  <ol className="lol-items">{items.map((i,n)=><li key={i.id} style={{['--d' as string]:n*70+'ms'}}><img src={itemIcon(cat.version,i.id)} alt="" width={56} height={56}/><span>{i.name}</span></li>)}</ol>
  {!build.boots&&<p className="hint">{champ.name} no puede comprar botas: seis objetos.</p>}
  <div className="lol-runes">
   <div><h4><img src={runeIcon(build.primary.tree.icon)} alt="" width={22} height={22}/> {build.primary.tree.name}</h4>
    <ul><li className="keystone"><img src={runeIcon(build.primary.keystone.icon)} alt="" width={52} height={52}/><span>{build.primary.keystone.name}</span></li>
     {build.primary.runes.map(r=><li key={r.id}><img src={runeIcon(r.icon)} alt="" width={34} height={34}/><span>{r.name}</span></li>)}</ul></div>
   <div><h4><img src={runeIcon(build.secondary.tree.icon)} alt="" width={22} height={22}/> {build.secondary.tree.name}</h4>
    <ul>{build.secondary.runes.map(r=><li key={r.id}><img src={runeIcon(r.icon)} alt="" width={34} height={34}/><span>{r.name}</span></li>)}</ul>
    <h4>Fragmentos</h4><ul className="lol-shards">{build.shards.map((r,i)=><li key={i}><img src={runeIcon(r.icon)} alt="" width={24} height={24}/><span>{r.name}</span></li>)}</ul></div>
   <div><h4>Hechizos</h4><ul>{build.spells.map(s=><li key={s.id}><img src={spellIcon(cat.version,s.id)} alt="" width={40} height={40}/><span>{s.name}</span></li>)}</ul>
    <h4>Habilidades</h4><p className="lol-skills"><b>R</b> cuando se pueda, después {build.skills.map((k,i)=><span key={k}>{i>0&&' › '}<b>{k}</b></span>)}</p></div>
  </div>
 </div>;
}

function PoolEditor({cat,pool,save,close}:{cat:Catalog;pool:string[];save:(p:string[])=>void;close:()=>void}){
 const [q,setQ]=useState(''),[sel,setSel]=useState(()=>new Set(pool));
 const list=cat.champions.filter(c=>!q||c.name.toLowerCase().includes(q.toLowerCase()));
 const toggle=(id:string)=>setSel(old=>{const n=new Set(old);if(n.has(id))n.delete(id);else n.add(id);return n;});
 return <div className="overlay"><section className="modal lol-pool" role="dialog" aria-modal="true" aria-labelledby="lol-pool-title">
  <button className="close" aria-label="Cerrar" onClick={close}><X/></button>
  <div className="eyebrow">RULETA LOL</div><h2 id="lol-pool-title">Mi lista<span className="red">.</span></h2>
  <p>Marca los campeones que tienes o que quieres jugar. Con «Solo mi lista», la ruleta y los equipos solo eligen entre ellos.</p>
  <div className="lol-pool-tools"><label className="search"><Search size={15}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Buscar campeón" aria-label="Buscar campeón"/></label>
   <button className="outline" onClick={()=>setSel(new Set(cat.champions.map(c=>c.id)))}>Todos</button><button className="outline" onClick={()=>setSel(new Set())}>Ninguno</button><span className="hint">{sel.size} de {cat.champions.length}</span></div>
  <div className="lol-pool-grid">{list.map(c=><button key={c.id} className={sel.has(c.id)?'on':''} aria-pressed={sel.has(c.id)} onClick={()=>toggle(c.id)} title={c.name}><img src={champIcon(cat.version,c.id)} alt="" loading="lazy" width={56} height={56}/><span>{c.name}</span></button>)}</div>
  <div className="save-bar"><span>{sel.size?'Se guarda en este aparato.':'Sin campeones marcados, la ruleta usa todos.'}</span><button className="primary" onClick={()=>{save([...sel]);close();}}><Check size={16}/> GUARDAR MI LISTA</button></div>
 </section></div>;
}

export default function LolRoulette({signedIn,start}:{signedIn:boolean;start?:'bot'|null}){
 const [cat,setCat]=useState<Catalog|null>(null),[error,setError]=useState(''),[tab,setTab]=useState<Tab>(start==='bot'?'bot':'champ');
 const [prefs,setPrefs]=useState<Prefs>(defaults),[poolOpen,setPoolOpen]=useState(false);
 const [position,setPosition]=useState<Position|null>(null),[cls,setCls]=useState<ChampClass|null>(null);
 const [face,setFace]=useState<Champion|null>(null),[spinning,setSpinning]=useState(false),[landed,setLanded]=useState(false);
 const [buildChamp,setBuildChamp]=useState(''),[buildPos,setBuildPos]=useState<Position|''>(''),[build,setBuild]=useState<Build|null>(null);
 const [teams,setTeams]=useState<Teams|null>(null),[teamsError,setTeamsError]=useState(''),[open,setOpen]=useState<string|null>(null),[copiedTeams,setCopiedTeams]=useState(false);
 const timers=useRef<number[]>([]),splitTimers=useRef<number[]>([]);
 // Solo equipos: el sorteo sin campeones y cuántos nombres ha sacado ya la ruleta.
 const [split,setSplit]=useState<Split|null>(null),[shown,setShown]=useState(0),[reelName,setReelName]=useState<string|null>(null);
 function load(){void fetch('/api/lol/catalog',{cache:'no-store'}).then(async r=>{const d=await r.json() as Catalog&{error?:string};if(!r.ok)throw new Error(d.error||'No se pudo cargar el catálogo.');setCat(d);}).catch(e=>setError((e as Error).message));}
 useEffect(()=>{if(signedIn)load();},[signedIn]);
 useEffect(()=>{const p=loadPrefs();window.setTimeout(()=>setPrefs(p),0);return()=>{timers.current.forEach(clearTimeout);splitTimers.current.forEach(clearTimeout);};},[]);
 function update(p:Partial<Prefs>){setPrefs(old=>{const next={...old,...p};try{localStorage.setItem(PREFS,JSON.stringify(next));}catch{/* modo privado */}return next;});}
 const pool=useMemo(()=>cat?championPool(cat,{position,cls,pool:prefs.usePool?prefs.pool:null}):[],[cat,position,cls,prefs.usePool,prefs.pool]);
 const byId=useMemo(()=>new Map(cat?.champions.map(c=>[c.id,c])||[]),[cat]);

 function spin(){
  if(!cat||!pool.length)return;
  timers.current.forEach(clearTimeout);timers.current=[];
  // Los últimos cinco que salieron no repiten (si quedan otros).
  const fresh=championPool(cat,{position,cls,pool:prefs.usePool?prefs.pool:null,avoid:prefs.recent});
  const final=fresh[Math.floor(Math.random()*fresh.length)];
  const reduce=reduceMotion(),faces=reduce?[final]:[...spinSequence(pool,20),final],delays=spinDelays(faces.length);
  for(const f of new Set(faces)){const img=new Image();img.src=champIcon(cat.version,f.id);}
  { const img=new Image();img.src=champSplash(final.id); }
  setSpinning(true);setLanded(false);
  let t=0;
  faces.forEach((f,i)=>{t+=reduce?0:delays[i];timers.current.push(window.setTimeout(()=>{setFace(f);if(i<faces.length-1){sfx.tick();return;}
   setSpinning(false);setLanded(true);sfx.land();update({recent:[final.id,...prefs.recent.filter(x=>x!==final.id)].slice(0,5)});
   const r=document.querySelector('.lol-reel')?.getBoundingClientRect();if(r&&!reduce)confetti({x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight,colors:['#c89b3c','#0ac8b9','#f0e6d2','#ff304a']});},t));});
 }
 function rollBuild(champId=buildChamp,pos=buildPos){
  if(!cat)return;
  const c=byId.get(champId)||cat.champions[Math.floor(Math.random()*cat.champions.length)];
  setBuildChamp(c.id);setBuild(randomBuild(cat,c,{mode:prefs.mode,position:pos||null,map:prefs.buildMap},Math.random));sfx.land();
 }
 function makeTeams(){
  if(!cat)return;
  setTeamsError('');setOpen(null);
  try{setTeams(randomTeams(cat,cleanPlayers(prefs.players,MAX_NAMES),{teams:prefs.teams,size:prefs.size,map:prefs.map,wishes:prefs.wishes,mode:prefs.mode,builds:prefs.builds,pool:prefs.usePool?prefs.pool:null},Math.random));sfx.land();bringIntoView('.lol-teams');}
  catch(e){setTeamsError((e as Error).message);setTeams(null);}
 }
 /** Baja hasta el resultado: con muchos jugadores el formulario lo deja fuera de la pantalla. */
 function bringIntoView(selector:string){window.setTimeout(()=>document.querySelector(selector)?.scrollIntoView({behavior:reduceMotion()?'auto':'smooth',block:'nearest'}),60);}
 function stopSplit(){splitTimers.current.forEach(clearTimeout);splitTimers.current=[];}
 function makeSplit(){
  setTeamsError('');stopSplit();
  let sp:Split;
  try{sp=randomSplit(cleanPlayers(prefs.players,MAX_NAMES),{teams:prefs.teams,size:prefs.size,map:prefs.map,wishes:prefs.wishes},Math.random);}
  catch(e){setTeamsError((e as Error).message);setSplit(null);return;}
  const order=revealOrder(sp),total=order.length;
  setSplit(sp);setReelName(null);bringIntoView('.lol-split-result');
  if(reduceMotion()){setShown(total);sfx.land();return;}
  setShown(0);
  // La ruleta saca un nombre cada vez: gira entre los que quedan, se para en uno y lo manda a su equipo.
  let t=0;
  order.forEach((o,k)=>{
   const left=order.slice(k).map(x=>sp[x.side][x.index].player);
   for(const face of left.length>1?spinSequence(left,4):[]){t+=65;splitTimers.current.push(window.setTimeout(()=>{setReelName(face);sfx.tick();},t));}
   t+=180;
   splitTimers.current.push(window.setTimeout(()=>{
    setReelName(sp[o.side][o.index].player);setShown(k+1);
    if(k<total-1){sfx.click();return;}
    sfx.land();const r=document.querySelector('.lol-name-reel')?.getBoundingClientRect();
    if(r)confetti({x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight,colors:['#3c7bd6','#d6453c','#c89b3c','#f0e6d2']});
   },t));
   t+=200;
  });
 }
 function skipSplit(){if(!split)return;stopSplit();setShown(revealOrder(split).length);sfx.land();}
 function championsForSplit(){
  if(!cat||!split)return;
  stopSplit();setOpen(null);
  setTeams(assignChampions(cat,split,{mode:prefs.mode,builds:prefs.builds,pool:prefs.usePool?prefs.pool:null},Math.random));
  setSplit(null);update({only:false});sfx.land();bringIntoView('.lol-teams');
 }
 async function copySplit(){
  if(!split)return;
  try{await navigator.clipboard.writeText(splitText(split));setCopiedTeams(true);window.setTimeout(()=>setCopiedTeams(false),1800);}catch{/* sin portapapeles */}
 }
 function setWish(player:string,position:Position|''){
  const next={...prefs.wishes};
  if(position)next[wishKey(player)]=position;else delete next[wishKey(player)];
  update({wishes:next});
 }
 function reroll(side:TeamSide,index:number){
  if(!cat||!teams)return;
  setTeams(rerollPlayer(cat,teams,side,index,Math.random));sfx.tick();
 }
 async function copyTeams(){
  if(!teams)return;
  const line=(t:Teams['blue'][number])=>`${t.player}: ${t.champion.name}${t.position?' ('+positionLabel[t.position]+')':''}`;
  const text=[...(teams.red.length?[teamLabel(2,teams.size,teams.map).toUpperCase(),'','AZUL',...teams.blue.map(line),'','ROJO',...teams.red.map(line)]:teams.blue.map(line)),...(teams.bench.length?['','FUERA: '+teams.bench.join(', ')]:[])].join('\n');
  try{await navigator.clipboard.writeText(text);setCopiedTeams(true);window.setTimeout(()=>setCopiedTeams(false),1800);}catch{/* sin portapapeles */}
 }

 const heading=<div className="collection-heading"><div><div className="eyebrow">GAMING · LEAGUE OF LEGENDS</div><h1>Ruleta LoL<span className="lol-dot">.</span></h1><p>Campeón, build y equipos al azar, en la Grieta o en ARAM. Y Nexus-R, el bot que organiza las partidas en Discord.</p></div>{cat&&<span className="lol-version">Parche {cat.version}</span>}</div>;
 const pickTab=(id:Tab)=>{setTab(id);try{history.replaceState(history.state,'',id==='bot'?'/?s=lol&t=bot':'/?s=lol');}catch{/* sin historial */}};
 const tabs=<div className="lol-tabs" role="tablist" aria-label="Ruleta LoL">
  {([['champ','Campeón',Dices],['build','Build',Hammer],['teams','Equipos',Users],['bot','Nexus-R',Bot]] as const).map(([id,label,Icon])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?'selected':''} onClick={()=>pickTab(id)}><Icon size={16}/> {label}</button>)}
 </div>;
 if(tab==='bot')return <div className="lol">{heading}{tabs}<NexusBot signedIn={signedIn}/></div>;
 if(!signedIn)return <div className="lol">{heading}{tabs}<div className="empty"><h2>Entra para usar la ruleta.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/?s=lol">Entrar</a></div></div>;
 if(!cat)return <div className="lol">{heading}{tabs}<div className="empty">{error?<><h2>No se pudo cargar League of Legends.</h2><p>{error}</p><button className="outline" onClick={()=>{setError('');load();}}><RefreshCw size={15}/> REINTENTAR</button></>:<><LoaderCircle className="spin" size={28}/><p>Cargando campeones, objetos y runas del parche actual…</p></>}</div></div>;

 const champ=build?byId.get(build.champion):null,pooled=prefs.pool.length;
 const names=cleanPlayers(prefs.players,MAX_NAMES),wishable=TEAM_POSITIONS[prefs.size],warnings=wishWarnings(names,prefs.wishes,prefs.teams,prefs.size,prefs.map);
 const order=split?revealOrder(split):[],splitDone=!!split&&shown>=order.length,revealed=new Set(order.slice(0,shown).map(o=>o.side+o.index));
 const lastOut=split&&shown>0&&!splitDone?order[shown-1]:null;
 const modeToggle=<div className="lol-toggle" role="radiogroup" aria-label="Tipo de build">{(['coherente','caos'] as Mode[]).map(m=><button key={m} role="radio" aria-checked={prefs.mode===m} className={prefs.mode===m?'selected':''} onClick={()=>update({mode:m})}>{m==='coherente'?'Coherente':'Caos'}</button>)}</div>;
 const mapToggle=(value:GameMap,set:(m:GameMap)=>void)=><div className="lol-toggle" role="radiogroup" aria-label="Mapa">{MAPS.map(m=><button key={m} role="radio" aria-checked={value===m} className={value===m?'selected':''} onClick={()=>set(m)}>{mapLabel[m]}</button>)}</div>;
 const poolToggle=<div className="lol-pool-toggle"><label><input type="checkbox" checked={prefs.usePool&&pooled>0} disabled={!pooled} onChange={e=>update({usePool:e.target.checked})}/> Solo mi lista{pooled?' ('+pooled+')':''}</label><button className="text-link" onClick={()=>setPoolOpen(true)}><ListChecks size={14}/> {pooled?'Editar mi lista':'Crear mi lista'}</button></div>;

 return <div className="lol">
  {heading}
  {tabs}

  {tab==='champ'&&<section className="lol-panel" aria-label="Campeón al azar">
   <div className="lol-filters">
    <div className="pills" role="radiogroup" aria-label="Posición"><button role="radio" aria-checked={!position} className={!position?'selected':''} onClick={()=>setPosition(null)}>Cualquiera</button>{POSITIONS.map(p=><button key={p} role="radio" aria-checked={position===p} className={position===p?'selected':''} onClick={()=>setPosition(p)}>{positionLabel[p]}</button>)}</div>
    <div className="pills" role="radiogroup" aria-label="Clase"><button role="radio" aria-checked={!cls} className={!cls?'selected':''} onClick={()=>setCls(null)}>Todas</button>{CLASSES.map(c=><button key={c} role="radio" aria-checked={cls===c} className={cls===c?'selected':''} onClick={()=>setCls(c)}>{classLabel[c]}</button>)}</div>
    {poolToggle}
   </div>
   <div className={'lol-reel'+(spinning?' spinning':'')+(landed?' landed':'')} aria-live="polite" style={landed&&face?{['--splash' as string]:`url(${champSplash(face.id)})`}:undefined}>
    {face?<><ChampFace cat={cat} c={face} big/>{landed&&<span className="lol-meta">{face.positions.map(p=><span key={p} className="lol-chip">{positionLabel[p]}</span>)}{face.tags.map(t=><span key={t} className="lol-chip ghost">{classLabel[t]}</span>)}{face.estimated&&<span className="lol-chip ghost" title="Campeón nuevo: posición estimada por su clase">posición estimada</span>}</span>}</>
     :<span className="lol-empty"><Swords size={46} strokeWidth={1.2}/>{pool.length?pool.length+' campeones en juego. Pulsa girar.':'Ningún campeón cumple estos filtros.'}</span>}
   </div>
   <div className="roulette-actions"><button className="primary" disabled={spinning||!pool.length} onClick={spin}><Dices size={18}/> {face?'GIRAR OTRA VEZ':'GIRAR'}</button>
    {landed&&face&&<button className="outline" onClick={()=>{setTab('build');setBuildPos(position||'');rollBuild(face.id,position||'');}}><Hammer size={16}/> DARLE UNA BUILD</button>}</div>
  </section>}

  {tab==='build'&&<section className="lol-panel" aria-label="Build al azar">
   <div className="lol-filters">
    <label className="lol-select">CAMPEÓN<select value={buildChamp} onChange={e=>{setBuildChamp(e.target.value);setBuild(null);}}><option value="">Al azar</option>{cat.champions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="lol-select">POSICIÓN<select value={prefs.buildMap==='aram'?'':buildPos} disabled={prefs.buildMap==='aram'} onChange={e=>setBuildPos(e.target.value as Position|'')}><option value="">{prefs.buildMap==='aram'?'No hay en ARAM':'La suya'}</option>{POSITIONS.map(p=><option key={p} value={p}>{positionLabel[p]}</option>)}</select></label>
    {mapToggle(prefs.buildMap,m=>{update({buildMap:m});setBuild(null);})}
    {modeToggle}
   </div>
   <p className="hint">{prefs.mode==='coherente'?(prefs.buildMap==='aram'?'Coherente en ARAM: objetos de su clase que se venden en el Abismo de los Lamentos, Destello y un segundo hechizo de ARAM (Marca para los que pelean de cerca) y runas de su estilo.':'Coherente: objetos de su clase y su tipo de daño, botas que le pegan, Aplastar en la jungla y runas de su estilo.'):'Caos: cualquier objeto y cualquier hechizo'+(prefs.buildMap==='aram'?' de ARAM':'')+'. Las runas siguen siendo válidas. Suerte.'}</p>
   <div className="roulette-actions"><button className="primary" onClick={()=>rollBuild()}><Shuffle size={18}/> {build?'OTRA BUILD':'SACAR UNA BUILD'}</button>{build&&<button className="outline" onClick={()=>rollBuild('',buildPos)}><Dices size={16}/> OTRO CAMPEÓN</button>}</div>
   {build&&champ&&<BuildView cat={cat} build={build} champ={champ}/>}
  </section>}

  {tab==='teams'&&<section className="lol-panel" aria-label="Equipos al azar">
   <div className="lol-teams-form">
    <label>JUGADORES (UNO POR LÍNEA)<textarea rows={5} value={prefs.players} onChange={e=>update({players:e.target.value})} placeholder={'Ana\nBea\nCarlos\n…'}/></label>
    <div className="lol-filters">
     <div className="lol-toggle" role="radiogroup" aria-label="Qué se sortea">{([false,true] as const).map(o=><button key={String(o)} role="radio" aria-checked={prefs.only===o} className={prefs.only===o?'selected':''} onClick={()=>update({only:o})}>{o?'Solo equipos':'Equipos y campeones'}</button>)}</div>
     <div className="lol-toggle" role="radiogroup" aria-label="Equipos">{([2,1] as const).map(n=><button key={n} role="radio" aria-checked={prefs.teams===n} className={prefs.teams===n?'selected':''} onClick={()=>update({teams:n})}>{n===2?'Dos equipos':'Un equipo'}</button>)}</div>
     <div className="lol-toggle" role="radiogroup" aria-label="Jugadores por equipo">{TEAM_SIZES.map(n=><button key={n} role="radio" aria-checked={prefs.size===n} className={prefs.size===n?'selected':''} onClick={()=>update({size:n,map:defaultMap(n)})}>{prefs.teams===2?n+' vs '+n:n+' jugadores'}</button>)}</div>
     {mapToggle(prefs.map,m=>update({map:m}))}
     {!prefs.only&&modeToggle}
     {!prefs.only&&<label className="lol-check"><input type="checkbox" checked={prefs.builds} onChange={e=>update({builds:e.target.checked})}/> Con build para cada uno</label>}
     {!prefs.only&&poolToggle}
    </div>
    <p className="hint">{prefs.only?playersHint(prefs.players,prefs.teams,prefs.size,prefs.map).replace(' Nadie repite campeón.','')+' Solo se sortea quién va con quién, sin campeones.':playersHint(prefs.players,prefs.teams,prefs.size,prefs.map)+' Si a alguien no le gusta el suyo, el dado de su fila le saca otro solo a él.'}</p>
    {prefs.map==='sr'&&names.length>0&&<fieldset className="lol-wishes"><legend>¿ALGUIEN QUIERE UNA POSICIÓN? (OPCIONAL)</legend>
     <ul>{names.map(n=>{const w=prefs.wishes[wishKey(n)],value=w&&wishable.includes(w)?w:'';return <li key={n} className={value?'on':''}><span>{n}</span>
      <select aria-label={'Posición de '+n} value={value} onChange={e=>setWish(n,e.target.value as Position|'')}><option value="">Cualquiera</option>{wishable.map(p=><option key={p} value={p}>{positionLabel[p]}</option>)}</select></li>;})}</ul>
     <p className="hint">Solo cabe uno por posición en cada equipo: si dos piden la misma, van a equipos distintos.</p>
     {warnings.map(w=><p key={w} className="lol-wish-warning" role="status">{w}</p>)}
    </fieldset>}
   </div>
   {prefs.only&&<>
    <div className="roulette-actions"><button className="primary" disabled={!names.length} onClick={makeSplit}><Dices size={18}/> {split?'SORTEAR OTRA VEZ':'SORTEAR EQUIPOS'}</button>
     {split&&!splitDone&&<button className="outline" onClick={skipSplit}>Saltar la ruleta</button>}
     {splitDone&&<button className="outline" onClick={()=>void copySplit()}>{copiedTeams?<Check size={14}/>:<Copy size={14}/>} {copiedTeams?'Copiados':'Copiar equipos'}</button>}
     {splitDone&&<button className="outline" onClick={championsForSplit}><Swords size={16}/> Sortear campeones para estos equipos</button>}</div>
    {teamsError&&<p className="form-error" role="alert">{teamsError}</p>}
    {split&&<div className="lol-split-result">
     {!splitDone&&<div className={'lol-name-reel'+(lastOut?' '+lastOut.side:'')} aria-live="polite"><Dices size={22}/><b>{reelName||'…'}</b><small>{lastOut&&reelName===split[lastOut.side][lastOut.index].player?(split.red.length?(lastOut.side==='blue'?'al equipo azul':'al equipo rojo'):'juega'):'¿a qué equipo?'}</small></div>}
     <div className={'lol-teams'+(split.red.length?' two':'')} aria-live="polite">
      {([['blue','Equipo azul',split.blue],['red','Equipo rojo',split.red]] as const).filter(([,,t])=>t.length).map(([side,label,list])=><div key={side} className={'lol-team '+side}><h3>{split.red.length?label:'Juegan'}<small> · {split.red.length?teamLabel(2,split.size,split.map):list.length+' jugadores'+(split.map==='aram'?' · ARAM':'')}</small></h3>
       <ul>{list.map((seat,i)=>revealed.has(side+i)?<li key={side+i} className="lol-seat">{seat.position&&<span className={'lol-pos'+(seat.wished?' wished':'')}>{positionLabel[seat.position]}</span>}<b>{seat.player}</b></li>:<li key={side+i} className="lol-seat empty" aria-hidden="true"><b>?</b></li>)}</ul></div>)}
     </div>
     {splitDone&&split.denied.length>0&&<p className="lol-bench"><b>Sin su posición (ya estaba cogida):</b> {split.denied.map(d=>d.player+' quería '+positionLabel[d.position]).join(', ')}</p>}
     {splitDone&&split.bench.length>0&&<p className="lol-bench"><b>Se quedan fuera:</b> {split.bench.join(', ')}</p>}
    </div>}
   </>}
   {!prefs.only&&<><div className="roulette-actions"><button className="primary" disabled={!cleanPlayers(prefs.players,MAX_NAMES).length} onClick={makeTeams}><Users size={18}/> {teams?'REPARTIR OTRA VEZ':'HACER EQUIPOS'}</button>{teams&&<button className="outline" onClick={()=>void copyTeams()}>{copiedTeams?<Check size={14}/>:<Copy size={14}/>} {copiedTeams?'Copiados':'Copiar equipos'}</button>}</div>
   {teamsError&&<p className="form-error" role="alert">{teamsError}</p>}
   {teams&&<div className={'lol-teams'+(teams.red.length?' two':'')}>
    {([['blue','Equipo azul',teams.blue],['red','Equipo rojo',teams.red]] as const).filter(([,,t])=>t.length).map(([side,label,list])=><div key={side} className={'lol-team '+side}><h3>{teams.red.length?label:'Tu equipo'}<small> · {teams.red.length?teamLabel(2,teams.size,teams.map):list.length+' jugadores'+(teams.map==='aram'?' · ARAM':'')}</small></h3>
     <ul>{list.map((s,i)=>{const key=side+s.player,rerolls=s.seen.length-1;return <li key={key}>
      <div className="lol-row"><button className="lol-slot" aria-expanded={s.build?open===key:undefined} onClick={()=>s.build&&setOpen(open===key?null:key)}><span className={'lol-pos'+(s.position?'':' cls')+(s.wished?' wished':'')} title={s.wished?'Posición elegida por '+s.player:undefined}>{s.position?positionLabel[s.position]:s.champion.tags[0]?classLabel[s.champion.tags[0]]:'ARAM'}</span><img key={s.champion.id} src={champIcon(cat.version,s.champion.id)} alt="" width={44} height={44}/><span><b>{s.champion.name}</b><small>{s.player}{rerolls>0&&<i> · {rerolls===1?'1 rerol':rerolls+' reroles'}</i>}</small></span>{s.build&&<em>{open===key?'Ocultar build':'Ver build'}</em>}</button>
       <button className="lol-reroll" aria-label={'Otro campeón para '+s.player} title={'A '+s.player+' no le gusta: otro campeón solo para '+s.player} onClick={()=>reroll(side,i)}><Dices size={17}/><span>Rerol</span></button></div>
      {s.build&&open===key&&<BuildView cat={cat} build={s.build} champ={s.champion}/>}
     </li>;})}</ul></div>)}
   </div>}
   {teams&&teams.denied.length>0&&<p className="lol-bench"><b>Sin su posición (ya estaba cogida):</b> {teams.denied.map(d=>d.player+' quería '+positionLabel[d.position]).join(', ')}</p>}
   {teams&&teams.bench.length>0&&<p className="lol-bench"><b>Se quedan fuera:</b> {teams.bench.join(', ')}</p>}
   </>}
  </section>}

  {poolOpen&&<PoolEditor cat={cat} pool={prefs.pool} save={p=>update({pool:p,usePool:p.length>0})} close={()=>setPoolOpen(false)}/>}
  <p className="lol-legal">Datos e imágenes de Data Dragon (Riot Games){cat.meraki?' y posiciones de Meraki Analytics':''}. NEXUS-R no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie implicado oficialmente en producir o gestionar League of Legends. League of Legends y Riot Games son marcas comerciales o marcas registradas de Riot Games, Inc.</p>
 </div>;
}
