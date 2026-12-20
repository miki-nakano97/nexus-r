'use client';
import {Fragment,useEffect,useState,useRef,type ReactNode} from 'react';
import {ArrowUpRight,ArrowRight,Plus,Search,X,Gamepad2,BookOpen,Flame,Settings2,Trash2,Shield,LoaderCircle,Check,ExternalLink,HardDrive} from 'lucide-react';
import {type Entry,isPerfect,effectiveStatus,achievementLabel} from './lib/model';
import {useShelves,ShelfActions,ShelfBar,ShelfEditor} from './game-shelves';
import QuietMenu from './quiet-menu';
import {SlidersHorizontal,ChevronDown} from 'lucide-react';
import ControlCenter,{type Panel} from './control-center';
import {defaults,readPrefs,applyPrefs,key as prefKey,type Preferences,type Widget} from './lib/preferences';
import {Palette} from 'lucide-react';
import WorldNav from './world-nav';
import {createImageQueue,preloadImage} from './lib/preload';
import {artworkCandidates} from './lib/artwork';
import Picture from './picture';
import GamingArtwork from './gaming-artwork';
import GamingDashboard from './gaming-dashboard';
import {gamingGroup,gamingGroups,formatHours,sortGames,gamingSorts,type GamingSort} from './lib/gaming';
import {scanLibrary,type ScanProgress} from './lib/scan-library';
import {groups,type Archive} from './anime/model';
import GamingActivity from './gaming-activity';
import ArchiveFeed from './archive-feed';
import GlobalSearch,{type Action} from './global-search';
import {PulseStrip,Spotlight,PerfectShelf} from './home-showcase';
import GameDetail from './game-detail';
import {spotlight,pulse,perfectShelf} from './lib/spotlight';
import {playtimeSummary,formatDuration} from './lib/activity';
import YearReport from './year-report';
import DataCare from './data-care';
import {type ActivityData,gameHistory,describeEvent,relativeDay} from './lib/activity';
import {buildFeed,type Target} from './lib/feed';
import {BadgeGrid,BadgeTeaser} from './badges';
import {badges,nextBadge} from './lib/badges';
import BacklogRoulette from './backlog-roulette';
import Cinema from './cinema';
import {vividColor,sequenceDetector} from './lib/ambient';
import {heroCandidates,artworkCandidates as coverCandidates} from './lib/artwork';
import {Dices,Sparkles,Volume2,VolumeX} from 'lucide-react';
import {useMemo} from 'react';
import Universe from './universe';
import Recap from './recap';
import MissionBoard from './missions';
import {LevelPanel,SidebarLevel,LevelUp} from './level-view';
import {nexusLevel,rankFor} from './lib/level';
import {weeklyMissions,missionsCompleted,bunkerMissionCard,movieMissionCard,movieMissionsCompleted} from './lib/missions';
import {recapData} from './lib/recap';
import {setSound,setRetro,sfx} from './lib/sound';
import {confetti} from './lib/confetti';
import {installHolo} from './lib/holo';
import Chronicle,{ThisDayTeaser} from './chronicle';
import {parseLog,emptyLog,type AchievementLog} from './lib/chronicle';
import {emptyWriting,type WritingSummary} from './lib/writing';
import Discipline,{BunkerTeaser} from './discipline';
import MobilePairing from './mobile-pairing';
import {AccountBox,BunkerLinkBox,WelcomeCard} from './cloud-boxes';
import {BUNKER_PROXY,BUNKER_CACHE,parseBunker,readCache,bunkerMissionsCompleted,type BunkerData} from './lib/bunker';
import {CircleHelp,Swords} from 'lucide-react';
import LolRoulette from './lol';
import {BOT_NAME,inviteUrl as botInviteUrl} from './lib/discord-bot';
import Tutorial,{GUIDE_SEEN,type GuideTarget} from './tutorial';
import {BackupWarning} from './backups';
import Movies from './movies';
import Routine from './routine';

type Section='home'|'game'|'lol'|'anime'|'movie'|'story'|'discipline'|'routine'|'chronicle'|'report';
const labels={home:'Archivo',game:'Gaming',lol:'Ruleta LoL',anime:'Anime',movie:'Películas',story:'Historias',discipline:'Disciplina',routine:'Rutina',chronicle:'Crónica',report:'Informe'};
const statuses=['Pendiente','En curso','Completado'] as const;
// Plain boolean (not a type guard), so the legacy detail markup keeps its own kind checks.
const isGameEntry=(e:Entry):boolean=>e.kind==='game';
function fresh(kind:Entry['kind']):Entry{return {id:crypto.randomUUID(),kind,title:'',synopsis:'',cover:'',status:'Pendiente',platform:kind==='game'?'PlayStation':'',hours:0,rating:0,genre:'',seasons:[],characters:[],pdf:''};}
async function api(url:string,options?:RequestInit){
let r:Response;
try{r=await fetch(url,{...options,signal:AbortSignal.timeout(90000)});}catch{throw new Error('No se pudo contactar con NEXUS-R. Comprueba que el servidor siga abierto y vuelve a intentarlo.');}
let data:{error?:string;entries:Entry[];entry:Entry;url:string;count:number;configured?:boolean;steamId?:string;lastSync?:string|null;skipped?:boolean;checked?:number;remaining?:number;unavailable?:number;rateLimitedUntil?:string};
try{data=await r.json() as typeof data;}catch{throw new Error('La respuesta del servidor está incompleta. Recarga la página o vuelve a abrir el acceso directo.');}
if(!r.ok)throw Object.assign(new Error(r.status===401?'Tu sesión ha terminado. Vuelve a abrir NEXUS-R desde el acceso directo o inicia sesión.':data.error||'No se pudo completar la operación.'),{status:r.status});
return data;
}
function scanSummary(p:ScanProgress){
 const pause=p.rateLimitedUntil?' Steam ha pedido una pausa: la revisión continuará sola a partir de las '+new Date(p.rateLimitedUntil).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})+'. Se conservan los datos anteriores.':'';
 if(!p.checked&&!p.remaining)return 'Logros al día: no hay juegos pendientes de revisar.'+pause;
 return p.checked+' juegos revisados · '+p.remaining+' pendientes · '+p.unavailable+' sin logros verificables en esta revisión.'+pause;
}
function Mark(){return <svg viewBox="0 0 350 400" fill="none" aria-hidden="true"><path className="mark-draw" pathLength={1} d="M177 0 310 75 288 247 175 385 56 246 37 75Z" stroke="currentColor" strokeWidth="1"/><path className="mark-draw mark-late" pathLength={1} d="m177 27 103 61-18 148-87 110-92-110L65 88Z" stroke="currentColor" opacity=".3"/><path className="mark-fill" d="m120 83 59 143 29-99 38-32-45 173-27 40-65-147-12 73-29-16 25-127Z" fill="currentColor"/><path className="mark-draw mark-slash" pathLength={1} d="m62 304 237-221M46 330 305 89" stroke="currentColor" strokeWidth="3"/><path d="M177 0v400M0 200h350" stroke="currentColor" opacity=".15"/></svg>;}
/** Bunker Diario's local summary, or null when it is closed, not installed or answers something unexpected. */
type BunkerRead={data:BunkerData;live:boolean;cloud:boolean};
/** Primero el búnker de este PC (a través del servidor local); si no, la copia que el búnker envió a NEXUS en internet. */
async function fetchBunker():Promise<BunkerRead|null>{
 try{const r=await fetch(BUNKER_PROXY+'/v1/resumen',{signal:AbortSignal.timeout(4000),cache:'no-store'});if(r.ok&&(r.headers.get('content-type')||'').includes('json')){const d=parseBunker(await r.json());if(d)return {data:d,live:true,cloud:false};}}catch{/* sin búnker local */}
 try{const r=await fetch('/api/bunker',{signal:AbortSignal.timeout(6000),cache:'no-store'});if(r.ok){const j=await r.json() as {data?:unknown;live?:boolean};const d=parseBunker(j.data);if(d)return {data:d,live:!!j.live,cloud:true};}}catch{/* sin conexión */}
 return null;
}
type Profile={name:string;psn:string;email:string;cloud:boolean;saved?:boolean};
export default function Nexus({signedIn}:{signedIn:boolean}){
const [section,setSection]=useState<Section>('home'),[entries,setEntries]=useState<Entry[]>([]),[loading,setLoading]=useState(signedIn),[message,setMessage]=useState(''),[error,setError]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('Todos'),[platform,setPlatform]=useState('Todas'),[editor,setEditor]=useState<Entry|null>(null),[detail,setDetail]=useState<Entry|null>(null),[connections,setConnections]=useState(false),[busy,setBusy]=useState(false),[key,setKey]=useState(''),[steamId,setSteamId]=useState('');
const [steamConfigured,setSteamConfigured]=useState(false),[steamLoaded,setSteamLoaded]=useState(false),[lastSync,setLastSync]=useState<string|null>(null),[steamSyncing,setSteamSyncing]=useState(false),[steamError,setSteamError]=useState('');
const syncActive=useRef(false),startupStarted=useRef(false);
const shelves=useShelves(signedIn);
function selectShelf(id:string){shelves.setActive(id);setGamePage(1);setQuery('');setFilter('Todos');setPlatform('Todas');}
const [gameView,setGameView]=useState<'library'|'stats'>('library');
const [expandedHome,setExpandedHome]=useState(false);
const [prefs,setPrefs]=useState(defaults);
const [panel,setPanel]=useState<Panel|null>(null);
const [archiveReady,setArchiveReady]=useState(false);
useEffect(()=>{
 const saved=readPrefs();
 setPrefs(saved);applyPrefs(saved);setExpandedHome(saved.cover);
},[]);
function updatePrefs(next:Preferences){
 if(next.cover!==prefs.cover||next===defaults)setExpandedHome(next.cover);
 setPrefs(next);applyPrefs(next);
 try{localStorage.setItem(prefKey,JSON.stringify(next));return true;}catch{return false;}
}

const imageQueue=useRef<ReturnType<typeof createImageQueue>|null>(null);
useEffect(()=>{
 if(!signedIn)return;
 const queue=createImageQueue(preloadImage,()=>{});
 imageQueue.current=queue;
 return()=>{queue.stop();imageQueue.current=null;};
},[signedIn]);

// Anime archive (for counts, search, feed and report) and gaming history. Both are optional extras:
// a failure leaves the rest of the page working.
const [animeArchive,setAnimeArchive]=useState<Archive|null>(null),[activity,setActivity]=useState<ActivityData|null>(null),[dataCare,setDataCare]=useState(false);
const [roulette,setRoulette]=useState(false),[cinema,setCinema]=useState(false),[arcade,setArcade]=useState(false);
const [universe,setUniverse]=useState(false),[recap,setRecap]=useState(false),[sound,setSoundOn]=useState(false),[levelUp,setLevelUp]=useState<{level:number;rank:string;newRank:boolean}|null>(null);
// Secret: the Konami code (↑↑↓↓←→←→BA) toggles "modo arcade". Remembered per browser only.
useEffect(()=>{try{if(localStorage.getItem('nexus-arcade')==='1')setArcade(true);}catch{/* private mode */}},[]);
useEffect(()=>{document.documentElement.classList.toggle('nx-arcade',arcade);setRetro(arcade);try{localStorage.setItem('nexus-arcade',arcade?'1':'0');}catch{/* private mode */}},[arcade]);
useEffect(()=>{const detect=sequenceDetector();const key=(e:KeyboardEvent)=>{if(detect(e.key)){setArcade(a=>!a);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
// Sound is off until the user turns it on; remembered per browser. Holographic cards follow the pointer.
useEffect(()=>{try{if(localStorage.getItem('nexus-sound')==='1')setSoundOn(true);}catch{/* private mode */}},[]);
useEffect(()=>{setSound(sound);try{localStorage.setItem('nexus-sound',sound?'1':'0');}catch{/* private mode */}},[sound]);
useEffect(()=>installHolo(),[]);
useEffect(()=>{if(!signedIn)return;const abort=new AbortController();fetch('/api/anime/library',{signal:abort.signal}).then(async r=>{if(!r.ok)return;setAnimeArchive(await r.json() as Archive);}).catch(()=>{});return()=>abort.abort();},[signedIn]);
// Achievement log: every unlock with its date, rarity and icon. An empty log (old install, no Steam) is still "loaded".
const [log,setLog]=useState<AchievementLog|null>(null);const logLoaded=useRef(0);
async function loadLog(){logLoaded.current=Date.now();try{const r=await fetch('/api/achievements',{signal:AbortSignal.timeout(30000)});if(r.ok){setLog(parseLog(await r.json()));return;}}catch{/* keep the last known log */}setLog(old=>old||emptyLog);}
useEffect(()=>{if(signedIn)void loadLog();},[signedIn]);
// La Forja: chapter totals and the writing history (words feed the level, missions, badges and the feed).
const [writing,setWriting]=useState<WritingSummary|null>(null);
const [movieFocus,setMovieFocus]=useState<string|null>(null);
// Bunker Diario (Disciplina): API local de solo lectura; si no responde, la última copia guardada.
const [bunker,setBunker]=useState<BunkerData|null>(null),[bunkerLive,setBunkerLive]=useState(false),[bunkerCloud,setBunkerCloud]=useState(false);
// Tu cuenta (nombre y PSN); en NEXUS en internet, cada email es una persona con su propio archivo.
const [profile,setProfile]=useState<Profile>({name:'Jugador',psn:'',email:'',cloud:false,saved:true});
// Guía: sale sola una vez, cuando ya tienes nombre; después, desde la barra lateral, el «?» o la paleta.
const [guide,setGuide]=useState(false);
// Ruleta LoL abierta en la pestaña de Nexus-R, el bot de Discord (/?s=lol&t=bot).
const [lolTab,setLolTab]=useState<'bot'|null>(null);
const guideSeen=()=>{try{return localStorage.getItem(GUIDE_SEEN)==='1';}catch{return true;}};
function closeGuide(){setGuide(false);try{localStorage.setItem(GUIDE_SEEN,'1');}catch{/* modo privado */}}
useEffect(()=>{if(!signedIn)return;void fetch('/api/me',{cache:'no-store'}).then(async r=>{if(!r.ok)return;const p=await r.json() as Profile;setProfile(p);if(p.saved&&!guideSeen())setGuide(true);}).catch(()=>{});},[signedIn]);
function applyBunker(read:BunkerRead|null){if(read){setBunker(read.data);setBunkerLive(read.live);setBunkerCloud(read.cloud);try{localStorage.setItem(BUNKER_CACHE,JSON.stringify(read.data));}catch{/* private mode */}return;}setBunkerLive(false);setBunker(old=>old||readCache(typeof localStorage==='undefined'?null:localStorage));}
function loadBunker(){void fetchBunker().then(applyBunker);}
useEffect(()=>{if(!signedIn)return;loadBunker();const t=window.setInterval(loadBunker,60000);window.addEventListener('focus',loadBunker);return()=>{window.clearInterval(t);window.removeEventListener('focus',loadBunker);};},[signedIn]);// eslint-disable-line react-hooks/exhaustive-deps
useEffect(()=>{if(!signedIn)return;const abort=new AbortController();fetch('/api/chapters?view=summary',{signal:abort.signal}).then(async r=>setWriting(r.ok?await r.json() as WritingSummary:emptyWriting)).catch(()=>{if(!abort.signal.aborted)setWriting(w=>w||emptyWriting);});return()=>abort.abort();},[signedIn]);
async function loadActivity(){try{const r=await fetch('/api/activity',{signal:AbortSignal.timeout(30000)});if(r.ok)setActivity(await r.json() as ActivityData);}catch{/* keep the last known history */}}
function openTarget(t:Target){
 if(t.kind==='movie'){setMovieFocus(t.id);navigate('movie');return;}
 if(t.kind==='game'){const e=entries.find(x=>x.id===t.id);if(e){setError('');setDetail(e);}return;}
 window.location.assign(t.kind==='anime'?'/anime?view=library&anime='+encodeURIComponent(t.id):'/stories?story='+encodeURIComponent(t.id));
}
const [gameSort,setGameSort]=useState<GamingSort>('title'),[gamePage,setGamePage]=useState(1);
useEffect(()=>setGamePage(1),[query,filter,platform,gameSort,section,shelves.active]);
const [achievementProgress,setAchievementProgress]=useState('');
const [scanProgress,setScanProgress]=useState<ScanProgress|null>(null);
async function loadSteam(){try{const status=await api('/api/steam');setSteamConfigured(!!status.configured);setLastSync(status.lastSync||null);if(status.steamId)setSteamId(status.steamId);setSteamLoaded(true);}catch(e){setSteamError((e as Error).message);}finally{setSteamLoaded(true);}}
useEffect(()=>{if(signedIn)void loadSteam();},[signedIn,connections]);
async function runSavedSync(automatic=false,libraryUpdated=false,retryFailed=false,startup=false){
 if(syncActive.current)return;syncActive.current=true;setSteamSyncing(true);setSteamError('');
 if(!automatic){setScanProgress(null);setAchievementProgress('Actualizando biblioteca y preparando la revisión completa…');}
 try{
  if(!libraryUpdated){
   // Startup also respects the 15-minute library cooldown, so coming back from Anime or Historias does not re-import everything.
   const result=await api('/api/steam',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auto:automatic||startup})});
   setLastSync(result.lastSync||null);
   if(!result.skipped)await refresh(true);
  }
  const completed=await scanLibrary(
   async force=>{
    // Startup walks the whole due queue without invalidating the 6 h cache; only "Sincronizar ahora" forces a fresh review.
    const result=await api('/api/steam',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({achievements:true,force:force&&!retryFailed&&!startup,retryFailed:force&&retryFailed})});
    return {checked:result.checked!,remaining:result.remaining!,unavailable:result.unavailable!,rateLimitedUntil:result.rateLimitedUntil};
   },
   async progress=>{
    setScanProgress(progress);
    setAchievementProgress(scanSummary(progress));
    if(progress.checked)await refresh(true);
    // A first review downloads the whole log: show it growing, without refetching it on every batch.
    if(progress.checked&&(!progress.remaining||Date.now()-logLoaded.current>20000))void loadLog();
   },
   !automatic,
  );
  if(!automatic&&!startup)setMessage(completed.rateLimitedUntil?'Steam ha pausado la revisión tras '+completed.checked+' juegos. Continuará sola en unos minutos; se conservan los datos anteriores.':'Revisión completa: '+completed.checked+' juegos analizados. '+completed.unavailable+' sin logros verificables; se reintentarán. Clasificación y tablas actualizadas.');
 }catch(e){
  // 409: a sync started by a previous page (e.g. before visiting Anime) is still finishing on the server.
  // Not an error for an automatic run; the 30-second loop picks the queue up afterwards.
  if((e as {status?:number}).status===409&&(automatic||startup)){setAchievementProgress('Otra sincronización está terminando; la revisión continuará sola en unos segundos.');return;}
  setSteamError((e as Error).message);setAchievementProgress('Revisión interrumpida. Se conservan los resultados; la cola pendiente se reintentará automáticamente.');
 }
 finally{syncActive.current=false;setSteamSyncing(false);}
}
useEffect(()=>{
 if(!signedIn||!steamLoaded||!steamConfigured||busy||editor||connections||startupStarted.current)return;
 startupStarted.current=true;
 if(!syncActive.current)void runSavedSync(false,false,false,true);
},[signedIn,steamLoaded,steamConfigured,busy,!!editor,connections]);
useEffect(()=>{
 if(!signedIn||!steamConfigured||busy||editor||connections)return;
 const update=()=>{if(document.visibilityState==='visible')void runSavedSync(true);};
 update();const timer=window.setInterval(update,30*1000);document.addEventListener('visibilitychange',update);
 return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};
},[signedIn,steamConfigured,busy,!!editor,connections]);
async function forgetSteam(){
 if(!confirm('¿Eliminar la clave guardada? Tus juegos y notas se conservarán.'))return;
 setBusy(true);try{await api('/api/steam',{method:'DELETE'});setSteamConfigured(false);setLastSync(null);setKey('');setSteamError('');setMessage('Conexión eliminada. Tu biblioteca se conserva.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}
}
async function refresh(quiet=false){if(!quiet)setLoading(true);try{const d=await api('/api/entries');setEntries(d.entries);setArchiveReady(true);void loadActivity();setDetail(old=>old?d.entries.find(e=>e.id===old.id)||null:null);setError('');return true;}catch(e){setError((e as Error).message);return false;}finally{setLoading(false);}}
useEffect(()=>{if(signedIn)void refresh();},[signedIn]);
useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy&&!document.querySelector('.gs-editor[open]')){setDetail(null);setConnections(false);setDataCare(false);setRoulette(false);setKey('');}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[busy]);
useEffect(()=>{if(!editor&&!detail&&!connections&&!dataCare&&!roulette)return;const previous=document.activeElement as HTMLElement;const old=document.body.style.overflow;document.body.style.overflow='hidden';const modal=document.querySelector<HTMLElement>('.modal');modal?.querySelector<HTMLElement>('input,button,a[href]')?.focus();const trap=(e:KeyboardEvent)=>{if(e.key!=='Tab'||!modal)return;const nodes=Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select,textarea'));if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}};document.addEventListener('keydown',trap);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',trap);previous?.focus();};},[!!editor,!!detail,connections,dataCare,roulette]);
useEffect(()=>{if(!editor)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[!!editor]);
// Each section has its own address (/?s=game, /?s=report), so links, reloads and the Back button work.
const sectionUrl=(s:Section)=>s==='home'?'/':'/?s='+s;
function navigate(s:Section){if(s==='story'){window.location.assign('/stories');return;}if(s==='anime'){window.location.assign('/anime');return;}setSection(s);setFiltersOpen(false);setShowMore(false);shelves.setActive('');setGameView('library');setLolTab(null);setQuery('');setFilter('Todos');setPlatform('Todas');window.scrollTo({top:0});if(location.pathname+location.search!==sectionUrl(s))history.pushState({s},'',sectionUrl(s));}
useEffect(()=>{
 const read=()=>{const p=new URLSearchParams(location.search),s=p.get('s');shelves.setActive('');setGameView('library');setSection(s==='game'||s==='lol'||s==='report'||s==='chronicle'||s==='discipline'||s==='routine'||s==='movie'?s:'home');setLolTab(s==='lol'&&p.get('t')==='bot'?'bot':null);if(s==='game'&&p.get('f')==='100')setFilter('100 %');};
 read();window.addEventListener('popstate',read);return()=>window.removeEventListener('popstate',read);
},[]);
function add(kind:Entry['kind']){if(kind==='story'&&signedIn){window.location.assign('/stories?new=1');return;}if(!signedIn){window.location.href='/signin-with-chatgpt?return_to=/';return;}setEditor(fresh(kind));setError('');}
async function save(e:React.FormEvent){e.preventDefault();if(!editor||busy)return;setBusy(true);try{const d=await api('/api/entries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(editor)});setEntries(old=>[d.entry,...old.filter(x=>x.id!==d.entry.id)]);void loadActivity();setEditor(null);setMessage('Ficha guardada. Tu archivo crece.');setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
async function upload(file:File|undefined,target:'cover'|'pdf'|number){if(!file||busy)return;if(file.size>20*1024*1024){setError('El archivo supera los 20 MB.');return;}if(target==='pdf'&&file.type!=='application/pdf'){setError('Selecciona un PDF.');return;}if(target!=='pdf'&&!['image/png','image/jpeg','image/webp'].includes(file.type)){setError('Selecciona una imagen PNG, JPG o WebP.');return;}setBusy(true);try{const f=new FormData();f.append('file',file);f.append('purpose',target==='pdf'?'pdf':'image');const data=await api('/api/files',{method:'POST',body:f});setEditor(old=>old?(typeof target==='number'?{...old,characters:old.characters.map((c,i)=>i===target?{...c,image:data.url}:c)}:{...old,[target]:data.url}):old);setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
async function remove(item:Entry){if(!confirm('¿Eliminar la ficha «'+item.title+'»?'))return;setBusy(true);try{await api('/api/entries?id='+encodeURIComponent(item.id),{method:'DELETE'});setEntries(old=>old.filter(x=>x.id!==item.id));setDetail(null);setMessage('Ficha eliminada.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
async function sync(e:React.FormEvent){let imported=false;e.preventDefault();if(syncActive.current)return;syncActive.current=true;setSteamSyncing(true);setBusy(true);setError('');try{const d=await api('/api/steam',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...key.trim()?{key:key.trim()}:{},steamId})});setKey('');setSteamConfigured(true);setLastSync(d.lastSync||null);setSteamError('');const reloaded=await refresh();if(!reloaded){setMessage(d.count+' juegos importados. La lista no se pudo actualizar; pulsa Reintentar.');return;}setMessage(d.count+' juegos importados de Steam.');setConnections(false);navigate('game');imported=true;}catch(e){setError((e as Error).message);}finally{setBusy(false);syncActive.current=false;setSteamSyncing(false);}if(imported)void runSavedSync(false,true);}
const libraryGames=entries.filter(e=>e.kind==='game');
const filtered=entries.filter(e=>e.kind===section&&(section!=='game'||!shelves.ids||shelves.ids.has(e.id))&&(filter==='Todos'||(section==='game'?gamingGroup(e)===filter:effectiveStatus(e)===filter))&&(platform==='Todas'||e.platform===platform)&&e.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
const gamingEntries=entries.filter(e=>e.kind==='game'&&(platform==='Todas'||e.platform===platform));
const sortedGames=sortGames(filtered,gameSort);
const pageCount=Math.max(1,Math.ceil(sortedGames.length/24));
const currentPage=Math.min(gamePage,pageCount);
const pageGames=sortedGames.slice((currentPage-1)*24,currentPage*24);
function changeGamePage(page:number){setGamePage(page);document.getElementById('library-results')?.scrollIntoView({block:'start'});}
const feed=buildFeed(activity,animeArchive,12,writing?.log,entries);
const badgeList=badges(entries,animeArchive,activity,log,writing,bunker),teaser=nextBadge(badgeList);
function showBadges(){navigate('report');window.setTimeout(()=>document.getElementById('badges-title')?.scrollIntoView({behavior:'smooth',block:'start'}),120);}
function showHunt(){navigate('chronicle');window.setTimeout(()=>document.getElementById('hunt-title')?.scrollIntoView({behavior:'smooth',block:'start'}),160);}
function showLevel(){navigate('report');window.setTimeout(()=>document.getElementById('level-title')?.scrollIntoView({behavior:'smooth',block:'start'}),120);}
function showMissions(){navigate('home');window.setTimeout(()=>document.getElementById('missions-title')?.scrollIntoView({behavior:'smooth',block:'start'}),120);}
// Weekly missions and the NEXUS level: pure functions of the loaded data, recomputed only when it changes.
const missions=useMemo(()=>[...(signedIn&&activity?weeklyMissions(new Date(),{games:activity.games,anime:animeArchive,activity,entries,writing:writing?.log}):[]),...(signedIn&&activity&&bunker?[bunkerMissionCard(new Date(),bunker)]:[]),...(signedIn&&activity?[movieMissionCard(new Date(),entries)].filter(m=>m!==null):[])],[signedIn,activity,animeArchive,entries,writing,bunker]);
const missionsDone=useMemo(()=>(activity?missionsCompleted(new Date(),{games:activity.games,anime:animeArchive,activity,entries,writing:writing?.log}):0)+bunkerMissionsCompleted(new Date(),bunker)+movieMissionsCompleted(new Date(),entries),[activity,animeArchive,entries,writing,bunker]);
const level=nexusLevel(entries,animeArchive,badgeList,missionsDone,writing,bunker);
const ready=signedIn&&!loading&&!!activity&&!!animeArchive&&!!log&&!!writing&&entries.length>0;
// Level up: compared with the highest level this browser has seen, only once everything is loaded.
// While Steam is reviewing (the first review downloads the whole achievement log) it waits, so it celebrates once.
useEffect(()=>{if(!ready||steamSyncing)return;try{const seen=Number(localStorage.getItem('nexus-level')||0);if(seen&&level.level>seen){setLevelUp({level:level.level,rank:level.rank,newRank:rankFor(seen)!==level.rank});confetti({y:.3});sfx.level();}if(!seen||level.level>seen)localStorage.setItem('nexus-level',String(level.level));}catch{/* private mode */}},[ready,steamSyncing,level.level,level.rank]);
// A mission completed since the last visit gets its moment (never on the very first visit).
const missionState=missions.map(m=>m.id+(m.done?'+':'')).join();
useEffect(()=>{if(!ready||!missions.length)return;try{const week=missions[0].id.split(':')[0];const stored=JSON.parse(localStorage.getItem('nexus-missions')||'null') as {week:string;done:string[]}|null;const seen=stored?.week===week?stored.done:[];const done=missions.filter(m=>m.done);const fresh=done.filter(m=>!seen.includes(m.id));if(stored&&fresh.length){setMessage(fresh.length===1?'¡Misión completada! «'+fresh[0].title+'» · +'+fresh[0].xp+' XP':'¡'+fresh.length+' misiones completadas! +'+fresh.reduce((n,m)=>n+m.xp,0)+' XP');confetti({y:.25,count:90});sfx.land();}localStorage.setItem('nexus-missions',JSON.stringify({week,done:done.map(m=>m.id)}));}catch{/* private mode */}},[ready,missionState]);// eslint-disable-line react-hooks/exhaustive-deps
const spot=spotlight(entries,activity,animeArchive),pulseData=pulse(entries,animeArchive),perfect=perfectShelf(entries);
const hasLibrary=entries.length>0||!!animeArchive?.library.length;
const compactHome=signedIn&&hasLibrary&&!expandedHome;
// Only warm the next shelf. Visible covers load through Picture and the browser cache.
const upcoming=section==='game'&&gameView==='library'
 ? sortedGames.slice(currentPage*24,currentPage*24+8)
 : section==='home'?perfect.slice(0,6):[];
const warmUrls=upcoming.flatMap(e=>artworkCandidates(e.cover,e.platform==='Steam'?e.appid:undefined).slice(0,1)).join('\n');
useEffect(()=>{
 if(signedIn&&warmUrls)imageQueue.current?.add(warmUrls.split('\n'));
},[signedIn,warmUrls]);
const weekHours=activity?playtimeSummary(activity.games).weekHours:0;
const watchingCount=(animeArchive?.library||[]).filter(x=>x.personal.status==='Viendo'||x.personal.status==='Reviendo').length;
const worldLive=(kind:Entry['kind'])=>kind==='game'?(weekHours>0?'+'+formatDuration(weekHours)+' esta semana':pulseData.perfect?pulseData.perfect+' al 100 %':''):kind==='anime'?(!animeArchive?'':watchingCount?watchingCount+' en curso':pulseData.episodes.toLocaleString('es-ES')+' episodios vistos'):(pulseData.characters?pulseData.characters+' personajes':'');
function openBot(){navigate('lol');setLolTab('bot');history.replaceState({s:'lol'},'','/?s=lol&t=bot');}
const actions:Action[]=[
 {id:'control',label:'Personalizar NEXUS',hint:'Colores, tamaño y orden del Archivo',keywords:'ajustes aspecto tema',run:()=>setPanel('settings')},
 {id:'assistant',label:'NEXUS AI',hint:'Consultar tu archivo',keywords:'inteligencia artificial ia gemma chat',run:()=>setPanel('ai')},
 {id:'go-home',label:'Ir a Archivo',hint:'Portada y actividad',keywords:'inicio portada',run:()=>navigate('home')},
 {id:'go-favorites',label:'Ver juegos favoritos',hint:'Gaming · Favoritos',keywords:'estrella favoritos juegos',run:()=>{navigate('game');selectShelf('favorites');}},
 {id:'go-game',label:'Ir a Gaming',hint:'Biblioteca, actividad y logros',keywords:'juegos steam',run:()=>navigate('game')},
 {id:'go-movie',label:'Ir a Películas',hint:'Lo que has visto y lo que te queda por ver',keywords:'peliculas cine films ver',run:()=>navigate('movie')},
 {id:'go-discipline',label:'Ir a Disciplina',hint:'Bunker Diario: racha, peso y entrenamiento',keywords:'bunker habitos disciplina peso ejercicio racha',run:()=>navigate('discipline')},
 {id:'go-routine',label:'Ir a Rutina',hint:'Lo que haces en el PC: tu día, capturas y tu semana tipo',keywords:'rutina observador pc capturas pantalla dia semana horario habitos ia',run:()=>navigate('routine')},
 {id:'go-anime',label:'Ir a Anime',hint:'Tu biblioteca de anime',keywords:'series temporadas',run:()=>navigate('anime')},
 {id:'go-story',label:'Ir a Historias',hint:'Tus historias y personajes',keywords:'pdf escribir leer',run:()=>navigate('story')},
 {id:'go-chronicle',label:'Abrir la Crónica',hint:'Cada logro con su fecha: calendario, platinos y rarezas',keywords:'calendario historial logros fechas cronologia platinos',run:()=>navigate('chronicle')},
 {id:'hunt',label:'Guía de caza',hint:'Los logros pendientes más fáciles',keywords:'logros faciles pendientes cazar siguiente',run:()=>showHunt()},
 {id:'go-report',label:'Ver el informe',hint:'Tu año en NEXUS-R',keywords:'resumen anual estadisticas',run:()=>navigate('report')},
 {id:'perfect',label:'Ver juegos al 100 %',hint:'Gaming filtrado por logros completos',keywords:'completados trofeos vitrina',run:()=>{navigate('game');setFilter('100 %');}},
 ...(steamConfigured?[{id:'sync',label:'Sincronizar Steam ahora',hint:'Biblioteca, horas y revisión completa de logros',keywords:'actualizar',run:()=>{navigate('game');void runSavedSync();}}]:[]),
 {id:'add-game',label:'Añadir juego de PlayStation',hint:'Nueva ficha manual',keywords:'ps5 ps4 nuevo crear',run:()=>add('game')},
 {id:'new-story',label:'Nueva historia',hint:'Empieza una historia',keywords:'crear escribir',run:()=>add('story')},
 {id:'data',label:'Tus datos',hint:'Copia completa y archivos sin usar',keywords:'backup copia seguridad limpiar',run:()=>setDataCare(true)},
 {id:'lol',label:'Ruleta LoL',hint:'Campeón, build y equipos de League of Legends al azar',keywords:'league of legends lol campeon build equipos ruleta riot',run:()=>navigate('lol')},
 {id:'bot',label:'Nexus-R en Discord',hint:'El bot de partidas: estado, comandos e invitación',keywords:'discord bot nexus servidor partidas lol league invitar',run:()=>openBot()},
 {id:'bot-invite',label:'Invitar a Nexus-R a un servidor',hint:'Abre Discord para añadir el bot a un servidor',keywords:'discord bot invitar añadir anadir servidor',run:()=>{window.open(botInviteUrl(),'_blank','noopener,noreferrer');}},
 {id:'guide',label:'Abrir la guía',hint:'Cómo usar NEXUS y dónde poner tus datos',keywords:'ayuda tutorial como usar datos donde guia',run:()=>setGuide(true)},
 {id:'connections',label:'Conexiones',hint:'Steam, PlayStation, móvil y Discord',keywords:'clave api psn movil telefono tailscale qr emparejar discord bot',run:()=>setConnections(true)},
 {id:'roulette',label:'¿A qué juego hoy?',hint:'Ruleta del backlog',keywords:'ruleta aleatorio sorpresa elegir',run:()=>{navigate('game');setRoulette(true);}},
 ...(perfect.length?[{id:'cinema',label:'Modo cine',hint:'Tus juegos al 100 % a pantalla completa',keywords:'presentacion salvapantallas trofeos',run:()=>setCinema(true)}]:[]),
 {id:'badges',label:'Ver mis insignias',hint:'Los logros de tu archivo',keywords:'medallas niveles',run:()=>showBadges()},
 {id:'universe',label:'Explorar mi universo',hint:'Todo tu archivo como una galaxia',keywords:'galaxia mapa estrellas espacio',run:()=>setUniverse(true)},
 {id:'recap',label:'Ver mi NEXUS Recap',hint:'Tu archivo en historias y una tarjeta para descargar',keywords:'resumen wrapped tarjeta anual',run:()=>setRecap(true)},
 {id:'missions',label:'Ver misiones de la semana',hint:'Retos que dan XP',keywords:'retos objetivos semana xp',run:()=>showMissions()},
 {id:'level',label:'Ver mi nivel NEXUS',hint:'Nivel '+level.level+' · '+level.rank,keywords:'xp rango experiencia',run:()=>showLevel()},
 {id:'sound',label:sound?'Silenciar NEXUS':'Activar sonido',hint:'Efectos sintetizados, sin archivos de audio',keywords:'audio sonido volumen efectos',run:()=>setSoundOn(s=>!s)},
 {id:'arcade',label:arcade?'Desactivar modo arcade':'Modo arcade',hint:'Secreto: ↑↑↓↓←→←→BA',keywords:'konami retro crt',run:()=>setArcade(a=>!a)},
];
// Ambient glow: the page takes the colour of the latest game's artwork (same-origin images only, so a canvas can read them).
const ambientGame=spot.game?.entry;
useEffect(()=>{
 if(!ambientGame)return;
 const urls=(ambientGame.platform==='Steam'&&ambientGame.appid?heroCandidates(ambientGame.cover,ambientGame.appid):coverCandidates(ambientGame.cover)).filter(u=>u.startsWith('/'));
 let cancelled=false;
 const tryNext=(i:number)=>{
  if(cancelled||i>=urls.length)return;
  const img=new Image();img.decoding='async';
  img.onerror=()=>tryNext(i+1);
  img.onload=()=>{
   if(cancelled)return;
   try{const canvas=document.createElement('canvas');canvas.width=48;canvas.height=24;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;ctx.drawImage(img,0,0,48,24);
    const color=vividColor(ctx.getImageData(0,0,48,24).data);if(color)document.documentElement.style.setProperty('--ambient',color.join(', '));}catch{/* keep the NEXUS red */}
  };
  img.src=urls[i];
 };
 tryNext(0);return()=>{cancelled=true;};
},[ambientGame?.id]);
const entryPlatform=new Map(entries.map(e=>[e.id,e.platform]));
const stats=(kind:Entry['kind'])=>kind==='anime'&&animeArchive?groups(animeArchive.library).length:entries.filter(e=>e.kind===kind).length;
const cards=(items:Entry[],latest=false)=><div className={'card-grid '+(section==='game'?'gaming-grid':'')+(latest?' latest-grid':'')}>{items.map(e=><div key={e.id} className={e.kind==='game'?'gs-card':'gs-other'}><button className={'entry-card '+(e.kind==='game'?'game-card':'')+(e.kind==='game'&&isPerfect(e)?' holo':'')} key={e.id} onClick={()=>{if(e.kind==='story'){window.location.assign('/stories?story='+e.id);return;}if(e.kind==='anime'){navigate('anime');return;}setError('');setDetail(e);}}>{e.kind==='game'&&isPerfect(e)&&<span className="holo-foil" aria-hidden="true"/>}<div className="cover"><Picture src={e.cover} title={e.title} appid={e.platform==='Steam'?e.appid:undefined}/><span className={'status '+((e.kind==='game'?isPerfect(e):effectiveStatus(e)==='Completado')?'done':'')}>{e.kind==='game'?gamingGroup(e):effectiveStatus(e)}</span>{e.rating>0&&<b className="rating">{e.rating.toFixed(1)}</b>}</div><div className="card-meta"><small>{e.kind==='game'?e.platform:e.kind==='anime'?e.seasons.length+' temporadas':e.genre||'Historia original'}</small><ArrowUpRight size={15}/></div><h3 title={e.title}>{e.title}</h3><p>{e.kind==='game'?formatHours(e.hours)+' h jugadas'+(e.platform==='Steam'?' · '+achievementLabel(e):''):e.kind==='anime'?e.seasons.reduce((n,s)=>n+s.watched,0)+' episodios vistos':e.pdf?'PDF disponible':'En construcción'}</p></button>{signedIn&&e.kind==='game'&&<ShelfActions s={shelves} game={e}/>}</div>)}</div>;
const visibleWidgets=prefs.order.filter(id=>!prefs.hidden.includes(id));
const [showMore,setShowMore]=useState(false);
const focusHome=prefs.minimal&&compactHome&&visibleWidgets.length>1;
const [filtersOpen,setFiltersOpen]=useState(false);
const narrowed=filter!=='Todos'||platform!=='Todas'||gameSort!=='title'||!!shelves.active;
const homeCards:Record<Widget,ReactNode>={
 now:signedIn&&<Spotlight data={spot} open={openTarget}/>,
 totals:signedIn&&<PulseStrip data={pulseData}/>,
 badge:signedIn&&<BadgeTeaser badge={teaser} open={showBadges}/>,
 memories:signedIn&&<ThisDayTeaser log={log} entries={entries} open={()=>navigate('chronicle')}/>,
 habits:signedIn&&<BunkerTeaser data={bunker} open={()=>navigate('discipline')}/>,
 missions:signedIn&&<MissionBoard missions={missions} now={new Date()}/>,
 worlds:<><div className="section-heading"><h2>Tres mundos. <span>Un mismo ADN.</span></h2><span className="mono">ARCHIVO / 001—003</span></div><div className="worlds">{([{kind:'game',title:'GAMING',copy:'Cada partida deja una marca.',tag:'STEAM + PLAYSTATION',Icon:Gamepad2},{kind:'anime',title:'ANIME',copy:'Un universo detrás de cada portada.',tag:'SERIES + TEMPORADAS',Icon:Flame},{kind:'story',title:'HISTORIAS',copy:'Mis reglas. Mis personajes. Mi mundo.',tag:'ORIGINALES + PDF',Icon:BookOpen}] as const).map((w,i)=><button className={'world world-'+w.kind} key={w.kind} onClick={()=>navigate(w.kind)}><div className="world-top"><span>0{i+1} / {w.tag}</span><ArrowUpRight size={20}/></div><w.Icon className="world-icon" strokeWidth={.8}/><div className="world-bottom"><span className="world-count">{String(stats(w.kind)).padStart(2,'0')} <small>{w.kind==='game'?'juegos':w.kind==='anime'?'series':'historias'}</small></span><h3>{w.title}</h3><p>{w.copy}</p>{signedIn&&worldLive(w.kind)&&<small className="world-live"><i/>{worldLive(w.kind)}</small>}</div></button>)}</div></>,
 feed:signedIn&&<ArchiveFeed items={feed} loading={!activity} open={openTarget}/>,
 perfect:signedIn&&<PerfectShelf games={perfect} open={openTarget} seeAll={()=>{navigate('game');setFilter('100 %');}} cinema={()=>setCinema(true)}/>,
};
return <div className="app">
{shelves.editing&&<ShelfEditor s={shelves} games={libraryGames} select={selectShelf}/>}
{signedIn&&panel&&<ControlCenter initial={panel} prefs={prefs} update={updatePrefs} close={()=>setPanel(null)} open={openTarget}
 sources={{entries,anime:animeArchive,writing,activity}} unavailable={!archiveReady}/>}

<aside className="sidebar" inert={!!editor||!!detail||connections||dataCare||roulette||cinema||universe||recap||guide}><a className="brand" href="#" onClick={e=>{e.preventDefault();navigate('home');}}><span className="brand-icon">N</span>NEXUS<span>-R</span><i/></a>{signedIn&&entries.length>0?<SidebarLevel data={level} open={showLevel} name={profile.name}/>:<div className="owner"><div className="avatar">{(profile.name.charAt(0)||'N').toUpperCase()}<span>↗</span></div><div><b>{profile.name}</b><small>PLAYER / CREATOR</small></div></div>}<span className="nav-caption">MI UNIVERSO</span><WorldNav current={section} navigate={navigate}/><div className="side-bottom"><div className="side-quote">NO ES UNA COLECCIÓN.<br/><b>ES MI HISTORIA.</b></div><button className="connection-button" onClick={()=>setGuide(true)}><CircleHelp size={17}/> Guía <ArrowUpRight size={15}/></button><button className="connection-button" onClick={()=>setDataCare(true)}><HardDrive size={17}/> Tus datos <ArrowUpRight size={15}/></button><button className="connection-button" onClick={()=>setConnections(true)}><Settings2 size={17}/> Conexiones <ArrowUpRight size={15}/></button><div className="private"><Shield size={13}/> ARCHIVO PRIVADO</div></div></aside>
<div className="workspace" inert={!!editor||!!detail||connections||dataCare||roulette||cinema||universe||recap}><header className="topbar"><div className="breadcrumb">NEXUS-R <span>/</span> {labels[section].toUpperCase()}</div><div className="top-actions">{signedIn&&<GlobalSearch entries={entries} anime={animeArchive} open={openTarget} actions={actions}/>}{prefs.minimal&&signedIn?<>
 <button className="nx-tool nx-ai" title="NEXUS AI" aria-label="NEXUS AI" onClick={()=>setPanel('ai')}><Sparkles size={17}/></button>
 <QuietMenu label="Opciones de NEXUS" icon={<Settings2 size={18}/>}>
  <button onClick={()=>setPanel('settings')}><Palette size={16}/>Personalizar</button>
  <button onClick={()=>setSoundOn(v=>!v)}>{sound?<Volume2 size={16}/>:<VolumeX size={16}/>}{sound?'Silenciar':'Activar sonido'}</button>
  <button onClick={()=>setDataCare(true)}><HardDrive size={16}/>Tus datos</button>
  <button onClick={()=>setConnections(true)}><Settings2 size={16}/>Conexiones</button>
  <button onClick={()=>setGuide(true)}><CircleHelp size={16}/>Guía</button>
 </QuietMenu>
 </>:<>{signedIn&&<button className="sound-toggle" aria-pressed={sound} aria-label={sound?'Silenciar NEXUS':'Activar sonido'} title={sound?'Sonido activado':'Sonido desactivado'} onClick={()=>{setSoundOn(s=>!s);if(!sound){setSound(true);sfx.open();}}}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}</button>}<button className="sound-toggle" aria-label="Abrir la guía" title="Guía: cómo usar NEXUS" onClick={()=>setGuide(true)}><CircleHelp size={17}/></button>{signedIn&&<><button className="nx-tool" title="Personalizar NEXUS" aria-label="Personalizar NEXUS" onClick={()=>setPanel('settings')}><Palette size={17}/></button><button className="nx-tool nx-ai" title="NEXUS AI" aria-label="NEXUS AI" onClick={()=>setPanel('ai')}><Sparkles size={16}/><span>AI</span></button></>}{signedIn?<button className="avatar small" onClick={()=>setConnections(true)} aria-label="Abrir conexiones">{profile.name.charAt(0).toUpperCase()}</button>:<a href="/signin-with-chatgpt?return_to=/" className="login">Entrar <ArrowUpRight size={14}/></a>}</>}</div></header>
<main>
{signedIn&&(loading||steamSyncing||steamError)&&<div className="startup-status" role="status"><span>{loading?'Cargando tu archivo…':'Archivo cargado'}</span><span>{steamSyncing?(achievementProgress||'Actualizando Steam…'):steamError?'Steam requiere atención':steamConfigured?'Steam conectado':steamLoaded?'Steam sin conectar':'Comprobando conexión…'}</span>{steamSyncing&&scanProgress&&scanProgress.total>0&&<progress aria-label="Actualización automática de Steam" value={scanProgress.checked} max={scanProgress.total}/>}</div>}
{signedIn&&section!=='game'&&steamError&&<p className="form-error" role="alert">{steamError}<button onClick={()=>void runSavedSync(true)}>Reintentar</button></p>}
{error&&<div className="notice error" role="alert">{error}<button onClick={()=>void refresh()}>Reintentar</button><button aria-label="Cerrar aviso" onClick={()=>setError('')}><X size={16}/></button></div>}
{message&&<div className="notice" role="status">{message}<button aria-label="Cerrar aviso" onClick={()=>setMessage('')}><X size={16}/></button></div>}
{section==='home'?<>
{compactHome?<section className="return-home">
 <div><div className="eyebrow"><span/> TU ARCHIVO</div><h1>Hola, {profile.name}<span className="red">.</span></h1></div>
 {prefs.minimal?<QuietMenu label="Opciones del archivo">
 <button onClick={()=>setUniverse(true)}>Mi universo</button>
 <button onClick={()=>setRecap(true)}>Mi recap {new Date().getFullYear()}</button>
 <button onClick={()=>setExpandedHome(true)}>Ver portada</button>
 </QuietMenu>:<div className="return-actions">
 <button className="primary" onClick={()=>setUniverse(true)}>MI UNIVERSO <ArrowUpRight size={16}/></button>
 <button className="outline" onClick={()=>setRecap(true)}><Sparkles size={16}/> MI RECAP {new Date().getFullYear()}</button>
 <button className="return-toggle" onClick={()=>setExpandedHome(true)}>Ver portada</button>
 </div>}
</section>:<>
{signedIn&&hasLibrary&&<button className="return-toggle" onClick={()=>setExpandedHome(false)}>Volver a la vista compacta</button>}
<section className="hero" onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--mx',((e.clientX-r.left)/r.width-.5).toFixed(3));e.currentTarget.style.setProperty('--my',((e.clientY-r.top)/r.height-.5).toFixed(3));}} onMouseLeave={e=>{e.currentTarget.style.setProperty('--mx','0');e.currentTarget.style.setProperty('--my','0');}}><div className="hero-copy"><div className="eyebrow"><span/> EL ARCHIVO DE {profile.name.toUpperCase()} · VOL. 01</div><h1>TODO LO QUE<br/><em>ME DEFINE.</em></h1><p>Los juegos que vivo. Los mundos que descubro.<br/>Las historias que todavía no existen.</p><div className="hero-actions"><button className="primary" onClick={()=>signedIn&&entries.length?setUniverse(true):navigate('game')}>EXPLORAR MI UNIVERSO <ArrowUpRight size={18}/></button>{signedIn&&entries.length>0&&<button className="outline" onClick={()=>setRecap(true)}><Sparkles size={16}/> MI RECAP {new Date().getFullYear()}</button>}</div><div className="hero-foot"><span>GAMING</span><i/><span>ANIME</span><i/><span>CREACIÓN</span></div></div><div className="hero-symbol"><span className="symbol-label">N / R — SIN LÍMITES</span><Mark/><span className="symbol-bottom">EST. 2026 <span>独自の世界</span></span></div></section></>}
{signedIn&&<BackupWarning open={()=>setDataCare(true)}/>}{signedIn&&profile.saved===false&&!loading&&!error&&animeArchive&&!hasLibrary&&<WelcomeCard profile={profile} saved={p=>{setProfile(p);if(!guideSeen())setGuide(true);}}/>}
{visibleWidgets.slice(0,focusHome&&!showMore?1:undefined).map(id=><Fragment key={id}>{homeCards[id]}</Fragment>)}
{focusHome&&<button className="quiet-more" aria-expanded={showMore} onClick={()=>{if(showMore)window.scrollTo(0,0);setShowMore(!showMore);}}>{showMore?'Mostrar menos':'Ver el resto del archivo'}<ChevronDown size={16}/></button>}
{loading?<div className="empty compact"><LoaderCircle className="spin"/> Abriendo el archivo…</div>:!hasLibrary&&<div className="start-panel"><div className="start-num">00<span>→</span>01</div><div><h3>Toda historia tiene un primer registro.</h3><p>Conecta Steam, añade tu primer anime o empieza a construir una historia.</p></div><button className="outline" onClick={()=>setConnections(true)}>EMPEZAR <ArrowRight size={17}/></button></div>}
</>:section==='lol'?<LolRoulette key={lolTab||'ruleta'} start={lolTab} signedIn={signedIn}/>:section==='movie'?<Movies key={movieFocus||'list'} focus={movieFocus} unfocus={()=>setMovieFocus(null)} movies={entries.filter(e=>e.kind==='movie')} order={entries.map(e=>e.id)} signedIn={signedIn} saved={e=>setEntries(old=>[e,...old.filter(x=>x.id!==e.id)])} removed={id=>setEntries(old=>old.filter(x=>x.id!==id))}/>:section==='discipline'?(signedIn?<Discipline data={bunker} live={bunkerLive} cloud={bunkerCloud} reload={loadBunker} now={new Date()}/>:<div className="empty"><h2>Entra para ver tu disciplina.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/?s=discipline">Entrar</a></div>):section==='routine'?(signedIn?<Routine/>:<div className="empty"><h2>Entra para ver tu rutina.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/?s=routine">Entrar</a></div>):section==='chronicle'?(signedIn?<Chronicle entries={entries} log={log} open={openTarget} syncing={steamSyncing} progress={scanProgress}/>:<div className="empty"><h2>Inicia sesión para ver tu crónica.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/?s=chronicle">Entrar</a></div>):section==='report'?(signedIn?<><button className="recap-banner" onClick={()=>setRecap(true)} disabled={!entries.length}><span><small>NEXUS RECAP · {new Date().getFullYear()}</small><b>Tu archivo contado en historias</b><em>Horas, podio, logros, anime, tu clase NEXUS y una tarjeta para descargar.</em></span><Sparkles size={28}/></button><YearReport entries={entries} activity={activity} anime={animeArchive} log={log} writing={writing?.log} loading={loading||!activity} open={openTarget}/><LevelPanel data={level}/><BadgeGrid list={badgeList}/></>:<div className="empty"><h2>Inicia sesión para ver tu informe.</h2><a className="primary" href="/signin-with-chatgpt?return_to=/">Entrar</a></div>):<>
{prefs.minimal&&section==='game'?<div className="quiet-heading"><h1>Gaming<span>.</span></h1>
 <QuietMenu label="Opciones de Gaming">
 {signedIn&&<button onClick={()=>setRoulette(true)}><Dices size={16}/>¿A qué juego hoy?</button>}
 <button onClick={()=>add('game')}><Plus size={16}/>Añadir juego</button>
 {signedIn&&<button disabled={!shelves.ready||shelves.busy} onClick={()=>shelves.setEditing({})}><Plus size={16}/>Nueva colección</button>}
 </QuietMenu></div>:<div className="collection-heading"><div><div className="eyebrow">ARCHIVO / {section==='game'?'01':section==='anime'?'02':'03'}</div><h1>{labels[section]}<span>.</span></h1><p>{section==='game'?'Una biblioteca. Dos plataformas. Todas mis partidas.':section==='anime'?'Todas las temporadas. Una sola portada.': 'Historias propias. Universos sin permiso.'}</p></div>{section==='game'&&signedIn&&<button className="outline roulette-open" onClick={()=>setRoulette(true)}><Dices size={17}/> ¿A QUÉ JUEGO HOY?</button>}<button className="primary" onClick={()=>add(section)}><Plus size={18}/> {section==='game'?'AÑADIR JUEGO':section==='anime'?'AÑADIR ANIME':'NUEVA HISTORIA'}</button></div>}
{section==='game'&&<div className="game-switch" role="group" aria-label="Vista de Gaming">
 <button aria-pressed={gameView==='library'} onClick={()=>setGameView('library')}>Biblioteca <small>{gamingEntries.length}</small></button>
 <button aria-pressed={gameView==='stats'} onClick={()=>setGameView('stats')}>Actividad y estadísticas{platform!=='Todas'?' · '+platform:''}</button>
</div>}
{section==='game'&&gameView==='stats'?<>
{section==='game'&&<GamingArtwork entries={entries} edit={x=>{setError('');setEditor(structuredClone(x));}}/>}{section==='game'&&<div className="integration-strip"><span><i/> STEAM · {profile.name}</span><button disabled={steamSyncing} onClick={()=>steamConfigured?void runSavedSync():setConnections(true)}>{steamSyncing?'Actualizando…':steamConfigured?'Sincronizar ahora':'Conectar Steam'} <ArrowUpRight size={14}/></button>{steamConfigured&&entries.some(e=>e.platform==='Steam'&&e.achievements?.state==='unavailable')&&<button disabled={steamSyncing} onClick={()=>void runSavedSync(false,true,true)}>Reintentar no verificados</button>}<small>{lastSync?'Última actualización: '+new Date(lastSync).toLocaleString('es-ES'):'Sin sincronización guardada'}</small><span className="divider"/>{profile.psn&&<a href={'https://psnprofiles.com/'+encodeURIComponent(profile.psn)} target="_blank" rel="noreferrer">PSNPROFILES · {profile.psn} <ExternalLink size={13}/></a>}<small>PlayStation: registro manual</small></div>}
{section==='game'&&steamConfigured&&<p className="hint" role="status">{achievementProgress||'Los logros se comprueban al entrar en NEXUS-R y se mantienen actualizados en segundo plano.'} · Sincronizar ahora revisa toda la biblioteca por lotes consecutivos. Mantén la página abierta hasta terminar.</p>}
{section==='game'&&scanProgress&&scanProgress.total>0&&<div className="scan-progress"><progress aria-label="Progreso de revisión de biblioteca" value={scanProgress.checked} max={scanProgress.total}/><span>{scanProgress.checked} / {scanProgress.total} revisados</span></div>}
{section==='game'&&steamError&&<p className="form-error" role="alert">{steamError}</p>}
{section==='game'&&signedIn&&<GamingActivity platform={platform} events={activity?activity.games.filter(e=>platform==='Todas'||(entryPlatform.get(e.game)??(e.source==='steam'?'Steam':'PlayStation'))===platform):null} entries={entries} onOpen={e=>{setError('');setDetail(e);}}/>}
{section==='game'&&<GamingDashboard entries={gamingEntries} onOpen={e=>{setError('');setDetail(e);}} onFilter={value=>{shelves.setActive('');setFilter(value);setQuery('');setGamePage(1);setGameView('library');document.querySelector('.game-switch')?.scrollIntoView({block:'center'});}} filter={filter}/>}
</>:<>
{prefs.minimal&&section==='game'&&<div className="quiet-tools">
 <label className="search"><Search size={16}/><input aria-label="Buscar en el archivo" placeholder="Buscar juegos…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <button aria-expanded={filtersOpen} aria-controls="game-filters" onClick={()=>setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={16}/>Filtros y colecciones</button>
 </div>}
 {prefs.minimal&&section==='game'&&narrowed&&<div className="quiet-active"><span>{[shelves.active==='favorites'?'Favoritos':shelves.data.lists.find(l=>l.id===shelves.active)?.name,filter==='Todos'?'':filter,platform==='Todas'?'':platform,gameSort==='title'?'':gamingSorts[gameSort]].filter(Boolean).join(' · ')}</span><button aria-label="Quitar filtros" onClick={()=>{selectShelf('');setGameSort('title');}}><X size={15}/></button></div>}
 {prefs.minimal&&section==='game'&&!filtersOpen&&shelves.error&&<div role="alert" className="gs-error">{shelves.error} <button onClick={()=>void shelves.reload()}>Recargar</button></div>}
 <div id="game-filters" className="quiet-filters" hidden={prefs.minimal&&section==='game'&&!filtersOpen}>
 {signedIn&&section==='game'&&<ShelfBar s={shelves} games={libraryGames} select={selectShelf}/>}
<div className="filters"><div className="pills">{['Todos',...(section==='game'?gamingGroups:statuses)].map(s=><button key={s} className={filter===s?'selected':''} onClick={()=>setFilter(s)}>{s}</button>)}</div><div className="search-group">{section==='game'&&<select aria-label="Ordenar juegos" value={gameSort} onChange={e=>setGameSort(e.target.value as GamingSort)}>{Object.entries(gamingSorts).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>}{section==='game'&&<select aria-label="Plataforma" value={platform} onChange={e=>setPlatform(e.target.value)}><option>Todas</option><option>Steam</option><option>PlayStation</option></select>}{(!prefs.minimal||section!=='game')&&<label className="search"><Search size={16}/><input aria-label="Buscar en el archivo" placeholder="Buscar en el archivo..." value={query} onChange={e=>setQuery(e.target.value)}/></label>}</div></div>
</div>
<div className="result-count" id="library-results">{filtered.length} REGISTROS {section==='game'&&filtered.length>0&&(' · '+((currentPage-1)*24+1)+'–'+Math.min(currentPage*24,filtered.length)+' · '+gamingSorts[gameSort])} {section==='anime'&&' / TEMPORADAS AGRUPADAS'}</div>
{loading?<div className="empty"><LoaderCircle className="spin"/> Cargando…</div>:filtered.length?cards(section==='game'?pageGames:filtered) :section==='game'&&shelves.active?<div className="empty"><h2>{query||filter!=='Todos'||platform!=='Todas'?'No hay coincidencias.':shelves.active==='favorites'?'Elige tus favoritos.':'Esta colección está vacía.'}</h2><p>Marca la estrella de un juego o usa Colecciones para organizarlo.</p><button className="outline" onClick={()=>selectShelf('')}>Ver todos los juegos</button></div>:<div className="empty"><div className="empty-glyph">{section==='game'?<Gamepad2/>:section==='anime'?<Flame/>:<BookOpen/>}</div><h2>{query||filter!=='Todos'||platform!=='Todas'?'No hay coincidencias.':'Tu próximo universo empieza aquí.'}</h2><p>{query||filter!=='Todos'||platform!=='Todas'?'Prueba otro título o cambia los filtros.':section==='game'?'Importa tus juegos de Steam o añade tus juegos de PlayStation.':section==='anime'?'Crea una serie y añade sus temporadas dentro de la misma ficha.':'Sube tu PDF y da vida a la portada, la sinopsis y los personajes.'}</p><button className="outline" onClick={()=>section==='game'?setConnections(true):add(section)}>{section==='game'?'CONECTAR STEAM':section==='anime'?'CREAR MI PRIMER ANIME':'CREAR MI PRIMERA HISTORIA'} <Plus size={16}/></button></div>}
{section==='game'&&pageCount>1&&<nav className="library-pagination" aria-label="Páginas de juegos"><button className="outline" disabled={currentPage<=1} onClick={()=>changeGamePage(currentPage-1)}>Anterior</button><span>Página {currentPage} de {pageCount}</span><button className="outline" disabled={currentPage>=pageCount} onClick={()=>changeGamePage(currentPage+1)}>Siguiente</button></nav>}
</>}
</>}
<footer><span>NEXUS<span className="red">-R</span> <small>EL ARCHIVO PERSONAL DE {profile.name.toUpperCase()}</small></span><small>JUGAR. DESCUBRIR. CREAR. <span className="red">↗</span></small></footer>
</main></div>
{roulette&&<BacklogRoulette entries={entries} close={()=>setRoulette(false)} open={e=>{setRoulette(false);setError('');setDetail(e);}}/>}
{cinema&&<Cinema games={perfect} close={()=>setCinema(false)} open={e=>{setCinema(false);setError('');setDetail(e);}}/>}
{universe&&<Universe entries={entries} anime={animeArchive} close={()=>setUniverse(false)} open={openTarget}/>}
{recap&&<Recap data={recapData(new Date().getFullYear(),entries,animeArchive,activity,badgeList,level,log,writing)} name={profile.name} close={()=>setRecap(false)}/>}
{levelUp&&<LevelUp {...levelUp} close={()=>setLevelUp(null)}/>}
{dataCare&&<div className="overlay"><section className="modal data-modal" role="dialog" aria-modal="true" aria-labelledby="data-title"><button className="close" aria-label="Cerrar tus datos" onClick={()=>setDataCare(false)}><X/></button><div className="eyebrow">CUIDAR TU ARCHIVO</div><h2 id="data-title">Tus datos<span className="red">.</span></h2>{signedIn?<DataCare/>:<p><a className="primary" href="/signin-with-chatgpt?return_to=/">Iniciar sesión</a></p>}</section></div>}
{guide&&<Tutorial close={closeGuide} go={(t:GuideTarget)=>{closeGuide();if(t.startsWith('/'))window.location.assign(t);else if(t==='connections')setConnections(true);else if(t==='data')setDataCare(true);else navigate(t as Section);}}/>}{connections&&<div className="overlay"><section className="modal connection-modal" role="dialog" aria-modal="true" aria-labelledby="connections-title"><button className="close" aria-label="Cerrar conexiones" disabled={busy} onClick={()=>{setConnections(false);setKey('');}}><X/></button><div className="eyebrow">ENLAZAR UNIVERSOS</div><h2 id="connections-title">Conexiones<span className="red">.</span></h2>{!signedIn?<p><a className="primary" href="/signin-with-chatgpt?return_to=/">Iniciar sesión</a></p>:<><form onSubmit={sync}><fieldset className="editor-fields" disabled={busy||steamSyncing||!steamLoaded}><h3><Gamepad2 size={20}/> Steam / {profile.name}</h3><p>Al entrar en NEXUS-R se revisa tu biblioteca completa. Después, los juegos y horas se actualizan cada 15 minutos mientras la web esté abierta. Tus notas y estados se conservan.</p><label>STEAM ID<input value={steamId} disabled={steamConfigured&&!key.trim()} onChange={e=>setSteamId(e.target.value)} required pattern="[0-9]{17}"/></label><label>CLAVE WEB API<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} required={!steamConfigured} pattern="[a-fA-F0-9]{32}" placeholder={steamConfigured?"Clave guardada · escribe otra para sustituirla":"Introduce tu clave de Steam"}/></label><p className="hint">{steamConfigured?"Conexión guardada. No necesitas volver a introducir la clave.":"Al conectar, la clave se guardará cifrada en el servidor."} La clave nunca se devuelve al navegador.</p><a className="text-link" href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">Obtener mi clave en Steam <ExternalLink size={13}/></a><button className="primary full" disabled={busy}>{busy?<LoaderCircle className="spin" size={18}/>:<ArrowRight size={18}/>} {steamConfigured&&!key?'SINCRONIZAR BIBLIOTECA':'GUARDAR CONEXIÓN E IMPORTAR'}</button></fieldset></form>{steamConfigured&&<button className="delete" disabled={busy||steamSyncing} onClick={()=>void forgetSteam()}><Trash2 size={15}/> Olvidar clave guardada</button>}<div className="psn-box"><h3>PlayStation{profile.psn?' / '+profile.psn:''}</h3><span className="tag">CONEXIÓN AUTOMÁTICA PENDIENTE</span><p>Tu perfil está enlazado. La sincronización con PSNProfiles aún no está disponible; puedes añadir juegos manualmente.</p>{profile.psn&&<a className="text-link" href={'https://psnprofiles.com/'+encodeURIComponent(profile.psn)} target="_blank" rel="noreferrer">Ver PSNProfiles <ExternalLink size={13}/></a>}<button className="outline full" onClick={()=>{setKey('');setConnections(false);add('game');}}>AÑADIR JUEGO DE PLAYSTATION <Plus size={16}/></button></div><div className="psn-box"><h3>Tus datos</h3><p>Copia completa de todo NEXUS-R y limpieza de archivos que ya no usa ninguna ficha.</p><button className="outline full" onClick={()=>{setKey('');setConnections(false);setDataCare(true);}}>ABRIR TUS DATOS <HardDrive size={16}/></button></div><AccountBox profile={profile} saved={setProfile}/><BunkerLinkBox/><MobilePairing/><div className="psn-box"><h3><Swords size={20}/> Discord / {BOT_NAME}</h3><span className="tag">BOT PÚBLICO</span><p>El bot de NEXUS para organizar partidas de League of Legends en Discord. Puedes añadirlo a cualquier servidor en el que tengas el permiso «Gestionar servidor».</p><div className="nxbot-box-actions"><a className="outline" href={botInviteUrl()} target="_blank" rel="noopener noreferrer">AÑADIR A UN SERVIDOR <ArrowUpRight size={15}/></a><button type="button" className="text-link" onClick={()=>{setKey('');setConnections(false);openBot();}}>Ver el bot <ArrowRight size={14}/></button></div></div></>}{(error||steamError)&&<p className="form-error" role="alert">{error||steamError}</p>}</section></div>}
{detail&&<div className="overlay"><section className={'modal detail-modal'+(detail.kind==='game'?' game-modal':'')} role="dialog" aria-modal="true" aria-labelledby="detail-title"><button className="close" aria-label="Cerrar ficha" onClick={()=>setDetail(null)}><X/></button>{isGameEntry(detail)?<GameDetail organization={signedIn?<ShelfActions s={shelves} game={detail} detail/>:null} entry={detail} events={activity?.games??null} busy={busy} edit={()=>{setError('');setEditor(structuredClone(detail));setDetail(null);}} remove={()=>void remove(detail)}/>:<><div className="detail-header"><div className={'detail-cover '+(detail.kind==='game'?'game-detail-cover':'')}><Picture src={detail.cover} title={detail.title} appid={detail.platform==='Steam'?detail.appid:undefined}/></div><div><div className="eyebrow">{labels[detail.kind]} / {detail.kind==='game'?gamingGroup(detail):effectiveStatus(detail)}</div><h2 id="detail-title">{detail.title}</h2><p>{detail.genre}{detail.rating>0&&' · '+detail.rating+'/10'}</p>{detail.kind==='game'&&<p>{detail.platform} · {formatHours(detail.hours)} horas jugadas</p>}{detail.platform==='Steam'&&<p>{achievementLabel(detail)}{detail.achievements&&<><br/><small>Última consulta: {new Date(detail.achievements.checkedAt).toLocaleString('es-ES')}</small></>}</p>}<button className="outline" onClick={()=>{setError('');setEditor(structuredClone(detail));setDetail(null);}}>EDITAR FICHA <Settings2 size={16}/></button></div></div>{[1537710,700580].includes(detail.appid||0)&&<p className="hint">Si esta edición no tiene imagen propia, se utiliza la portada de su juego principal.</p>}<h3>{detail.kind==='game'?'Notas':'Sinopsis'}</h3><p className="synopsis">{detail.synopsis||(detail.kind==='game'?'Todavía no hay notas sobre este juego. Añádelas desde Editar ficha.':'Esta historia todavía no tiene sinopsis.')}</p>{detail.kind==='game'&&activity&&(()=>{const history=gameHistory(activity.games,detail.id);return <><h3>Historial <span className="red">/ {history.length===12?'últimos 12':history.length}</span></h3>{history.length?<ul className="game-history">{history.map(e=><li key={e.id}><span>{relativeDay(e.at)}</span>{describeEvent(e)}</li>)}</ul>:<p className="hint">Todavía no hay cambios registrados en este juego. Aparecerán cuando juegues o consigas logros.</p>}</>;})()}{detail.kind==='anime'&&<><h3>Temporadas <span className="red">/ {detail.seasons.length}</span></h3>{detail.seasons.map((s,i)=><div className="season-display" key={i}><b>{s.name}</b><span>{s.watched} / {s.total} episodios · {s.status}</span><progress value={s.watched} max={s.total}/></div>)}</>}{detail.kind==='story'&&<>{detail.pdf?<a className="primary" href={detail.pdf} target="_blank" rel="noreferrer">LEER PDF <BookOpen size={18}/></a>:<p className="hint">Todavía no has añadido un PDF.</p>}<h3>Personajes <span className="red">/ {detail.characters.length}</span></h3><div className="characters">{detail.characters.map((c,i)=><article key={i}><div className="character-picture"><Picture src={c.image} title={c.name}/></div><h4>{c.name}</h4><p>{c.description}</p></article>)}</div></>}<button className="delete" disabled={busy} onClick={()=>remove(detail)}><Trash2 size={15}/> Eliminar ficha</button></>}{error&&<p role="alert" className="form-error">{error}</p>}</section></div>}
{editor&&<div className="overlay"><section className="modal editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title"><button className="close" aria-label="Cerrar editor" disabled={busy} onClick={()=>{if(confirm('¿Cerrar el editor y descartar los cambios sin guardar?'))setEditor(null);}}><X/></button><div className="eyebrow">{labels[editor.kind]} / EDITOR</div><h2 id="editor-title">{entries.some(e=>e.id===editor.id)?'Editar ficha':'Nuevo registro'}<span className="red">.</span></h2><form onSubmit={save}><fieldset disabled={busy} className="editor-fields"><label>TÍTULO<input autoFocus required maxLength={160} value={editor.title} onChange={e=>setEditor({...editor,title:e.target.value})} placeholder={editor.kind==='anime'?'Nombre de la serie':'Dale un nombre'}/></label><div className="form-grid"><label>ESTADO<select value={editor.status} onChange={e=>setEditor({...editor,status:e.target.value as Entry['status']})}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><label>NOTA / 10<input type="number" min="0" max="10" step=".1" value={editor.rating} onChange={e=>setEditor({...editor,rating:Number(e.target.value)})}/></label></div>{editor.kind==='game'?<div className="form-grid"><label>PLATAFORMA<select value={editor.platform} onChange={e=>setEditor({...editor,platform:e.target.value as Entry['platform']})}><option>Steam</option><option>PlayStation</option></select></label><label>HORAS JUGADAS<input type="number" min="0" max="10000000" step=".1" value={editor.hours} onChange={e=>setEditor({...editor,hours:Number(e.target.value)})}/></label></div>:<label>GÉNERO<input value={editor.genre} maxLength={100} onChange={e=>setEditor({...editor,genre:e.target.value})} placeholder="Fantasía oscura, acción..."/></label>}<label>SINOPSIS / NOTAS<textarea rows={4} maxLength={12000} value={editor.synopsis} onChange={e=>setEditor({...editor,synopsis:e.target.value})} placeholder="De qué trata. Qué significa para ti."/></label><div className="upload-block"><label>PORTADA · PNG, JPG O WEBP<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>upload(e.target.files?.[0],'cover')}/></label>{editor.cover&&<img className="upload-preview" src={editor.cover} alt="Vista previa de portada"/>}<label>O URL HTTPS<input type="url" value={editor.cover.startsWith('/api/')?'':editor.cover} onChange={e=>setEditor({...editor,cover:e.target.value})} placeholder="https://..."/></label></div>
{editor.kind==='anime'&&<div className="subeditor"><div className="section-heading"><h3>Temporadas</h3><button type="button" className="text-link" onClick={()=>setEditor({...editor,seasons:[...editor.seasons,{name:'Temporada '+(editor.seasons.length+1),watched:0,total:12,status:'Pendiente'}]})}><Plus size={15}/> Añadir temporada</button></div><p className="hint">Todas se agrupan bajo la portada de esta serie.</p>{editor.seasons.map((s,i)=><div className="season-editor" key={i}><label>NOMBRE<input required value={s.name} onChange={e=>setEditor({...editor,seasons:editor.seasons.map((x,n)=>n===i?{...x,name:e.target.value}:x)})}/></label><div className="form-grid"><label>EPISODIOS VISTOS<input type="number" min="0" max={s.total} value={s.watched} onChange={e=>setEditor({...editor,seasons:editor.seasons.map((x,n)=>n===i?{...x,watched:Number(e.target.value)}:x)})}/></label><label>EPISODIOS TOTALES<input type="number" min="1" max="10000" value={s.total} onChange={e=>setEditor({...editor,seasons:editor.seasons.map((x,n)=>n===i?{...x,total:Number(e.target.value)}:x)})}/></label></div><label>ESTADO<select value={s.status} onChange={e=>setEditor({...editor,seasons:editor.seasons.map((x,n)=>n===i?{...x,status:e.target.value as Entry['status']}:x)})}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><button type="button" className="delete" onClick={()=>setEditor({...editor,seasons:editor.seasons.filter((_,n)=>n!==i)})}><Trash2 size={14}/> Quitar temporada</button></div>)}</div>}
{editor.kind==='story'&&<><div className="upload-block"><label>MANUSCRITO · PDF HASTA 20 MB<input type="file" accept="application/pdf" disabled={busy} onChange={e=>upload(e.target.files?.[0],'pdf')}/></label>{editor.pdf&&<a className="text-link" href={editor.pdf} target="_blank" rel="noreferrer"><Check size={15}/> PDF adjunto · Abrir</a>}</div><div className="section-heading"><h3>Personajes</h3><button type="button" className="text-link" onClick={()=>setEditor({...editor,characters:[...editor.characters,{name:'',description:'',image:''}]})}><Plus size={15}/> Añadir personaje</button></div>{editor.characters.map((c,i)=><div className="season-editor" key={i}><label>NOMBRE<input required value={c.name} maxLength={100} onChange={e=>setEditor({...editor,characters:editor.characters.map((x,n)=>n===i?{...x,name:e.target.value}:x)})}/></label><label>DESCRIPCIÓN<textarea value={c.description} maxLength={3000} onChange={e=>setEditor({...editor,characters:editor.characters.map((x,n)=>n===i?{...x,description:e.target.value}:x)})}/></label><label>IMAGEN<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>upload(e.target.files?.[0],i)}/></label>{c.image&&<img className="upload-preview" src={c.image} alt={c.name}/>}<button type="button" className="delete" onClick={()=>setEditor({...editor,characters:editor.characters.filter((_,n)=>n!==i)})}><Trash2 size={14}/> Quitar personaje</button></div>)}</>}
{error&&<p className="form-error" role="alert">{error}</p>}<div className="save-bar"><span>Guardado privado en tu archivo</span><button className="primary" disabled={busy}>{busy?<LoaderCircle className="spin" size={18}/>:<Check size={18}/>} {busy?'PROCESANDO…':'GUARDAR FICHA'}</button></div></fieldset></form></section></div>}
</div>;}




