'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ScanEye,Pause,Play,Power,ChevronLeft,ChevronRight,Camera,Sparkles,Trash2,Settings2,X,Brain,RefreshCw,Monitor,ShieldCheck,LoaderCircle} from 'lucide-react';
import ColumnChart from './column-chart';
import {ROUTINE_API,ROUTINE_PREFS,CATEGORIES,categoryLabel,parseStatus,parseDay,parseDigests,dayModel,routineModel,timeWindow,clock,duration,formatBytes,dayKey,shiftDay,dayLabel,WEEKDAYS,appLabel,splitKey,aiText,stateText,lines,q,screensOf,
 type ScreenRect,type RoutineStatus,type RoutineSettings,type DayView,type Digest,type DayModel,type Bar,type Category,type CaptureRow,type RoutineModel} from './lib/routine';

/**
 * Rutina (/?s=routine): lo que el observador del programa NEXUS-R ha visto en este PC. El observador
 * vive en NEXUS-R.exe y guarda todo cifrado en su carpeta; esta pantalla lo lee por el portero
 * (/__nexus/rutina/v1/*, solo desde este PC). Apagado hasta que el usuario lo enciende aquí.
 */
type Problem=''|'program'|'failed';
const capital=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const capUrl=(day:string,t:number,mini:boolean)=>ROUTINE_API+'/captura?d='+day+'&t='+t+(mini?'&mini=1':'');
const iconUrl=(exe:string)=>ROUTINE_API+'/icono?e='+q(exe);

async function getJson(path:string,timeout=12000):Promise<{status:number;json:unknown}>{
 try{
  const r=await fetch(ROUTINE_API+path,{cache:'no-store',signal:AbortSignal.timeout(timeout)});
  return {status:r.status,json:(r.headers.get('content-type')||'').includes('json')?await r.json():null};
 }catch{return {status:0,json:null};}
}
async function postJson(path:string,body:unknown){
 try{
  const r=await fetch(ROUTINE_API+path,{method:'POST',headers:{'Content-Type':'application/json','x-nexus':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  return {status:r.status,json:(r.headers.get('content-type')||'').includes('json')?await r.json() as unknown:null};
 }catch{return {status:0,json:null};}
}
const errorOf=(json:unknown)=>json&&typeof json==='object'&&typeof (json as {error?:unknown}).error==='string'?(json as {error:string}).error:'El observador no ha respondido.';

function readOverrides():Record<string,string>{
 try{const saved=JSON.parse(localStorage.getItem(ROUTINE_PREFS)||'null') as {categorias?:Record<string,string>}|null;return saved?.categorias&&typeof saved.categorias==='object'?saved.categorias:{};}catch{return {};}
}

// ---------- piezas ----------
export function Consent({status,turnOn,busy}:{status:RoutineStatus;turnOn:()=>void;busy:boolean}){
 const s=status.ajustes;
 return <section className="rt-consent" aria-labelledby="rt-consent-title">
  <div className="eyebrow"><span/> APAGADO · NO HA VISTO NADA TODAVÍA</div>
  <h2 id="rt-consent-title">Que NEXUS te conozca.</h2>
  <p>El observador va dentro del programa NEXUS-R y mira lo que haces en este PC para contarte tu rutina: cuándo empiezas, a qué dedicas las horas y cómo es tu semana.</p>
  <ul className="rt-facts">
   <li><Monitor size={17}/><span><b>Cada 5 segundos</b> apunta qué programa tienes delante y si estás usando el PC, mirando algo o fuera. Nunca qué teclas pulsas.</span></li>
   <li><Camera size={17}/><span><b>{s.intervalo===60?'Cada minuto':'Cada '+(s.intervalo>60?Math.round(s.intervalo/60)+' min':s.intervalo+' s')}</b> guarda una captura {s.pantallas==='todas'?'de todas tus pantallas, cada una a tamaño completo,':'de la pantalla que usas'} y lee su texto con el lector que trae Windows{status.lector.disponible?' ('+status.lector.idioma+')':''}.</span></li>
   <li><Brain size={17}/><span><b>Una IA en tu propio PC</b> ({s.modelo}, con Ollama) {s.iaAlMomento?'lee cada captura al momento y escribe el resumen de cada día (el de hoy, cada hora)':'describe las capturas y escribe el resumen de cada día'}. Mientras juegas no toca la gráfica: {s.iaJugando?<>lee con un modelo pequeño ({s.modeloLigero}) solo en el procesador, con la prioridad mínima y como mucho el 25 %</>:'espera a que termines'}.</span></li>
   <li><ShieldCheck size={17}/><span><b>Nada sale de este PC.</b> Todo se guarda cifrado en la carpeta del programa, fuera de OneDrive. Las capturas se borran solas a los {s.diasCapturas} días; lo demás se queda.</span></li>
   <li><Pause size={17}/><span><b>No captura</b> ventanas privadas (incógnito, contraseñas, bancos) ni la de NEXUS: si están en otra pantalla, salen tapadas en negro. Lo pausas desde aquí o desde el icono junto al reloj, y lo borras cuando quieras.</span></li>
  </ul>
  <button className="primary" onClick={turnOn} disabled={busy}>{busy?<LoaderCircle size={17} className="spin"/>:<Power size={17}/>} ENCENDER EL OBSERVADOR</button>
 </section>;
}

export function Tiles({model,shots}:{model:DayModel;shots:number}){
 const tiles:[string,string][]=[
  ['Delante del PC',model.present?duration(model.present):'—'],['Usando',model.active?duration(model.active):'—'],['Mirando',model.watching?duration(model.watching):'—'],
  ['Empezaste',model.first>=0?clock(model.first):'—'],['Última actividad',model.last>=0?clock(model.last):'—'],['Capturas',shots.toLocaleString('es-ES')],
 ];
 return <div className="rt-tiles">{tiles.map(([label,value])=><div key={label}><b>{value}</b><small>{label}</small></div>)}</div>;
}

export function Timeline({model,apps,now}:{model:DayModel;apps:DayView['apps'];now:number|null}){
 const [tip,setTip]=useState<{bar:Bar;cat:Category;x:number;y:number}|null>(null);
 const box=useRef<HTMLDivElement>(null);
 const [a,b]=timeWindow(model.first,model.last,now??undefined),span=(b-a)*3600;
 const x=(s:number)=>Math.max(0,Math.min(100,(s-a*3600)/span*100));
 const hours=Array.from({length:b-a+1},(_,i)=>a+i);
 const step=b-a>12?3:b-a>6?2:1;
 const show=(e:React.MouseEvent<HTMLElement>,bar:Bar,cat:Category)=>{
  const r=e.currentTarget.getBoundingClientRect(),o=box.current?.getBoundingClientRect();
  if(o)setTip({bar,cat,x:Math.min(o.width-130,Math.max(130,r.left+r.width/2-o.left)),y:r.top-o.top});
 };
 const rows=model.lanes.flatMap(l=>l.bars.map(bar=>({bar,cat:l.cat}))).sort((p,r)=>p.bar.a-r.bar.a);
 return <section className="rt-panel" aria-labelledby="rt-day-title">
  <div className="section-heading"><h2 id="rt-day-title">Tu día<span className="rt-dot">.</span></h2>
   <div className="rt-legend" aria-label="Leyenda"><span><i className="rt-swatch"/>Usando</span><span><i className="rt-swatch watch"/>Mirando, sin teclado ni ratón</span></div></div>
  {!model.lanes.length?<p className="rt-empty-line">Todavía no hay nada apuntado este día.</p>:
  <div className="rt-timeline" ref={box} onMouseLeave={()=>setTip(null)}>
   <div className="rt-hours" aria-hidden="true">{hours.map(h=>(h-a)%step===0&&<span key={h} style={{left:x(h*3600)+'%'}}>{String(h%24).padStart(2,'0')}</span>)}</div>
   {model.lanes.map(l=><div className="rt-lane" key={l.cat}>
    <span className="rt-lane-label"><b>{categoryLabel[l.cat]}</b><small>{duration(l.seconds)}</small></span>
    <div className="rt-track" role="img" aria-label={categoryLabel[l.cat]+': '+duration(l.seconds)+' en '+l.bars.length+(l.bars.length===1?' bloque':' bloques')}>
     {hours.map(h=><i key={h} className="rt-grid" style={{left:x(h*3600)+'%'}}/>)}
     {l.bars.map((bar,i)=><span key={i} className={'rt-bar'+(bar.state===1?' watch':'')+(tip?.bar===bar?' on':'')} style={{left:x(bar.a)+'%',width:Math.max(0.35,x(bar.b)-x(bar.a))+'%'}} onMouseEnter={e=>show(e,bar,l.cat)}/>)}
     {now!==null&&now>a*3600&&now<b*3600&&<i className="rt-now-line" style={{left:x(now)+'%'}}/>}
    </div>
   </div>)}
   {tip&&<div className="rt-tip" role="tooltip" style={{left:tip.x,top:tip.y}}>
    <b>{clock(tip.bar.a)}–{clock(tip.bar.b)} · {duration(tip.bar.b-tip.bar.a)}</b>
    <small>{categoryLabel[tip.cat]} · {stateText[tip.bar.state]}</small>
    {tip.bar.keys.slice(0,3).map(k=>{const l=appLabel(k.key,apps);return <span key={k.key}>{l.name}{l.sub?<em> · {l.sub}</em>:null}<i>{duration(k.seconds)}</i></span>;})}
   </div>}
  </div>}
  {rows.length>0&&<details className="activity-table"><summary>Ver tabla</summary><table><thead><tr><th scope="col">Desde</th><th scope="col">Hasta</th><th scope="col">Categoría</th><th scope="col">Sobre todo</th><th scope="col">Estado</th></tr></thead>
   <tbody>{rows.map(({bar,cat},i)=><tr key={i}><td>{clock(bar.a)}</td><td>{clock(bar.b)}</td><td>{categoryLabel[cat]}</td><td>{appLabel(bar.keys[0]?.key||'',apps).name}</td><td>{stateText[bar.state]}</td></tr>)}</tbody></table></details>}
 </section>;
}

export function AppList({model,setCategory}:{model:DayModel;setCategory:(key:string,cat:string)=>void}){
 const [all,setAll]=useState(false);
 const list=all?model.apps:model.apps.slice(0,10),max=Math.max(1,...model.apps.map(x=>x.seconds));
 const total=Math.max(1,model.present);
 return <div className="rt-two">
  <section className="rt-panel" aria-labelledby="rt-apps-title">
   <div className="section-heading"><h2 id="rt-apps-title">Programas y webs<span className="rt-dot">.</span></h2><span className="mono">{model.apps.length} DISTINTOS</span></div>
   {!model.apps.length?<p className="rt-empty-line">Sin programas apuntados este día.</p>:<ol className="rt-apps">{list.map(app=><li key={app.key}>
    {app.exe&&app.exe!=='privado'?<img src={iconUrl(app.exe)} alt="" width={24} height={24} loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>:<span className="rt-app-mark" aria-hidden="true"/>}
    <div className="rt-app-name"><b title={app.name}>{app.name}</b><small title={app.titles[0]?.title||app.sub}>{app.sub||app.titles[0]?.title||' '}</small></div>
    <span className="rt-meter" aria-hidden="true"><i style={{width:app.seconds/max*100+'%'}}/></span>
    <b className="rt-app-time">{duration(app.seconds)}</b>
    <select aria-label={'Categoría de '+app.name} value={app.cat} onChange={e=>setCategory(app.key,e.target.value)}>{CATEGORIES.map(c=><option key={c} value={c}>{categoryLabel[c]}</option>)}</select>
   </li>)}</ol>}
   {model.apps.length>10&&<button className="text-link" onClick={()=>setAll(v=>!v)}>{all?'Ver menos':'Ver los '+model.apps.length}</button>}
  </section>
  <section className="rt-panel" aria-labelledby="rt-cats-title">
   <div className="section-heading"><h2 id="rt-cats-title">En qué se va el día<span className="rt-dot">.</span></h2></div>
   {!model.categories.length?<p className="rt-empty-line">Sin datos.</p>:<ul className="rt-cats">{model.categories.map(c=><li key={c.cat}>
    <span>{categoryLabel[c.cat]}</span><span className="rt-meter" aria-hidden="true"><i style={{width:c.seconds/model.categories[0].seconds*100+'%'}}/></span>
    <b>{duration(c.seconds)}</b><small>{Math.round(c.seconds/total*100)} %</small>
   </li>)}</ul>}
   <p className="rt-note">La categoría sale de reglas conocidas y de lo que la IA ve en las capturas. Si alguna está mal, cámbiala en la lista: se recuerda para siempre.</p>
  </section>
 </div>;
}

/** Una pantalla recortada de una captura de varias: la imagen entera, desplazada dentro de una caja con la forma de esa pantalla. */
function Crop({src,rect,ar,alt,limit,lazy}:{src:string;rect:ScreenRect;ar:number;alt:string;limit?:string;lazy?:boolean}){
 const [x,y,w,h]=rect,ratio=w*ar/h;
 return <span className="rt-crop" style={{aspectRatio:ratio.toFixed(4),width:limit?'min(100%, calc('+limit+' * '+ratio.toFixed(4)+'))':'100%'}}>
  <img src={src} alt={alt} loading={lazy?'lazy':undefined} decoding="async" style={{width:(100/w).toFixed(3)+'%',left:(-x/w*100).toFixed(3)+'%',top:(-y/h*100).toFixed(3)+'%'}}/>
 </span>;
}

function Viewer({day,list,index,setIndex,close}:{day:string;list:CaptureRow[];index:number;setIndex:(n:number)=>void;close:()=>void}){
 const c=list[index];
 const [text,setText]=useState<{t:number;value:string}|null>(null);
 const [part,setPart]=useState<number|null>(null); // null: todas las pantallas a la vez
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
   else if(e.key==='ArrowLeft'&&index>0){e.preventDefault();e.stopPropagation();setIndex(index-1);}
   else if(e.key==='ArrowRight'&&index<list.length-1){e.preventDefault();e.stopPropagation();setIndex(index+1);}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[index,list.length,close,setIndex]);
 const dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.focus();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;previous?.focus();};},[]);
 if(!c)return null;
 const screens=screensOf(c),shown=part!==null&&part<screens.length?screens[part]:null;
 const loadText=()=>{if(text?.t===c.t)return;void getJson('/texto?d='+day+'&t='+c.t).then(r=>{const v=r.json&&typeof r.json==='object'?(r.json as {texto?:unknown}).texto:null;setText({t:c.t,value:typeof v==='string'&&v?v:'No se leyó texto en esta captura.'});});};
 return <div className="overlay rt-viewer" onMouseDown={e=>{if(e.target===e.currentTarget)close();}}>
  <div className="modal rt-viewer-box" role="dialog" aria-modal="true" aria-label={'Captura de las '+clock(c.t)} tabIndex={-1} ref={dialog}>
   <header><div><b>{clock(c.t)} · {c.name}</b><small>{c.ti||' '}</small></div><span className="mono">{index+1} / {list.length}</span><button className="close" aria-label="Cerrar" onClick={close}><X size={20}/></button></header>
   <div className="rt-viewer-image">{c.img?(shown&&c.ar?<Crop src={capUrl(day,c.t,false)} rect={shown.rect} ar={c.ar} limit="(100vh - 320px)" alt={'Pantalla '+shown.name.toLowerCase()+' a las '+clock(c.t)+(c.a?': '+c.a:'')}/>:<img src={capUrl(day,c.t,false)} alt={(screens.length?'Captura de las '+screens.length+' pantallas a las ':'Captura de pantalla de las ')+clock(c.t)+(c.a?': '+c.a:'')}/>):<p>Esta captura ya ha caducado. Queda lo que la IA vio en ella.</p>}
    {index>0&&<button className="rt-viewer-nav prev" aria-label="Captura anterior" onClick={()=>setIndex(index-1)}><ChevronLeft size={26}/></button>}
    {index<list.length-1&&<button className="rt-viewer-nav next" aria-label="Captura siguiente" onClick={()=>setIndex(index+1)}><ChevronRight size={26}/></button>}
   </div>
   <div className="rt-viewer-info">
    {c.img&&screens.length>0&&<div className="pills rt-pills rt-screens" role="group" aria-label="Qué pantalla ver">
     <button className={shown?'':'selected'} aria-pressed={!shown} onClick={()=>setPart(null)}>{screens.length===2?'Las dos':'Todas'}</button>
     {screens.map((x,i)=><button key={i} className={shown===x?'selected':''} aria-pressed={shown===x} onClick={()=>setPart(i)}>{x.name}{x.front&&<small> · en uso</small>}</button>)}
    </div>}
    <span className="tag">{categoryLabel[c.cat]}</span>
    {c.a?<p><b>{c.a}</b>{c.d?<> · {c.d}</>:null}{c.l&&<small className="rt-muted"> · leída en modo ligero, mientras jugabas</small>}</p>:<p className="rt-muted">La IA todavía no ha leído esta captura.</p>}
    {c.largo>0&&<details key={c.t} onToggle={e=>{if((e.currentTarget as HTMLDetailsElement).open)loadText();}}><summary>Texto leído en la pantalla · {c.largo.toLocaleString('es-ES')} caracteres</summary><pre>{text?.t===c.t?text.value:'Cargando…'}</pre></details>}
   </div>
  </div>
 </div>;
}

export function Gallery({day,model}:{day:string;model:DayModel}){
 const [filter,setFilter]=useState<Category|'todas'>('todas'),[shown,setShown]=useState(12),[open,setOpen]=useState<number|null>(null);
 useEffect(()=>{setShown(12);setOpen(null);},[day,filter]);
 const present=CATEGORIES.filter(c=>model.captures.some(x=>x.cat===c));
 const list=filter==='todas'?model.captures:model.captures.filter(x=>x.cat===filter);
 const newest=[...list].reverse();
 return <section className="rt-panel" aria-labelledby="rt-shots-title">
  <div className="section-heading"><h2 id="rt-shots-title">Capturas<span className="rt-dot">.</span></h2><span className="mono">{model.captures.length} ESTE DÍA · CIFRADAS EN TU PC</span></div>
  {!model.captures.length?<p className="rt-empty-line"><Camera size={15}/> Sin capturas este día.</p>:<>
   {present.length>1&&<div className="pills rt-pills" role="group" aria-label="Filtrar capturas">{(['todas',...present] as const).map(c=><button key={c} className={filter===c?'selected':''} aria-pressed={filter===c} onClick={()=>setFilter(c)}>{c==='todas'?'Todas':categoryLabel[c]}</button>)}</div>}
   <div className="rt-shots">{newest.slice(0,shown).map(c=><button key={c.t} className="rt-shot" onClick={()=>setOpen(list.indexOf(c))} aria-label={clock(c.t)+' · '+c.name+' · '+(c.a||'sin leer todavía')}>
    <span className="rt-shot-image">{c.img?(()=>{const sc=screensOf(c),front=sc.find(x=>x.front);
     return front&&c.ar?<><Crop src={capUrl(day,c.t,true)} rect={front.rect} ar={c.ar} alt="" lazy/><i className="rt-shot-screens">{sc.length} pantallas</i></>:<img src={capUrl(day,c.t,true)} alt="" loading="lazy" decoding="async"/>;})():<em>Caducada</em>}</span>
    <span className="rt-shot-meta"><b>{clock(c.t)}</b><small>{c.name}</small></span>
    <span className={'rt-shot-ai'+(c.a?'':' pending')}>{c.a||'Sin leer todavía'}</span>
   </button>)}</div>
   {newest.length>shown&&<button className="outline rt-more" onClick={()=>setShown(n=>n+24)}>VER MÁS · QUEDAN {newest.length-shown}</button>}
  </>}
  {open!==null&&<Viewer day={day} list={list} index={open} setIndex={setOpen} close={()=>setOpen(null)}/>}
 </section>;
}

export function Weeks({data}:{data:RoutineModel}){
 const [tip,setTip]=useState<{i:number;x:number;y:number}|null>(null);
 const box=useRef<HTMLDivElement>(null);
 const facts:[string,string][]=[
  ['Empiezas hacia',data.start!==null?clock(data.start):'—'],['Lo dejas hacia',data.end!==null?clock(data.end):'—'],
  ['Media diaria',data.average!==null?duration(data.average):'—'],['Día más intenso',data.busiest!==null?capital(WEEKDAYS[data.busiest]):'—'],
 ];
 const cell=tip?data.heat[tip.i]:null;
 const busyCells=data.heat.filter(c=>c.minutes>=1);
 return <section className="rt-panel" aria-labelledby="rt-weeks-title">
  <div className="section-heading"><h2 id="rt-weeks-title">Tu semana tipo<span className="rt-dot">.</span></h2><span className="mono">{data.days} {data.days===1?'DÍA OBSERVADO':'DÍAS OBSERVADOS'}</span></div>
  {data.days<3&&<p className="rt-empty-line">Con unos pocos días más se verá tu rutina de verdad: hoy solo cuentan los días ya terminados{data.days?' ('+data.days+' por ahora)':''}.</p>}
  <dl className="rt-facts-row">{facts.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  {data.days>0&&<div className="rt-heat" ref={box} onMouseLeave={()=>setTip(null)}>
   <div className="rt-heat-hours" aria-hidden="true">{Array.from({length:24},(_,h)=><span key={h}>{h%3===0?String(h).padStart(2,'0'):''}</span>)}</div>
   {WEEKDAYS.map((w,wi)=><div className="rt-heat-row" key={w}><span className="rt-heat-day">{w.slice(0,3)}</span>
    <div className="rt-heat-cells" role="img" aria-label={w+': '+(data.byWeekday[wi].days?duration(data.byWeekday[wi].hours*3600)+' de media':'sin días observados')}>
     {data.heat.slice(wi*24,wi*24+24).map(c=><i key={c.hour} className={'l'+c.level+(tip?.i===wi*24+c.hour?' on':'')} onMouseEnter={e=>{const r=e.currentTarget.getBoundingClientRect(),o=box.current!.getBoundingClientRect();setTip({i:wi*24+c.hour,x:Math.min(o.width-120,Math.max(120,r.left+r.width/2-o.left)),y:r.top-o.top});}}/>)}
    </div></div>)}
   <div className="rt-heat-legend" aria-hidden="true"><span>Menos</span>{[0,1,2,3,4].map(l=><i key={l} className={'l'+l}/>)}<span>Más</span></div>
   {cell&&tip&&<div className="rt-tip" role="tooltip" style={{left:tip.x,top:tip.y}}><b>{WEEKDAYS[cell.weekday]} · {String(cell.hour).padStart(2,'0')}:00–{String(cell.hour+1).padStart(2,'0')}:00</b><small>{cell.minutes>=1?Math.round(cell.minutes)+' min de media':'Casi nunca'}</small>{cell.top&&cell.minutes>=1&&<span>Sobre todo {appLabel(cell.top,data.apps).name}</span>}</div>}
  </div>}
  {busyCells.length>0&&<details className="activity-table"><summary>Ver tabla</summary><table><thead><tr><th scope="col">Día</th><th scope="col">Hora</th><th scope="col">Media</th><th scope="col">Sobre todo</th></tr></thead>
   <tbody>{busyCells.map(c=><tr key={c.weekday*24+c.hour}><td>{WEEKDAYS[c.weekday]}</td><td>{String(c.hour).padStart(2,'0')}:00</td><td>{Math.round(c.minutes)} min</td><td>{c.top?appLabel(c.top,data.apps).name:''}</td></tr>)}</tbody></table></details>}
  <div className="rt-two rt-weeks-bottom">
   <ColumnChart id="rt-series" title="Horas delante del PC" subtitle="Últimos 30 días" format={n=>duration(n*3600)} axisFormat={n=>n.toLocaleString('es-ES',{maximumFractionDigits:1})+' h'} tableHeader={['Día','Tiempo']}
    columns={data.series.map((d,i)=>({key:d.day,label:new Date(d.day+'T12:00:00').toLocaleDateString('es-ES',{weekday:'short',day:'numeric',month:'short'}),axisLabel:i%5===4?String(Number(d.day.slice(8))):'',value:d.hours}))}/>
   <div>
    <h3 className="rt-subtitle">Lo que más usas · 30 días</h3>
    {!data.top.length?<p className="rt-empty-line">Sin datos todavía.</p>:<ol className="rt-top">{data.top.map(t=><li key={t.key}><span><b>{t.name}</b><small>{categoryLabel[t.cat]}{t.sub?' · '+t.sub:''}</small></span><span className="rt-meter" aria-hidden="true"><i style={{width:t.seconds/data.top[0].seconds*100+'%'}}/></span><b>{duration(t.seconds)}</b></li>)}</ol>}
   </div>
  </div>
 </section>;
}

export function SettingsPanel({status,save,erase,turnOff,busy,day}:{status:RoutineStatus;save:(patch:Partial<RoutineSettings>)=>Promise<boolean>;erase:(what:{minutos?:number;dia?:string;todo?:boolean})=>void;turnOff:()=>void;busy:boolean;day:string}){
 const s=status.ajustes;
 const [draft,setDraft]=useState(()=>({...s,privadoApps:s.privadoApps.join('\n'),privadoTitulos:s.privadoTitulos.join('\n'),juegos:s.juegos.join('\n')}));
 const [saved,setSaved]=useState(false);
 const set=<K extends keyof typeof draft>(k:K,v:(typeof draft)[K])=>{setDraft(d=>({...d,[k]:v}));setSaved(false);};
 // Solo lo que se edita aquí: encender, apagar y pausar van por su lado y un formulario abierto no debe deshacerlo.
 const submit=async(e:React.FormEvent)=>{e.preventDefault();const {capturas,lector,ia,pantallas,intervalo,iaCada,diasCapturas,diasRegistro,ausenteTras,modelo,iaJugando,modeloLigero,iaAlMomento}=draft;
  const ok=await save({capturas,lector,ia,pantallas,intervalo,iaCada,diasCapturas,diasRegistro,ausenteTras,modelo:modelo.trim(),iaJugando,modeloLigero:modeloLigero.trim(),iaAlMomento,privadoApps:lines(draft.privadoApps,true),privadoTitulos:lines(draft.privadoTitulos),juegos:lines(draft.juegos,true)});setSaved(ok);};
 const choice=(k:'intervalo'|'ausenteTras'|'diasCapturas'|'diasRegistro'|'iaCada',label:string,options:[number,string][])=><label>{label}<select value={draft[k]} onChange={e=>set(k,Number(e.target.value))}>{(options.some(([v])=>v===draft[k])?options:[...options,[draft[k],String(draft[k])] as [number,string]]).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>;
 return <details className="rt-panel rt-settings">
  <summary><Settings2 size={17}/> Ajustes del observador <small>{formatBytes(status.disco.bytes)} en {status.disco.dias} {status.disco.dias===1?'día':'días'}</small></summary>
  <form onSubmit={e=>void submit(e)}>
   <fieldset><legend>Qué guarda</legend>
    <label className="rt-check"><input type="checkbox" checked={draft.capturas} onChange={e=>set('capturas',e.target.checked)}/> Guardar capturas de la pantalla</label>
    <label className="rt-check"><input type="checkbox" checked={draft.lector} onChange={e=>set('lector',e.target.checked)} disabled={!status.lector.disponible}/> Leer el texto de las capturas {status.lector.disponible?'(lector de Windows, '+status.lector.idioma+')':'(este Windows no tiene lector)'}</label>
    <label className="rt-check"><input type="checkbox" checked={draft.ia} onChange={e=>set('ia',e.target.checked)}/> IA local: describir las capturas y escribir el resumen del día</label>
    <label className="rt-check"><input type="checkbox" checked={draft.iaAlMomento} onChange={e=>set('iaAlMomento',e.target.checked)} disabled={!draft.ia}/> Leer cada captura al momento: la IA se queda cargada en la gráfica mientras usas el PC y la suelta en cuanto empiezas a jugar</label>
    <label className="rt-check"><input type="checkbox" checked={draft.iaJugando} onChange={e=>set('iaJugando',e.target.checked)} disabled={!draft.ia}/> Leer también mientras juegas, en modo ligero: un modelo pequeño solo en el procesador ({status.ia.ligero?.hilos??4} hilos, como mucho el {status.ia.ligero?.procesador??25} %, prioridad mínima), sin tocar la gráfica</label>
    <label>Qué pantalla<select value={draft.pantallas} onChange={e=>set('pantallas',e.target.value as RoutineSettings['pantallas'])}><option value="activa">La de la ventana que usas</option><option value="todas">Todas, cada una a tamaño completo</option></select></label>
    {choice('intervalo','Una captura cada',[[30,'30 segundos'],[60,'minuto'],[120,'2 minutos'],[300,'5 minutos'],[600,'10 minutos']])}
    {choice('ausenteTras','Fuera tras',[[120,'2 min sin teclado ni ratón'],[180,'3 min sin teclado ni ratón'],[300,'5 min sin teclado ni ratón'],[600,'10 min sin teclado ni ratón']])}
   </fieldset>
   <fieldset><legend>Cuánto tiempo</legend>
    {choice('diasCapturas','Las capturas se borran a los',[[3,'3 días'],[7,'7 días'],[14,'14 días'],[30,'30 días'],[90,'90 días']])}
    {choice('diasRegistro','El registro y los resúmenes',[[0,'se guardan siempre'],[365,'un año'],[90,'90 días'],[30,'30 días']])}
    {choice('iaCada',draft.iaAlMomento?'Repasa lo que quede sin leer cada':'La IA se pone en marcha cada',[[5,'5 minutos'],[10,'10 minutos'],[30,'30 minutos'],[60,'hora']])}
    <label>Modelo de la IA (Ollama)<input value={draft.modelo} onChange={e=>set('modelo',e.target.value)} spellCheck={false} maxLength={80}/></label>
    <label>Modelo ligero, mientras juegas<input value={draft.modeloLigero} onChange={e=>set('modeloLigero',e.target.value)} spellCheck={false} maxLength={80} disabled={!draft.ia||!draft.iaJugando}/></label>
   </fieldset>
   <fieldset className="rt-lists"><legend>Privado y juegos</legend>
    <label>Programas que nunca se capturan (el nombre del .exe, uno por línea)<textarea rows={4} value={draft.privadoApps} onChange={e=>set('privadoApps',e.target.value)} spellCheck={false}/></label>
    <label>Ventanas que nunca se capturan (si el título contiene…)<textarea rows={4} value={draft.privadoTitulos} onChange={e=>set('privadoTitulos',e.target.value)} spellCheck={false}/></label>
    <label>Juegos que no detecta solo (el nombre del .exe)<textarea rows={4} value={draft.juegos} onChange={e=>set('juegos',e.target.value)} spellCheck={false} placeholder="minecraft.exe"/></label>
   </fieldset>
   <div className="rt-form-bar"><span>{saved?'Guardado.':'De lo privado solo se apunta el tiempo, como «Privado».'}</span><button className="primary" disabled={busy}>GUARDAR</button></div>
  </form>
  <div className="rt-danger">
   <h3><Trash2 size={17}/> Borrar</h3>
   <div><button className="outline" disabled={busy} onClick={()=>erase({minutos:15})}>LOS ÚLTIMOS 15 MINUTOS</button><button className="outline" disabled={busy} onClick={()=>{if(confirm('¿Borrar todo lo de '+dayLabel(day,dayKey(new Date())).toLowerCase()+'? No se puede deshacer.'))erase({dia:day});}}>ESTE DÍA</button><button className="outline" disabled={busy} onClick={()=>{if(confirm('¿Borrar toda la rutina: registro, capturas y resúmenes? No se puede deshacer.'))erase({todo:true});}}>TODO</button></div>
   <p>Todo vive cifrado en <code>{status.carpeta}</code>, fuera de OneDrive. Solo este usuario de Windows puede abrirlo.</p>
   <button className="text-link" onClick={turnOff} disabled={busy}><Power size={14}/> Apagar el observador</button>
  </div>
 </details>;
}

// ---------- la sección ----------
export default function Routine(){
 const [status,setStatus]=useState<RoutineStatus|null>(null),[problem,setProblem]=useState<Problem>('');
 const [today,setToday]=useState(()=>dayKey(new Date())),[day,setDay]=useState(()=>dayKey(new Date()));
 const [view,setView]=useState<DayView|null>(null),[digests,setDigests]=useState<Digest[]|null>(null);
 const [overrides,setOverrides]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[tick,setTick]=useState(0);
 useEffect(()=>{setOverrides(readOverrides());},[]);
 const active=!!status?.activo;
 async function loadStatus(){
  const r=await getJson('/estado');
  const s=r.status===200?parseStatus(r.json):null;
  if(s){setStatus(s);setProblem('');}
  else{setProblem(r.status===503||r.status===0?'program':'failed');if(r.status===503)setStatus(null);}
  setToday(dayKey(new Date()));setTick(t=>t+1);
  return s;
 }
 async function loadDay(d:string){const r=await getJson('/dia?d='+d,20000);const v=r.status===200?parseDay(r.json):null;setView(old=>v??(old?.dia===d?old:null));}
 async function loadDigests(){const r=await getJson('/dias?n=120',30000);if(r.status===200)setDigests(parseDigests(r.json));}
 useEffect(()=>{void loadStatus();},[]);
 useEffect(()=>{if(active){void loadDay(day);}},[active,day]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(active)void loadDigests();},[active,status?.ia.ultima]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(active&&day===today)void loadDay(day);},[status?.ia.ultima]);// eslint-disable-line react-hooks/exhaustive-deps
 // Al día: el estado cada 15 s (5 s mientras la IA lee) y el día de hoy cada minuto, solo con la ventana a la vista.
 const reading=status?.ia.estado==='leyendo'||status?.ia.estado==='leyendo-ligero';
 useEffect(()=>{
  const every=reading?5000:15000;
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void loadStatus();},every);
  const focus=()=>{if(document.visibilityState==='visible')void loadStatus();};
  document.addEventListener('visibilitychange',focus);
  return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',focus);};
 },[reading]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(active&&day===today&&tick%4===0&&tick>0)void loadDay(day);},[tick]);// eslint-disable-line react-hooks/exhaustive-deps
 async function act(path:string,body:unknown,done?:string){
  setBusy(true);setNote('');
  const r=await postJson(path,body);
  setBusy(false);
  const s=r.status===200?parseStatus(r.json):null;
  if(!s){setNote(errorOf(r.json));return null;}
  setStatus(s);if(done)setNote(done);
  return s;
 }
 const turnOn=()=>void act('/ajustes',{activo:true},'Observador encendido. Lo verás llenarse en unos minutos.');
 const turnOff=()=>{if(confirm('¿Apagar el observador? Deja de mirar; lo guardado se queda.'))void act('/ajustes',{activo:false},'Observador apagado.');};
 const pause=(minutos:number)=>void act('/pausa',{minutos},minutos===0?'Observador reanudado.':minutos<0?'En pausa hasta que lo reanudes.':'En pausa una hora.');
 const read=(summary?:string)=>void act('/leer',summary?{resumen:summary}:{},summary?'La IA está escribiendo el resumen. Tarda un poco la primera vez.':'La IA se ha puesto a leer.').then(s=>{if(s)window.setTimeout(()=>void loadDay(day),4000);});
 const erase=(what:{minutos?:number;dia?:string;todo?:boolean})=>void act('/borrar',what,'Borrado.').then(s=>{if(s){void loadDay(day);void loadDigests();}});
 const save=async(patch:Partial<RoutineSettings>)=>!!(await act('/ajustes',patch,'Ajustes guardados.'));
 const setCategory=(key:string,cat:string)=>{setOverrides(old=>{const next={...old,[key]:cat};try{localStorage.setItem(ROUTINE_PREFS,JSON.stringify({categorias:next}));}catch{/* sin sitio */}return next;});};
 const model=useMemo(()=>view&&view.dia===day?dayModel(view,overrides):null,[view,day,overrides]);
 const weeks=useMemo(()=>digests?routineModel(digests,today,overrides):null,[digests,today,overrides]);
 const now=new Date(),nowSec=day===today?now.getHours()*3600+now.getMinutes()*60+now.getSeconds():null;
 const paused=!!status?.pausado,ai=status?aiText(status):null;
 const ahora=status?.ahora,ahoraLabel=ahora?appLabel(ahora.k,{[splitKey(ahora.k).exe]:{n:ahora.nombre,g:false}}):null;
 const until=status?.ajustes.pausaHasta?new Date(status.ajustes.pausaHasta):null;
 const pill=!status?null:!status.activo?['off','APAGADO']:paused?['pause','EN PAUSA']:['on','ENCENDIDO'];

 return <section className="routine" aria-label="Rutina">
  <div className="collection-heading rt-heading">
   <div><div className="eyebrow">OBSERVADOR · SOLO EN ESTE PC</div><h1>Rutina<span>.</span></h1><p>Lo que haces en tu PC, visto y contado por NEXUS.</p></div>
   {status&&pill&&<div className="rt-controls">
    <span className={'rt-pill '+pill[0]}><i/> {pill[1]}</span>
    {status.activo&&!paused&&<><button className="outline" onClick={()=>pause(60)} disabled={busy}><Pause size={15}/> PAUSAR 1 H</button><button className="outline" onClick={()=>pause(-1)} disabled={busy}>HASTA QUE DIGA</button></>}
    {status.activo&&paused&&<button className="primary" onClick={()=>pause(0)} disabled={busy}><Play size={15}/> REANUDAR</button>}
   </div>}
  </div>
  {note&&<div className="notice" role="status">{note}<button aria-label="Cerrar aviso" onClick={()=>setNote('')}><X size={16}/></button></div>}
  {problem==='program'&&!status&&<div className="empty"><div className="empty-glyph"><ScanEye/></div><h2>La Rutina vive en el programa NEXUS-R.</h2><p>El observador va dentro de NEXUS-R.exe, el programa del escritorio, y ahora no responde. Ábrelo con su icono; si es la primera vez, actualízalo antes con <code>scripts\instalar-programa.ps1</code>.</p><button className="outline" onClick={()=>void loadStatus()}><RefreshCw size={15}/> VOLVER A MIRAR</button></div>}
  {problem==='failed'&&!status&&<div className="notice error" role="alert">El observador ha respondido algo que NEXUS no entiende. Puede que el programa sea de otra versión: actualízalo con <code>scripts\instalar-programa.ps1</code>.<button onClick={()=>void loadStatus()}>Reintentar</button></div>}
  {!status&&!problem&&<div className="empty compact"><LoaderCircle className="spin"/> Buscando al observador…</div>}
  {status&&!status.activo&&<Consent status={status} turnOn={turnOn} busy={busy}/>}
  {status&&status.activo&&<>
   <div className="rt-now" role="status">
    <span className={'rt-now-dot'+(paused?' pause':ahora?.estado===2?' away':'')} aria-hidden="true"/>
    <span className="rt-now-text">{paused?<>En pausa {status.ajustes.pausaIndefinida?'hasta que lo reanudes':until?'hasta las '+until.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}):''}. No mira ni guarda nada.</>
     :ahora&&ahoraLabel?(ahora.estado===2?<>Fuera desde las {clock(ahora.desde)}.</>:<><small>AHORA</small><b>{ahoraLabel.name}</b>{ahora.titulo&&ahora.titulo!==ahoraLabel.name?<em>{ahora.titulo}</em>:null}<small>desde las {clock(ahora.desde)} · {stateText[ahora.estado]}</small></>)
     :'Mirando… la primera lectura llega en unos segundos.'}</span>
    {ai&&<span className={'rt-ai '+ai.tone}><Brain size={15}/> {ai.text}{status.ajustes.ia&&(status.ia.pendientes>0)&&!reading&&<button className="text-link" onClick={()=>read()} disabled={busy}>Leer ahora</button>}</span>}
   </div>
   {status.ia.error&&status.ajustes.ia&&<p className="rt-ai-error">Último fallo de la IA: {status.ia.error}</p>}
   <div className="rt-daynav">
    <button className="rt-arrow" aria-label="Día anterior" onClick={()=>setDay(shiftDay(day,-1))}><ChevronLeft size={20}/></button>
    <h2>{capital(dayLabel(day,today))}{day===today&&<small>{new Date(day+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'})}</small>}</h2>
    <button className="rt-arrow" aria-label="Día siguiente" disabled={day>=today} onClick={()=>setDay(shiftDay(day,1))}><ChevronRight size={20}/></button>
    <input type="date" aria-label="Elegir día" value={day} max={today} onChange={e=>{const v=e.target.value;if(/^\d{4}-\d{2}-\d{2}$/.test(v)&&v<=today)setDay(v);}}/>
    {day!==today&&<button className="text-link" onClick={()=>setDay(today)}>Volver a hoy</button>}
   </div>
   {!model?<div className="empty compact"><LoaderCircle className="spin"/> Leyendo el día…</div>:<>
    <section className="rt-summary" aria-labelledby="rt-summary-title">
     <div className="rt-summary-head"><span className="mono"><Sparkles size={13}/> RESUMEN DEL DÍA · IA EN TU PC{view?.resumen?.parcial&&view.resumen.hecho?' · HASTA LAS '+view.resumen.hecho.slice(11,16):''}</span>
      {status.ajustes.ia&&model.present>=600&&<button className="text-link" onClick={()=>read(day)} disabled={busy||reading}>{reading?<><LoaderCircle size={13} className="spin"/> La IA está trabajando…</>:view?.resumen?'Volver a escribirlo':'Escribirlo ahora'}</button>}</div>
     {view?.resumen?<><h3 id="rt-summary-title">{view.resumen.titular||'Tu día'}</h3><p>{view.resumen.resumen}</p>
      {view.resumen.momentos.length>0&&<ol className="rt-moments">{view.resumen.momentos.map((m,i)=><li key={i}><b>{m.hora}</b><span>{m.texto}</span></li>)}</ol>}</>
     :<><h3 id="rt-summary-title">{model.present<600?'Todavía es pronto para contarlo.':day===today?(status.ajustes.iaAlMomento?'El resumen de hoy está en camino.':'El resumen de hoy llegará mañana.'):'Este día aún no tiene resumen.'}</h3>
      <p>{!status.ajustes.ia?'La IA está apagada en los ajustes: solo se guardan las capturas y su texto.':model.present<600?'Cuando haya algo más que contar, la IA escribirá aquí el resumen.':day===today?(status.ajustes.iaAlMomento?'La IA lo escribe sola cada hora, a medida que lee las capturas de hoy. Si lo quieres ya, pulsa «Escribirlo ahora».':'La IA escribe sola el resumen de cada día cuando termina. Si quieres uno de lo que llevas, pulsa «Escribirlo ahora».'):'La IA lo escribe sola en cuanto la gráfica esté libre.'}</p></>}
    </section>
    <Tiles model={model} shots={model.captures.length}/>
    <Timeline model={model} apps={view!.apps} now={nowSec}/>
    <AppList model={model} setCategory={setCategory}/>
    <Gallery day={day} model={model}/>
   </>}
   {weeks&&<Weeks data={weeks}/>}
   <SettingsPanel status={status} save={save} erase={erase} turnOff={turnOff} busy={busy} day={day}/>
  </>}
 </section>;
}
