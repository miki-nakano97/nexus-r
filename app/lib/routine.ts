// Rutina (15/12/2026): lo que el observador del programa NEXUS-R (programa/Observador.cs) ha visto en
// este PC. Lógica pura: validación de lo que responde el observador, categorías, el día dibujado por
// carriles y la semana tipo. La pantalla está en app/routine.tsx; el acceso, en build/mobile-access.ts.
import {z} from 'zod';

export const ROUTINE_API='/__nexus/rutina/v1';
/** Preferencias propias de esta pantalla (categorías elegidas a mano) en localStorage. */
export const ROUTINE_PREFS='nexus-rutina';

export const CATEGORIES=['jugar','ver','navegar','crear','programar','comunicar','sistema','otros'] as const;
export type Category=typeof CATEGORIES[number];
export const categoryLabel:Record<Category,string>={jugar:'Jugar',ver:'Ver y escuchar',navegar:'Navegar',crear:'Crear',programar:'Programar',comunicar:'Comunicar',sistema:'Sistema',otros:'Otros'};
const isCategory=(c:unknown):c is Category=>typeof c==='string'&&(CATEGORIES as readonly string[]).includes(c);

// ---------- lo que responde el observador ----------
const settingsSchema=z.object({
 activo:z.boolean(),capturas:z.boolean(),lector:z.boolean(),ia:z.boolean(),pantallas:z.enum(['activa','todas']),
 intervalo:z.number(),ancho:z.number(),iaCada:z.number(),diasCapturas:z.number(),diasRegistro:z.number(),ausenteTras:z.number(),
 modelo:z.string(),privadoApps:z.array(z.string()),privadoTitulos:z.array(z.string()),juegos:z.array(z.string()),
 pausaIndefinida:z.boolean(),pausaHasta:z.string(),
 // Modo ligero (desde el 15/12/2026): mientras juegas, un modelo pequeño solo en el procesador. Un observador anterior no lo trae.
 iaJugando:z.boolean().catch(false),modeloLigero:z.string().catch('gemma3:4b'),
 // La IA al momento (desde el 15/12/2026): cada captura se lee en cuanto se hace.
 iaAlMomento:z.boolean().catch(false),
});
export type RoutineSettings=z.infer<typeof settingsSchema>;

const appsSchema=z.record(z.string(),z.object({n:z.string().catch(''),g:z.boolean().catch(false)}).catch({n:'',g:false})).catch({});
export type Apps=z.infer<typeof appsSchema>;

const statusSchema=z.object({
 version:z.number(),programa:z.literal('NEXUS-R'),activo:z.boolean(),pausado:z.boolean(),ajustes:settingsSchema,
 ahora:z.object({k:z.string(),titulo:z.string(),estado:z.number().int().min(0).max(2),desde:z.number(),nombre:z.string()}).optional(),
 hoy:z.object({dia:z.string(),capturas:z.number()}),
 lector:z.object({disponible:z.boolean(),idioma:z.string()}),
 ia:z.object({estado:z.string(),modelo:z.string(),pendientes:z.number(),error:z.string(),ultima:z.string(),
  ligero:z.object({activo:z.boolean(),modelo:z.string(),hilos:z.number(),procesador:z.number()}).optional().catch(undefined),
  cargada:z.boolean().optional().catch(undefined)}),
 disco:z.object({bytes:z.number(),dias:z.number()}),
 carpeta:z.string(),hora:z.string(),
});
export type RoutineStatus=z.infer<typeof statusSchema>;

const DAY=/^\d{4}-\d{2}-\d{2}$/;
// sc: con varias pantallas, dónde está cada una dentro de la imagen (x, y, ancho y alto, en fracciones); f: la de la ventana que se usaba.
const fraction=z.number().min(0).max(1);
const captureSchema=z.object({t:z.number().int().min(0).max(86400),k:z.string(),ti:z.string(),tx:z.string(),largo:z.number(),img:z.boolean(),a:z.string().optional(),c:z.string().optional(),d:z.string().optional(),l:z.boolean().optional(),
 sc:z.array(z.tuple([fraction,fraction,fraction,fraction])).min(2).max(6).optional().catch(undefined),f:z.number().int().min(0).optional().catch(undefined),ar:z.number().positive().max(20).optional().catch(undefined)});
export type RoutineCapture=z.infer<typeof captureSchema>;
const summarySchema=z.object({titular:z.string(),resumen:z.string(),momentos:z.array(z.object({hora:z.string(),texto:z.string()})).catch([]),modelo:z.string().optional(),hecho:z.string().optional(),minutos:z.number().optional(),parcial:z.boolean().optional()});
export type DaySummary=z.infer<typeof summarySchema>;
const daySchema=z.object({
 dia:z.string().regex(DAY),claves:z.array(z.string()),titulos:z.array(z.string()),
 tramos:z.array(z.tuple([z.number(),z.number(),z.number().int(),z.number().int(),z.number().int()])),
 capturas:z.array(captureSchema),apps:appsSchema,resumen:summarySchema.optional(),
});
export type DayView=z.infer<typeof daySchema>;
const digestSchema=z.object({
 v:z.number(),dia:z.string().regex(DAY),estados:z.tuple([z.number(),z.number(),z.number()]),primero:z.number(),ultimo:z.number(),
 // inicio: lo primero desde las 5:00; madrugada: lo último antes de las 5:00, que es el final de la noche anterior.
 inicio:z.number().catch(-1),madrugada:z.number().catch(-1),
 horas:z.array(z.tuple([z.number().int().min(0).max(23),z.string(),z.number()])),
 titulos:z.array(z.tuple([z.string(),z.string(),z.number()])).catch([]),apps:appsSchema,titular:z.string().catch(''),
});
export type Digest=z.infer<typeof digestSchema>;

export function parseStatus(raw:unknown):RoutineStatus|null{const r=statusSchema.safeParse(raw);return r.success?r.data:null;}

/** Un día, sin los tramos que apunten fuera de sus listas o vayan hacia atrás. */
export function parseDay(raw:unknown):DayView|null{
 const r=daySchema.safeParse(raw);
 if(!r.success)return null;
 const d=r.data;
 return {...d,tramos:d.tramos.filter(([a,b,k,t,s])=>a>=0&&b<=86400&&b>a&&k>=0&&k<d.claves.length&&t>=0&&t<d.titulos.length&&s>=0&&s<=2)};
}

/** Los resúmenes de varios días: uno roto no estropea los demás. */
export function parseDigests(raw:unknown):Digest[]{
 const list=(raw&&typeof raw==='object'&&Array.isArray((raw as {dias?:unknown}).dias))?(raw as {dias:unknown[]}).dias:[];
 return list.flatMap(d=>{const r=digestSchema.safeParse(d);return r.success?[r.data]:[];}).sort((a,b)=>a.dia<b.dia?-1:a.dia>b.dia?1:0);
}

// ---------- formatos ----------
const pad=(n:number)=>String(n).padStart(2,'0');
/** Hora del día; pasada la medianoche (una noche que sigue en el día siguiente) vuelve a empezar en 00. */
export const clock=(s:number)=>pad(Math.floor(s/3600)%24)+':'+pad(Math.floor(s/60)%60);
/** Antes de esta hora, lo que se hace pertenece a la noche anterior. */
export const MORNING=5*3600;
export function duration(s:number){
 if(s<60)return Math.max(0,Math.round(s))+' s';
 const m=Math.round(s/60);
 if(m<60)return m+' min';
 return Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'');
}
export function formatBytes(n:number){
 if(n<1024*1024)return Math.max(0,Math.round(n/1024)).toLocaleString('es-ES')+' KB';
 if(n<1024**3)return (n/1024/1024).toLocaleString('es-ES',{maximumFractionDigits:0})+' MB';
 return (n/1024**3).toLocaleString('es-ES',{maximumFractionDigits:1})+' GB';
}
export const dayKey=(d:Date)=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
export function shiftDay(day:string,n:number){const d=new Date(day+'T12:00:00');d.setDate(d.getDate()+n);return dayKey(d);}
/** Lunes = 0 … domingo = 6. */
export const weekday=(day:string)=>(new Date(day+'T12:00:00').getDay()+6)%7;
export const WEEKDAYS=['lunes','martes','miércoles','jueves','viernes','sábado','domingo'] as const;
export function dayLabel(day:string,today:string){
 if(day===today)return 'Hoy';
 if(day===shiftDay(today,-1))return 'Ayer';
 return new Date(day+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',...(day.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{})});
}
/** Para una dirección de la API: encodeURIComponent deja ( ) ! ' * sin codificar y el portero solo admite lo seguro. */
export const q=(value:string)=>encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());

// ---------- programas y categorías ----------
const BROWSERS=new Set(['chrome.exe','msedge.exe','firefox.exe','brave.exe','opera.exe','vivaldi.exe','arc.exe','zen.exe','librewolf.exe','waterfox.exe','thorium.exe','chromium.exe']);
export function splitKey(key:string){const i=key.indexOf('|');return i<0?{exe:key,site:''}:{exe:key.slice(0,i),site:key.slice(i+1)};}
const bare=(exe:string)=>exe.replace(/\.exe$/i,'');

/** Nombre para enseñar: el sitio si es una pestaña («YouTube», con el navegador debajo) o el del programa. */
export function appLabel(key:string,apps:Apps){
 const {exe,site}=splitKey(key);
 if(!exe)return {name:'Fuera',sub:''};
 if(exe==='privado')return {name:'Privado',sub:'No se apunta qué era'};
 const base=apps[exe]?.n||bare(exe)||exe;
 return site?{name:site,sub:base}:{name:base,sub:''};
}

const SITE_RULES:[Category,RegExp][]=[
 ['ver',/youtube|netflix|twitch|crunchyroll|prime video|disney\+|\bmax\b|hbo|filmin|movistar|atresplayer|rtve|dazn|spotify|\bkick\b|vimeo|animeflv|jkanime|tiktok|pluto tv|plex|apple tv|skyshowtime/i],
 ['comunicar',/gmail|outlook|correo|whatsapp|telegram|discord|slack|teams|messenger|instagram|signal|proton mail/i],
 ['programar',/github|gitlab|stack ?overflow|\bmdn\b|\bnpm\b|vercel|cloudflare|localhost|codepen/i],
 ['crear',/documentos de google|google docs|hojas de cálculo|google sheets|presentaciones de google|notion|canva|figma|overleaf/i],
];
const APP_RULES:[Category,RegExp][]=[
 ['jugar',/^(steam|steamwebhelper|epicgameslauncher|riotclientux|riotclientservices|leagueclient|leagueclientux|leagueclientuxrender|battle\.net|galaxyclient|ubisoftconnect|eadesktop|xboxpcapp|heroic|playnite\.(desktop|fullscreen)app)\.exe$/i],
 ['ver',/^(vlc|mpc-hc(64)?|mpc-be(64)?|potplayer(mini)?(64)?|mpv|spotify|wmplayer|microsoft\.media\.player|stremio|plex|netflix)\.exe$/i],
 ['comunicar',/^(discord|whatsapp(\.root)?|telegram|slack|ms-teams|teams|outlook|olk|hxoutlook|thunderbird|zoom|signal|skype)\.exe$/i],
 ['programar',/^(code|cursor|windsurf|devenv|idea64|pycharm64|rider64|webstorm64|clion64|goland64|studio64|windowsterminal|wt|powershell|pwsh|cmd|mintty|sublime_text|notepad\+\+|githubdesktop|sourcetree|fork|gitkraken|unity|unrealeditor|godot.*|postman)\.exe$/i],
 ['crear',/^(winword|excel|powerpnt|onenote|obsidian|notion|photoshop|illustrator|afterfx|adobe premiere pro|indesign|lightroom|resolve|blender|krita|gimp.*|clipstudiopaint|aseprite|figma|obs64|audacity|fl64|reaper|paintdotnet|inkscape|notepad|typora|scrivener|capcut|soffice\.bin)(\.exe)?$/i],
 ['sistema',/^(explorer|systemsettings|taskmgr|mmc|control|regedit|searchhost|startmenuexperiencehost|shellexperiencehost|applicationframehost|msiexec|ollama|ollama app|7zfm|winrar|everything|rundll32|dllhost)\.exe$/i],
];

export type Votes=Partial<Record<Category,number>>;
/** La categoría que la IA ha dado a más de la mitad de las capturas de ese programa. */
export function majority(votes?:Votes):Category|null{
 if(!votes)return null;
 let best:Category|null=null,top=0,total=0;
 for(const c of CATEGORIES){const n=votes[c]||0;total+=n;if(n>top){top=n;best=c;}}
 return best&&top*2>total?best:null;
}

/**
 * Categoría de un programa o una web. Manda lo que el usuario haya elegido; después, un juego (por su
 * carpeta, lo decide el observador), las reglas conocidas, lo que la IA vio en sus capturas y, si no,
 * Navegar (un navegador) u Otros.
 */
export function categorize(key:string,apps:Apps,votes?:Votes,overrides?:Record<string,string>):Category{
 const chosen=overrides?.[key];
 if(isCategory(chosen))return chosen;
 const {exe,site}=splitKey(key);
 if(!exe||exe==='privado')return 'otros';
 if(apps[exe]?.g)return 'jugar';
 const rule=(site?SITE_RULES.find(([,r])=>r.test(site)):undefined)??(site?undefined:APP_RULES.find(([,r])=>r.test(exe)));
 if(rule)return rule[0];
 return majority(votes)??(BROWSERS.has(exe)?'navegar':'otros');
}

// ---------- un día ----------
export type Bar={a:number;b:number;state:0|1;keys:{key:string;seconds:number}[]};
export type Lane={cat:Category;seconds:number;bars:Bar[]};
export type AppRow={key:string;exe:string;name:string;sub:string;cat:Category;seconds:number;titles:{title:string;seconds:number}[]};
export type CaptureRow=RoutineCapture&{cat:Category;name:string};
export type DayModel={day:string;present:number;active:number;watching:number;away:number;first:number;last:number;lanes:Lane[];apps:AppRow[];categories:{cat:Category;seconds:number}[];hourly:number[];captures:CaptureRow[]};

/** Huecos de hasta minuto y medio dentro de un mismo carril se dibujan como una sola barra. */
export const MERGE_GAP=90;

export function dayModel(view:DayView,overrides?:Record<string,string>):DayModel{
 const votes=new Map<string,Votes>();
 for(const c of view.capturas)if(isCategory(c.c)){const v=votes.get(c.k)||{};v[c.c]=(v[c.c]||0)+1;votes.set(c.k,v);}
 const catOf=new Map<string,Category>();
 const cat=(key:string)=>{let c=catOf.get(key);if(!c){c=categorize(key,view.apps,votes.get(key),overrides);catOf.set(key,c);}return c;};
 let active=0,watching=0,away=0,first=-1,last=-1;
 const hourly=new Array(24).fill(0) as number[];
 const perApp=new Map<string,{seconds:number;titles:Map<string,number>}>();
 const segments=view.tramos.map(([a,b,k,t,s])=>({a,b,key:view.claves[k],title:view.titulos[t],s})).sort((x,y)=>x.a-y.a);
 const lanes=new Map<Category,Lane>();
 for(const g of segments){
  const length=g.b-g.a;
  if(g.s===2){away+=length;continue;}
  if(g.s===0)active+=length;else watching+=length;
  if(first<0||g.a<first)first=g.a;
  if(g.b>last)last=g.b;
  for(let h=Math.floor(g.a/3600);h<24&&h*3600<g.b;h++)hourly[h]+=Math.min(g.b,(h+1)*3600)-Math.max(g.a,h*3600);
  const app=perApp.get(g.key)||{seconds:0,titles:new Map<string,number>()};
  app.seconds+=length;if(g.title)app.titles.set(g.title,(app.titles.get(g.title)||0)+length);perApp.set(g.key,app);
  const c=cat(g.key);
  const lane=lanes.get(c)||{cat:c,seconds:0,bars:[]};
  lane.seconds+=length;
  // Los tramos van en orden y nunca se solapan (solo hay una ventana delante): un tramo solo se une a la
  // última barra de su carril, y solo si es del mismo estado, así que las barras tampoco se solapan.
  const state=g.s as 0|1;
  let bar=lane.bars[lane.bars.length-1];
  if(bar&&bar.state===state&&g.a-bar.b<=MERGE_GAP)bar.b=Math.max(bar.b,g.b);
  else{bar={a:g.a,b:g.b,state,keys:[]};lane.bars.push(bar);}
  const entry=bar.keys.find(x=>x.key===g.key);
  if(entry)entry.seconds+=length;else bar.keys.push({key:g.key,seconds:length});
  lanes.set(c,lane);
 }
 for(const lane of lanes.values())for(const bar of lane.bars)bar.keys.sort((x,y)=>y.seconds-x.seconds);
 const apps:AppRow[]=[...perApp.entries()].map(([key,v])=>{const {name,sub}=appLabel(key,view.apps);return {key,exe:splitKey(key).exe,name,sub,cat:cat(key),seconds:v.seconds,
  titles:[...v.titles.entries()].sort((x,y)=>y[1]-x[1]).slice(0,4).map(([title,seconds])=>({title,seconds}))};}).sort((x,y)=>y.seconds-x.seconds);
 const categories=CATEGORIES.map(c=>({cat:c,seconds:lanes.get(c)?.seconds||0})).filter(c=>c.seconds>0).sort((x,y)=>y.seconds-x.seconds);
 const captures=view.capturas.map(c=>({...c,cat:isCategory(c.c)?c.c:cat(c.k),name:appLabel(c.k,view.apps).name})).sort((x,y)=>x.t-y.t);
 return {day:view.dia,present:active+watching,active,watching,away,first,last,
  lanes:CATEGORIES.flatMap(c=>{const l=lanes.get(c);return l&&l.seconds>=60?[l]:[];}),apps,categories,hourly,captures};
}

/** Horas que enseña la línea de tiempo: de la primera actividad a la última, con al menos 6 horas. */
export function timeWindow(first:number,last:number,now?:number):[number,number]{
 if(first<0)return [8,24];
 let a=Math.floor(first/3600),b=Math.ceil(Math.max(last,now??0)/3600);
 b=Math.min(24,Math.max(b,a+1));
 while(b-a<6){if(b<24)b++;if(b-a<6&&a>0)a--;if(a===0&&b===24)break;}
 return [a,b];
}

// ---------- la rutina de varias semanas ----------
export type HeatCell={weekday:number;hour:number;minutes:number;level:0|1|2|3|4;top:string|null};
export type RoutineModel={
 days:number;from:string|null;to:string|null;
 heat:HeatCell[];start:number|null;end:number|null;average:number|null;
 byWeekday:{weekday:number;hours:number;days:number}[];busiest:number|null;
 series:{day:string;hours:number}[];
 top:{key:string;name:string;sub:string;cat:Category;seconds:number}[];
 apps:Apps;
};

const median=(values:number[])=>{if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2);};
/** Cinco pasos de una sola rampa, por raíz cuadrada frente a la hora más intensa, como el calendario de la Crónica. */
export const heatLevel=(value:number,max:number):0|1|2|3|4=>value<=0||max<=0?0:Math.max(1,Math.min(4,Math.ceil(Math.sqrt(value/max)*4))) as 1|2|3|4;

/**
 * La rutina: media de minutos por día de la semana y hora, horario típico y lo que más se usa. Solo
 * cuentan los días ya terminados con más de 10 minutos delante del PC (hoy está a medias).
 */
export function routineModel(digests:Digest[],today:string,overrides?:Record<string,string>,span=30):RoutineModel{
 const apps:Apps={};
 for(const d of digests)Object.assign(apps,d.apps);
 const present=(d:Digest)=>d.estados[0]+d.estados[1];
 const byDay=new Map(digests.map(d=>[d.dia,d]));
 // Cuándo acaba un día: si la noche sigue pasadas las 12, lo último antes de las 5:00 del día siguiente.
 const endOf=(d:Digest)=>{const next=byDay.get(shiftDay(d.dia,1));if(next&&next.madrugada>=0)return 86400+next.madrugada;return d.ultimo>=MORNING?d.ultimo:-1;};
 const startOf=(d:Digest)=>d.inicio>=0?d.inicio:d.primero>=MORNING?d.primero:-1;
 const full=digests.filter(d=>d.dia<today&&present(d)>600);
 const sums=new Array(7*24).fill(0) as number[],counts=new Array(7).fill(0) as number[];
 const cellKeys=new Map<number,Map<string,number>>();
 const totals=new Map<string,number>();
 const fromDay=shiftDay(today,-(span-1));
 for(const d of full){
  const w=weekday(d.dia);counts[w]++;
  for(const [h,key,secs] of d.horas){
   sums[w*24+h]+=secs;
   const m=cellKeys.get(w*24+h)||new Map<string,number>();m.set(key,(m.get(key)||0)+secs);cellKeys.set(w*24+h,m);
  }
 }
 for(const d of digests)if(d.dia>=fromDay&&d.dia<=today)for(const [,key,secs] of d.horas)totals.set(key,(totals.get(key)||0)+secs);
 const minutes=sums.map((s,i)=>counts[Math.floor(i/24)]?s/counts[Math.floor(i/24)]/60:0);
 const max=Math.max(0,...minutes);
 const heat:HeatCell[]=minutes.map((m,i)=>{
  const keys=cellKeys.get(i);
  const top=keys?[...keys.entries()].sort((x,y)=>y[1]-x[1])[0][0]:null;
  return {weekday:Math.floor(i/24),hour:i%24,minutes:m,level:heatLevel(m,max),top};
 });
 const byWeekday=counts.map((n,w)=>({weekday:w,days:n,hours:n?full.filter(d=>weekday(d.dia)===w).reduce((t,d)=>t+present(d),0)/n/3600:0}));
 const ranked=byWeekday.filter(x=>x.days>0).sort((x,y)=>y.hours-x.hours);
 const series=Array.from({length:span},(_,i)=>{const day=shiftDay(fromDay,i),d=byDay.get(day);return {day,hours:d?present(d)/3600:0};});
 const top=[...totals.entries()].sort((x,y)=>y[1]-x[1]).slice(0,10).map(([key,seconds])=>({key,seconds,cat:categorize(key,apps,undefined,overrides),...appLabel(key,apps)}));
 return {
  days:full.length,from:full[0]?.dia??null,to:full[full.length-1]?.dia??null,
  heat,start:median(full.map(startOf).filter(x=>x>=0)),end:median(full.map(endOf).filter(x=>x>=0)),
  average:full.length?full.reduce((t,d)=>t+present(d),0)/full.length:null,
  byWeekday,busiest:ranked.length?ranked[0].weekday:null,series,top,apps,
 };
}

// ---------- varias pantallas ----------
export type ScreenRect=[number,number,number,number];
/** Las pantallas de una captura, con su nombre («Izquierda», «Derecha» o «Pantalla N») y cuál tenía la ventana en uso. Vacío si es de una sola. */
export function screensOf(c:{sc?:ScreenRect[];f?:number;ar?:number}):{rect:ScreenRect;name:string;front:boolean}[]{
 if(!c.sc||c.sc.length<2||!c.ar)return [];
 const row=c.sc.length===2&&Math.abs(c.sc[0][1]-c.sc[1][1])<0.05&&c.sc[0][0]<c.sc[1][0];
 return c.sc.map((rect,i)=>({rect,name:row?(i===0?'Izquierda':'Derecha'):'Pantalla '+(i+1),front:i===(c.f??0)}));
}

// ---------- estado del observador y de la IA, en palabras ----------
const toRead=(n:number)=>n===1?'1 captura':n+' capturas';
export function aiText(s:RoutineStatus):{tone:'ok'|'warn'|'off';text:string}{
 const ia=s.ia,model=ia.modelo,light=ia.ligero;
 switch(ia.estado){
  case 'apagada':return {tone:'off',text:'IA apagada: las capturas se guardan con su texto, sin descripción ni resumen.'};
  case 'leyendo':return {tone:'ok',text:s.ajustes.iaAlMomento?'La IA está leyendo la última captura ('+model+').':'La IA está leyendo las capturas ('+model+').'};
  case 'leyendo-ligero':return {tone:'ok',text:'Modo ligero: la IA lee mientras juegas con '+(light?.modelo||'el modelo pequeño')+', solo con el procesador ('+(light?.hilos??4)+' hilos, como mucho el '+(light?.procesador??25)+' %) y sin tocar la gráfica.'};
  case 'esperando':return {tone:'ok',text:(light?.activo?'La IA espera: mientras juegas solo lee en modo ligero, cuando el juego deja procesador libre.':'La IA espera a que la gráfica esté libre: no lee mientras juegas.')+(ia.pendientes?' '+toRead(ia.pendientes)+' por leer.':'')};
  case 'sin-modelo-ligero':return {tone:'warn',text:'Para leer mientras juegas falta el modelo ligero '+(light?.modelo||'')+'. En una terminal: ollama pull '+(light?.modelo||'gemma3:4b')+' (o apaga el modo ligero en los ajustes).'};
  case 'sin-ollama':return {tone:'warn',text:'Ollama no responde. Ábrelo (o instálalo con «winget install Ollama.Ollama») para que la IA lea las capturas.'};
  case 'sin-modelo':return {tone:'warn',text:'Falta el modelo '+model+'. En una terminal: ollama pull '+model};
  case 'lista':return {tone:'ok',text:'IA local lista ('+model+')'+(s.ajustes.iaAlMomento?' · lee cada captura al momento'+(ia.cargada?', ya cargada en la gráfica':''):'')+(ia.pendientes?' · '+toRead(ia.pendientes)+' por leer':' · todo leído')+'.'};
  default:return {tone:'ok',text:'IA local ('+model+') · '+(s.ajustes.iaAlMomento?'lee cada captura al momento.':'se pone en marcha cada '+s.ajustes.iaCada+' min.')+(ia.pendientes?' '+toRead(ia.pendientes)+' por leer.':'')};
 }
}

export const stateText=['Usando el PC','Mirando (sin teclado ni ratón)','Fuera'] as const;

/** Una lista escrita a mano, un elemento por línea: sin vacíos ni repetidos. */
export function lines(text:string,lower=false){
 const seen=new Set<string>();
 return text.split(/\r?\n/).map(l=>l.trim()).map(l=>lower?l.toLowerCase():l).filter(l=>l.length>=2&&!seen.has(l)&&!!seen.add(l)).slice(0,200);
}
