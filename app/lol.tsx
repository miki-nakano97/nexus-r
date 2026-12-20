'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Bot,Dices,Swords,Users,Hammer,Copy,Check,ListChecks,X,Search,LoaderCircle,RefreshCw,Shuffle} from 'lucide-react';
import {POSITIONS,CLASSES,MAPS,positionLabel,classLabel,mapLabel,type GameMap,champIcon,champSplash,itemIcon,runeIcon,spellIcon,type Catalog,type Champion,type Position,type ChampClass} from './lol/catalog';
import {championPool,randomBuild,randomTeams,randomSplit,assignChampions,revealOrder,splitText,type Split,rerollPlayer,wishWarnings,wishKey,type Wishes,type TeamSide,buildText,cleanPlayers,TEAM_SIZES,TEAM_POSITIONS,teamLabel,defaultMap,type Build,type Mode,type Teams,type TeamSize} from './lib/lol';
import {spinSequence,spinDelays} from './lib/roulette';
import {sfx} from './lib/sound';
import {Groups} from './lol/groups';
import {skinArt} from './lol/skins';
import {Duel} from './lol/duel';
import {Forge,NameTrack,Roster,type Draw} from './lol/draft';
import {Astrolabe,Valley} from './lol/astrolabe';
import {FastForward,RotateCcw,Sparkles} from 'lucide-react';
import NexusBot from './lol-bot';

/**
 * Ruleta LoL (/?s=lol): campeón al azar (con filtros y «mi lista»), build al azar (objetos, runas,
 * hechizos y orden de habilidades) y equipos para partidas personalizadas con amigos.
 * Datos: Data Dragon de Riot (+ posiciones de Meraki Analytics) a través de /api/lol/catalog.
 * Preferencias en localStorage `nexus-lol` (de este aparato).
 * La cuarta pestaña (`&t=bot`) es Nexus-R, el bot de Discord (app/lol-bot.tsx): no necesita el catálogo ni la sesión.
 */
type Tab='champ'|'build'|'teams'|'bot';
type Prefs={cinema:boolean;skins:boolean;pool:string[];recent:string[];players:string;mode:Mode;teams:1|2;size:TeamSize;map:GameMap;buildMap:GameMap;builds:boolean;usePool:boolean;wishes:Wishes;only:boolean};
const PREFS='nexus-lol';
const defaults:Prefs={cinema:true,skins:true,pool:[],recent:[],players:'',mode:'coherente',teams:2,size:5,map:'sr',buildMap:'sr',builds:true,usePool:false,wishes:{},only:false};
const MAX_NAMES=30;
function loadPrefs():Prefs{try{const saved=JSON.parse(localStorage.getItem(PREFS)||'{}') as Partial<Prefs>,p={...defaults,...saved};return saved.map?p:{...p,map:defaultMap(p.size)};}catch{return defaults;}}
const reduceMotion=()=>typeof window!=='undefined'&&(document.documentElement.classList.contains('nx-still')||!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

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
  <h4 className="forge-total">Objetos <span>{items.reduce((sum,item)=>sum+item.gold,0).toLocaleString('es-ES')} de oro</span></h4>
  <ol className="lol-items">{items.map((i,n)=><li key={i.id} style={{['--d' as string]:n*70+'ms'}}><img src={itemIcon(cat.version,i.id)} alt="" width={56} height={56}/><span>{i.name}</span><small>{i.gold.toLocaleString("es-ES")} de oro</small></li>)}</ol>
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
 const preload=useRef<HTMLImageElement|null>(null);
 const [art,setArt]=useState('');
 const [skin,setSkin]=useState<{url:string;name:string}|null>(null);
 const [beat,setBeat]=useState(0),[seed,setSeed]=useState(0);
 const pending=useRef<Champion|null>(null);
 const [draw,setDraw]=useState<Draw|null>(null);
 const [deal,setDeal]=useState(0),[champStage,setChampStage]=useState(false),[dealt,setDealt]=useState(0);
 const dealing=!!teams&&dealt<teams.blue.length+teams.red.length;
 const [fast,setFast]=useState(false);
 const timers=useRef<number[]>([]),splitTimers=useRef<number[]>([]);
 // Solo equipos: el sorteo sin campeones y cuántos nombres ha sacado ya la ruleta.
 const [split,setSplit]=useState<Split|null>(null),[shown,setShown]=useState(0),[presenting,setPresenting]=useState(false),[instant,setInstant]=useState(false),[round,setRound]=useState(0);
 function load(){void fetch('/api/lol/catalog',{cache:'no-store'}).then(async r=>{const d=await r.json() as Catalog&{error?:string};if(!r.ok)throw new Error(d.error||'No se pudo cargar el catálogo.');setCat(d);}).catch(e=>setError((e as Error).message));}
 useEffect(()=>{if(signedIn)load();},[signedIn]);
 useEffect(()=>{const p=loadPrefs();window.setTimeout(()=>setPrefs(p),0);return()=>{preload.current=null;timers.current.forEach(clearTimeout);splitTimers.current.forEach(clearTimeout);};},[]);
 function update(p:Partial<Prefs>){setPrefs(old=>{const next={...old,...p};try{localStorage.setItem(PREFS,JSON.stringify(next));}catch{/* modo privado */}return next;});}
 const pool=useMemo(()=>cat?championPool(cat,{position,cls,pool:prefs.usePool?prefs.pool:null}):[],[cat,position,cls,prefs.usePool,prefs.pool]);
 const byId=useMemo(()=>new Map(cat?.champions.map(c=>[c.id,c])||[]),[cat]);

 function finishSpin(){
  const winner=pending.current;
  if(!winner)return;
  pending.current=null;
  timers.current.forEach(clearTimeout);timers.current=[];
  setDraw(null);setFace(winner);setSpinning(false);setLanded(true);
  update({recent:[winner.id,...prefs.recent.filter(x=>x!==winner.id)].slice(0,5)});
  sfx.land();
 }
 function spin(){
  if(!cat||!pool.length||pending.current)return;
  const fresh=championPool(cat,{position,cls,pool:prefs.usePool?prefs.pool:null,avoid:prefs.recent});
  const winner=fresh[Math.floor(Math.random()*fresh.length)];
  pending.current=winner;
  setArt('');setSkin(null);
  const img=new Image();
  preload.current=img;
  img.onload=()=>{if(preload.current===img)setArt(winner.id);};
  img.src=champSplash(winner.id);
  if(prefs.skins)void skinArt(cat.version,winner.id,Math.floor(Math.random()*4294967296)).then(art=>{
   if(!art||preload.current!==img)return;
   setSkin(art);setArt(winner.id);
  });
  if(reduceMotion()||pool.length===1){finishSpin();return;}
  const faces=spinSequence(pool,fast?10:24);
  if(faces.at(-1)?.id===winner.id)faces.pop();
  const delays=spinDelays(faces.length,fast?36:50,fast?180:330);
  const duration=fast?1050:3650;
  const padding=()=>spinSequence(pool,3);
  setDraw({faces:[...padding(),...faces,winner,...padding()],delays,duration});
  setSpinning(true);setLanded(false);setFace(null);sfx.whoosh();
  timers.current.push(window.setTimeout(finishSpin,duration+85));
 }
 function clearFace(){setFace(null);setLanded(false);}
 function buildFor(c:Champion){
  const pos=position&&c.positions.includes(position)?position:'';
  setBuildPos(pos);setTab('build');rollBuild(c.id,pos);
 }
 function rollBuild(champId=buildChamp,pos=buildPos){
  if(!cat)return;
  const c=byId.get(champId)||cat.champions[Math.floor(Math.random()*cat.champions.length)];
  setBuildChamp(c.id);setBuild(randomBuild(cat,c,{mode:prefs.mode,position:pos||null,map:prefs.buildMap},Math.random));sfx.land();
 }
 function revealTeams(next:Teams){
  stopSplit();setTeams(next);setDeal(d=>d+1);setChampStage(true);setOpen(null);setCopiedTeams(false);
  const count=next.blue.length+next.red.length,still=reduceMotion();
  const cinema=!still&&prefs.cinema;
  setBeat(cinema?3:0);setSeed(Math.floor(Math.random()*4294967296));
  setInstant(still);setDealt(still?count:0);
  if(still){sfx.land();return;}
  if(cinema){
   sfx.open();
   for(let i=1;i<=3;i++)splitTimers.current.push(window.setTimeout(()=>{
    setBeat(3-i);if(i===3)sfx.whoosh();else sfx.open();
   },i*650));
  }else sfx.whoosh();
  for(let i=1;i<=count;i++){
   splitTimers.current.push(window.setTimeout(()=>{
    setDealt(i);
    if(i===count)sfx.land();else sfx.tick();
   },(cinema?2200:600)+(i-1)*590+(i===count?220:0)));
  }
 }
 function finishTeams(){
  if(!teams)return;
  stopSplit();setBeat(0);setInstant(true);setDealt(teams.blue.length+teams.red.length);sfx.land();
 }
 function closeChampStage(){
  if(dealing)finishTeams();
  setChampStage(false);bringIntoView('.lol-teams');
 }
 function makeTeams(){
  if(!cat)return;
  setTeamsError('');setOpen(null);
  try{revealTeams(randomTeams(cat,cleanPlayers(prefs.players,MAX_NAMES),{teams:prefs.teams,size:prefs.size,map:prefs.map,wishes:prefs.wishes,mode:prefs.mode,builds:prefs.builds,pool:prefs.usePool?prefs.pool:null},Math.random));}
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
  const total=revealOrder(sp).length;
  setSplit(sp);setPresenting(true);setRound(n=>n+1);
  const still=reduceMotion();
  setInstant(still);setShown(still?total:0);
  if(still){sfx.land();return;}
  sfx.whoosh();
  for(let i=1;i<=total;i++){
   splitTimers.current.push(window.setTimeout(()=>{
    setShown(i);
    if(i===total)sfx.land();else sfx.tick();
   },180+(i-1)*490));
  }
 }
 function skipSplit(){
  if(!split)return;
  stopSplit();setInstant(true);setShown(revealOrder(split).length);sfx.land();
 }
 function closeDuel(){
  if(!splitDone)skipSplit();
  setInstant(true);setPresenting(false);
 }
 function championsForSplit(){
  if(!cat||!split)return;
  stopSplit();setOpen(null);
  revealTeams(assignChampions(cat,split,{mode:prefs.mode,builds:prefs.builds,pool:prefs.usePool?prefs.pool:null},Math.random));
  setSplit(null);setPresenting(false);update({only:false});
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

 const heading=<header className="astral-heading"><h1>Ruleta <em>LoL</em></h1>{cat&&<span>Parche {cat.version}</span>}</header>;
 const pickTab=(id:Tab)=>{if(id===tab)return;if(spinning)finishSpin();if(dealing)finishTeams();if(tab==='teams'&&split&&shown<revealOrder(split).length)skipSplit();setTab(id);try{history.replaceState(history.state,'',id==='bot'?'/?s=lol&t=bot':'/?s=lol');}catch{/* sin historial */}};
 const tabs=<div className="lol-tabs" role="tablist" aria-label="Ruleta LoL">
  {([['champ','Campeón',Dices],['build','Build',Hammer],['teams','Equipos',Users],['bot','Nexus-R',Bot]] as const).map(([id,label,Icon])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?'selected':''} onClick={()=>pickTab(id)}><Icon size={16}/> {label}</button>)}
 </div>;
 if(tab==='bot')return <div className="lol">{heading}{tabs}<NexusBot signedIn={signedIn}/></div>;
 if(!signedIn)return <div className="lol">{heading}{tabs}<div className="empty"><h2>Entra para usar la ruleta.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/?s=lol">Entrar</a></div></div>;
 if(!cat)return <div className="lol">{heading}{tabs}<div className="empty">{error?<><h2>No se pudo cargar League of Legends.</h2><p>{error}</p><button className="outline" onClick={()=>{setError('');load();}}><RefreshCw size={15}/> REINTENTAR</button></>:<><LoaderCircle className="spin" size={28}/><p>Cargando campeones, objetos y runas del parche actual…</p></>}</div></div>;

 const champ=build?byId.get(build.champion):null,pooled=prefs.pool.length;
 const names=cleanPlayers(prefs.players,MAX_NAMES),wishable=TEAM_POSITIONS[prefs.size],warnings=wishWarnings(names,prefs.wishes,prefs.teams,prefs.size,prefs.map);
 const splitDone=!!split&&shown>=revealOrder(split).length;
 const modeToggle=<div className="lol-toggle" role="radiogroup" aria-label="Tipo de build">{(['coherente','caos'] as Mode[]).map(m=><button key={m} role="radio" aria-checked={prefs.mode===m} className={prefs.mode===m?'selected':''} onClick={()=>{if(m!==prefs.mode)setBuild(null);update({mode:m});}}>{m==='coherente'?'Coherente':'Caos'}</button>)}</div>;
 const mapToggle=(value:GameMap,set:(m:GameMap)=>void)=><div className="lol-toggle" role="radiogroup" aria-label="Mapa">{MAPS.map(m=><button key={m} role="radio" aria-checked={value===m} className={value===m?'selected':''} onClick={()=>set(m)}>{mapLabel[m]}</button>)}</div>;
 const poolToggle=<div className="lol-pool-toggle"><label><input type="checkbox" checked={prefs.usePool&&pooled>0} disabled={!pooled} onChange={e=>{clearFace();update({usePool:e.target.checked});}}/> Solo mi lista{pooled?' ('+pooled+')':''}</label><button className="text-link" onClick={()=>setPoolOpen(true)}><ListChecks size={14}/> {pooled?'Editar mi lista':'Crear mi lista'}</button></div>;

 return <div className="lol">
  {heading}
  {tabs}

  {tab==='champ'&&<section className="astral" aria-label="Campeón al azar">
   <fieldset className="astral-filters" disabled={spinning}>
    <label>Posición<select value={position||''} onChange={e=>{clearFace();setPosition(e.target.value as Position||null);}}>
     <option value="">Cualquiera</option>{POSITIONS.map(p=><option key={p} value={p}>{positionLabel[p]}</option>)}
    </select></label>
    <label>Clase<select value={cls||''} onChange={e=>{clearFace();setCls(e.target.value as ChampClass||null);}}>
     <option value="">Todas</option>{CLASSES.map(c=><option key={c} value={c}>{classLabel[c]}</option>)}
    </select></label>
    <label className="lol-check"><input type="checkbox" checked={prefs.skins} onChange={e=>{clearFace();update({skins:e.target.checked});}}/> Skins aleatorias</label>
    {poolToggle}
   </fieldset>
   <div className={'astral-stage '+(spinning?'drawing':landed?'chosen':'waiting')+(fast?' swift':'')+(landed&&art===face?.id?' has-art':'')}>
    <Valley/>
    {landed&&face&&art===face.id&&<div className="astral-art" style={{backgroundImage:'url('+(skin?.url||champSplash(face.id))+')'}}/>}
    <div className="astral-edge" aria-hidden="true"/>
    <div className="astral-count">{pool.length===1?'1 campeón':pool.length+' campeones'}</div>
    <button className="astral-speed" aria-pressed={fast} disabled={spinning} onClick={()=>setFast(!fast)}><FastForward size={14}/> Giro rápido</button>
    <Astrolabe/>
    <div className="astral-copy">
     <div className="astral-caption">{spinning?'Eligiendo campeón':landed?(skin?.name||'Tu campeón'):'Selección de campeón'}</div>
     {draw?<NameTrack draw={draw}/>:<h2 key={face?.id||'start'}>{face?.name||(pool.length?'¿Quién te toca?':'Sin candidatos')}</h2>}
     <div className="astral-info">{landed&&face?<>{face.title}<span>{[...face.positions.map(p=>positionLabel[p]),...face.tags.map(t=>classLabel[t])].join(' · ')}{face.estimated?' · Posición estimada':''}</span></>:spinning?'':!pool.length?'Prueba otra combinación de filtros.':null}</div>
    </div>
    <div className="astral-buttons">
     {pool.length?<button className="astral-go" onClick={spinning?finishSpin:spin}>{spinning?<FastForward size={18}/>:landed?<RotateCcw size={17}/>:<Sparkles size={18}/>}{spinning?'Saltar giro':landed?'Volver a girar':'Girar'}</button>
      :<button className="astral-go" onClick={()=>{setPosition(null);setCls(null);update({usePool:false});}}>Quitar filtros</button>}
     {landed&&face&&<button className="astral-build" onClick={()=>buildFor(face)}><Hammer size={17}/>Crear build</button>}
    </div>
    <span className="sr-only" role="status">{spinning?'Eligiendo campeón':landed&&face?'Tu campeón es '+face.name:''}</span>
   </div>
   {prefs.recent.length>0&&<div className="astral-recent"><span>Últimos giros</span>
    {prefs.recent.map(id=>{const c=byId.get(id);return c?<button key={id} disabled={spinning} title={'Crear build de '+c.name} aria-label={'Crear build de '+c.name} onClick={()=>buildFor(c)}>{c.name}</button>:null;})}
   </div>}
  </section>}

  {tab==='build'&&<section className="lol-panel draft-builder" aria-label="Build al azar">
   <div className="draft-controls">
   <div className="lol-filters">
    <label className="lol-select">CAMPEÓN<select value={buildChamp} onChange={e=>{setBuildChamp(e.target.value);setBuild(null);}}><option value="">Al azar</option>{cat.champions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="lol-select">POSICIÓN<select value={prefs.buildMap==='aram'?'':buildPos} disabled={prefs.buildMap==='aram'} onChange={e=>{setBuild(null);setBuildPos(e.target.value as Position|'');}}><option value="">{prefs.buildMap==='aram'?'No hay en ARAM':'La suya'}</option>{POSITIONS.map(p=><option key={p} value={p}>{positionLabel[p]}</option>)}</select></label>
    {mapToggle(prefs.buildMap,m=>{update({buildMap:m});setBuild(null);})}
    {modeToggle}
   </div>
   {!build&&<Forge name={byId.get(buildChamp)?.name} mode={prefs.mode}/>}
   <div className="roulette-actions"><button className="primary" onClick={()=>rollBuild()}><Shuffle size={18}/> {build?'OTRA BUILD':'SACAR UNA BUILD'}</button>{build&&<button className="outline" onClick={()=>rollBuild('',buildPos)}><Dices size={16}/> OTRO CAMPEÓN</button>}</div>
   </div>
   {build&&champ&&<BuildView cat={cat} build={build} champ={champ}/>}
  </section>}

  {tab==='teams'&&<section className="lol-panel draft-teams" aria-label="Equipos al azar">
   <fieldset className="lol-teams-form" disabled={dealing||!!split&&!splitDone&&prefs.only}>
    <div className="draft-lobby">
     <div className="draft-players">
     <div className="draft-title"><Users size={20}/>Sala de jugadores</div>
    <label>Un nombre por línea<textarea rows={6} value={prefs.players} onChange={e=>update({players:e.target.value})} placeholder={'Ana\nBea\nCarlos\n…'}/></label>
     <Groups names={names} lobby={prefs} load={group=>{
      setTeams(null);setSplit(null);setOpen(null);setTeamsError('');update(group);
     }}/>
     <Roster count={names.length} size={prefs.size} sides={prefs.teams}/>
     </div>
     <div className="draft-format">
     <div className="draft-title"><Swords size={20}/>Formato de partida</div>
     <div className="lol-filters">
     <div className="lol-toggle" role="radiogroup" aria-label="Qué se sortea">{([false,true] as const).map(o=><button key={String(o)} role="radio" aria-checked={prefs.only===o} className={prefs.only===o?'selected':''} onClick={()=>update({only:o})}>{o?'Solo equipos':'Equipos y campeones'}</button>)}</div>
     <div className="lol-toggle" role="radiogroup" aria-label="Equipos">{([2,1] as const).map(n=><button key={n} role="radio" aria-checked={prefs.teams===n} className={prefs.teams===n?'selected':''} onClick={()=>update({teams:n})}>{n===2?'Dos equipos':'Un equipo'}</button>)}</div>
     <div className="lol-toggle" role="radiogroup" aria-label="Jugadores por equipo">{TEAM_SIZES.map(n=><button key={n} role="radio" aria-checked={prefs.size===n} className={prefs.size===n?'selected':''} onClick={()=>update({size:n,map:defaultMap(n)})}>{prefs.teams===2?n+' vs '+n:n+' jugadores'}</button>)}</div>
     {mapToggle(prefs.map,m=>update({map:m}))}
     {!prefs.only&&modeToggle}
     {!prefs.only&&<label className="lol-check"><input type="checkbox" checked={prefs.builds} onChange={e=>update({builds:e.target.checked})}/> Con build para cada uno</label>}
     {!prefs.only&&poolToggle}
     <div className="duel-options">
      <label className="lol-check"><input type="checkbox" checked={prefs.cinema} onChange={e=>update({cinema:e.target.checked})}/> Intro cinematográfica</label>
      <label className="lol-check"><input type="checkbox" checked={prefs.skins} onChange={e=>update({skins:e.target.checked})}/> Skins aleatorias</label>
     </div>
     </div></div>
    </div>
    <p className="hint">{prefs.only?playersHint(prefs.players,prefs.teams,prefs.size,prefs.map).replace(' Nadie repite campeón.','')+' Solo se sortea quién va con quién, sin campeones.':playersHint(prefs.players,prefs.teams,prefs.size,prefs.map)+' Si a alguien no le gusta el suyo, el dado de su fila le saca otro solo a él.'}</p>
    {prefs.map==='sr'&&names.length>0&&<details className="draft-wishes"><summary>Preferencias de posición {warnings.length>0?' · Revisar solicitudes':''}</summary><fieldset className="lol-wishes"><legend>¿ALGUIEN QUIERE UNA POSICIÓN? (OPCIONAL)</legend>
     <ul>{names.map(n=>{const w=prefs.wishes[wishKey(n)],value=w&&wishable.includes(w)?w:'';return <li key={n} className={value?'on':''}><span>{n}</span>
      <select aria-label={'Posición de '+n} value={value} onChange={e=>setWish(n,e.target.value as Position|'')}><option value="">Cualquiera</option>{wishable.map(p=><option key={p} value={p}>{positionLabel[p]}</option>)}</select></li>;})}</ul>
     <p className="hint">Solo cabe uno por posición en cada equipo: si dos piden la misma, van a equipos distintos.</p>
     {warnings.map(w=><p key={w} className="lol-wish-warning" role="status">{w}</p>)}
    </fieldset></details>}
   </fieldset>
   {prefs.only&&<>
    <div className="roulette-actions">
     <button className="primary" disabled={!names.length} onClick={makeSplit}><Dices size={18}/> {split?'SORTEAR OTRA VEZ':'SORTEAR EQUIPOS'}</button>
     {split&&<button className="outline" onClick={()=>setPresenting(true)}>Ver último reparto</button>}
    </div>
    {teamsError&&<p className="form-error" role="alert">{teamsError}</p>}
    {split&&presenting&&<Duel key={round} split={split} shown={shown} instant={instant} close={closeDuel}>
     {!splitDone?<button className="outline" onClick={skipSplit}><FastForward size={16}/> Saltar la ruleta</button>:<>
      <button className="outline" onClick={makeSplit}><Dices size={18}/> Sortear otra vez</button>
      <button className="outline" onClick={()=>void copySplit()}>{copiedTeams?<Check size={14}/>:<Copy size={14}/>} {copiedTeams?'Copiados':'Copiar equipos'}</button>
      <button className="primary" onClick={championsForSplit}><Swords size={16}/> Sortear campeones para estos equipos</button>
     </>}
    </Duel>}
   </>}
   {!prefs.only&&<>
    <div className="roulette-actions">
     <button className="primary" disabled={!names.length||dealing} onClick={makeTeams}><Users size={18}/> {teams?'REPARTIR OTRA VEZ':'HACER EQUIPOS'}</button>
     {teams&&!dealing&&<>
      <button className="outline" onClick={()=>{setInstant(true);setChampStage(true);}}>Ver presentación</button>
      <button className="outline" onClick={()=>void copyTeams()}>{copiedTeams?<Check size={14}/>:<Copy size={14}/>} {copiedTeams?'Copiados':'Copiar equipos'}</button>
     </>}
    </div>
    {teamsError&&<p className="form-error" role="alert">{teamsError}</p>}
    {teams&&champStage&&<Duel key={deal} split={teams} beat={beat} skinSeed={prefs.skins?seed:undefined} version={cat.version} shown={dealt} instant={instant} close={closeChampStage} reroll={reroll}>
     {dealing?<button className="outline" onClick={finishTeams}><FastForward size={16}/> Saltar reparto</button>:<>
      <button className="outline" onClick={()=>revealTeams(assignChampions(cat,teams,teams,Math.random))}><Dices size={16}/> Cambiar campeones</button>
      <button className="outline" onClick={()=>void copyTeams()}>{copiedTeams?<Check size={14}/>:<Copy size={14}/>} {copiedTeams?'Copiados':'Copiar equipos'}</button>
      <button className="primary" onClick={closeChampStage}><ListChecks size={16}/> {teams.builds?'Ver builds y equipos':'Ver equipos'}</button>
     </>}
    </Duel>}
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

  {poolOpen&&<PoolEditor cat={cat} pool={prefs.pool} save={p=>{clearFace();update({pool:p,usePool:p.length>0});}} close={()=>setPoolOpen(false)}/>}
  <p className="lol-legal">Datos e imágenes de Data Dragon (Riot Games){cat.meraki?' y posiciones de Meraki Analytics':''}. NEXUS-R no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie implicado oficialmente en producir o gestionar League of Legends. League of Legends y Riot Games son marcas comerciales o marcas registradas de Riot Games, Inc.</p>
 </div>;
}
