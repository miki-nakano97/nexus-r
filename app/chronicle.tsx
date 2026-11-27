'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,Crown,Eye,Flame,Gem,Hourglass,Moon,Sunrise,Sun,Sunset,Trophy,Zap,Footprints,Sparkles} from 'lucide-react';
import type {Entry} from './lib/model';
import type {Target} from './lib/feed';
import type {ScanProgress} from './lib/scan-library';
import ColumnChart from './column-chart';
import Picture from './picture';
import {monthNames} from './lib/report';
import {type AchievementLog,type Unlock,dated,dayCounts,heatmap,yearSummary,chronicleYears,yearlyCounts,rhythm,perfectTimeline,onThisDay,chronicleRecords,rarityBreakdown,rarest,rarityTier,formatPercent,longDate,shortDate,spanLabel,yearsAgo,iconUrl} from './lib/chronicle';

const fmt=(n:number)=>n.toLocaleString('es-ES');
const plural=(n:number,one:string,many:string)=>fmt(n)+' '+(n===1?one:many);
const weekdayDate=(day:string)=>{const s=new Date(day+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'});return s.charAt(0).toUpperCase()+s.slice(1);};

/** A Steam achievement icon; falls back to a trophy when Steam has none or the image fails. */
export function AchievementIcon({appid,icon,locked=false,size=44}:{appid:number;icon:string;locked?:boolean;size?:number}){
 const [broken,setBroken]=useState(false);
 const src=iconUrl(appid,icon);
 return <span className={'ach-icon'+(locked?' locked':'')} style={{width:size,height:size}} aria-hidden="true">{src&&!broken?<img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>:<Trophy size={Math.round(size*.45)}/>}</span>;
}

/** GitHub-style year grid. One hue, five steps; the tooltip and the month table carry the exact numbers. */
function Heatmap({year,days,titles}:{year:number;days:ReturnType<typeof dayCounts>;titles:Map<string,string>}){
 const map=useMemo(()=>heatmap(year,days),[year,days]);
 const [tip,setTip]=useState<{day:string;x:number;y:number;below:boolean}|null>(null);
 const scroller=useRef<HTMLDivElement>(null);
 useEffect(()=>{const s=scroller.current;if(!s)return;const now=new Date();s.scrollLeft=year===now.getFullYear()?s.scrollWidth:0;},[year]);
 function track(e:React.PointerEvent){
  const cell=(e.target as HTMLElement).closest<HTMLElement>('[data-day]');
  if(!cell){setTip(null);return;}
  const r=cell.getBoundingClientRect();
  setTip({day:cell.dataset.day!,x:Math.max(110,Math.min(window.innerWidth-110,r.left+r.width/2)),y:r.top<140?r.bottom:r.top,below:r.top<140});
 }
 const info=tip?days.get(tip.day):undefined;
 const games=info?[...info.games].sort((a,b)=>b[1]-a[1]).slice(0,3):[];
 const active=[...days.keys()].filter(d=>d.startsWith(year+'-')).length;
 return <div className="heat">
  <div className="heat-scroll" ref={scroller} onPointerMove={track} onPointerLeave={()=>setTip(null)}>
   <div className="heat-inner">
    <div className="heat-months" aria-hidden="true" style={{gridTemplateColumns:'repeat('+map.weeks.length+',var(--cell))'}}>{map.months.map(m=><span key={m.label} style={{gridColumnStart:m.week+1}}>{m.label}</span>)}</div>
    <div className="heat-body">
     <div className="heat-days" aria-hidden="true"><span>lun</span><span/><span>mié</span><span/><span>vie</span><span/><span>dom</span></div>
     <div className="heat-grid" role="img" aria-label={'Calendario de '+year+': '+plural(active,'día','días')+' con logros. El detalle está en la tabla por meses.'}>
      {map.weeks.map((w,i)=><div className="heat-week" key={i}>{w.map(c=><i key={c.day} data-day={c.inYear&&!c.future?c.day:undefined} className={'l'+c.level+(c.inYear?'':' out')+(c.future?' future':'')+(tip?.day===c.day?' on':'')}/>)}</div>)}
     </div>
    </div>
   </div>
  </div>
  {tip&&<div className={'heat-tip'+(tip.below?' below':'')} role="tooltip" style={{left:tip.x,top:tip.y}}><b>{weekdayDate(tip.day)}</b><span>{info?plural(info.count,'logro','logros'):'Sin logros'}</span>{games.map(([g,n])=><small key={g}>{titles.get(g)||'Juego de Steam'} · {n}</small>)}</div>}
  <div className="heat-legend" aria-hidden="true"><span>Menos</span>{[0,1,2,3,4].map(l=><i key={l} className={'l'+l}/>)}<span>Más</span></div>
 </div>;
}

function OnThisDay({memories,titles,open}:{memories:ReturnType<typeof onThisDay>;titles:Map<string,string>;open:(t:Target)=>void}){
 if(!memories.length)return null;
 const today=new Date().toLocaleDateString('es-ES',{day:'numeric',month:'long'});
 return <section className="thisday" aria-labelledby="chron-thisday">
  <div className="chron-head"><h2 id="chron-thisday"><CalendarDays size={20} aria-hidden="true"/> Tal día como hoy</h2><small>Lo que conseguiste un {today} de otros años</small></div>
  <div className="thisday-years">{memories.slice(0,4).map(m=><article key={m.year}>
   <header><b>{yearsAgo(m.ago)}</b><span>{m.year} · {plural(m.items.length,'logro','logros')}</span></header>
   <ul>{m.items.slice(0,4).map((u,i)=><li key={i}><AchievementIcon appid={u.appid} icon={u.icon} size={36}/><span><b>{u.name}</b><button onClick={()=>u.game&&open({kind:'game',id:u.game})} disabled={!u.game}>{u.game?titles.get(u.game)||'Juego de Steam':'Juego de Steam'}</button></span>{u.percent!==null&&<em className={'tier-chip tier-'+rarityTier(u.percent)!.id}>{formatPercent(u.percent)}</em>}</li>)}</ul>
   {m.items.length>4&&<small className="thisday-more">y {plural(m.items.length-4,'logro más','logros más')}</small>}
  </article>)}</div>
 </section>;
}

/** Home teaser: the most striking memory of today's date, if there is one. */
export function ThisDayTeaser({log,entries,open}:{log:AchievementLog|null;entries:Entry[];open:()=>void}){
 const memories=useMemo(()=>log?onThisDay(log.unlocks):[],[log]);
 if(!memories.length)return null;
 const m=memories[0],u=m.items[0],title=entries.find(e=>e.id===u.game)?.title||'Steam';
 const total=memories.reduce((n,x)=>n+x.items.length,0);
 return <button className="thisday-teaser" onClick={open}>
  <AchievementIcon appid={u.appid} icon={u.icon} size={52}/>
  <span><small>TAL DÍA COMO HOY · {yearsAgo(m.ago).toUpperCase()}</small><b>«{u.name}»</b><em>{title}{total>1?' · y '+plural(total-1,'recuerdo más','recuerdos más')+' de este día':''}</em></span>
  <CalendarDays size={22} aria-hidden="true"/>
 </button>;
}

const profileIcons={owl:Moon,lark:Sunrise,afternoon:Sun,evening:Sunset} as const;

function Records({records,titles,open}:{records:ReturnType<typeof chronicleRecords>;titles:Map<string,string>;open:(t:Target)=>void}){
 const game=(id:string|null|undefined)=>id?titles.get(id)||'Juego de Steam':'Steam';
 const go=(id:string|null|undefined)=>()=>{if(id)open({kind:'game',id});};
 const r=records;
 const cards=[
  r.first&&{Icon:Footprints,label:'Tu primer logro',value:'«'+r.first.name+'»',detail:game(r.first.game)+' · '+longDate(r.first.at!),go:go(r.first.game)},
  r.bestDay&&{Icon:Zap,label:'Tu mejor día',value:plural(r.bestDay.count,'logro','logros'),detail:longDate(r.bestDay.day)+(r.bestDay.game?' · sobre todo en '+game(r.bestDay.game):''),go:go(r.bestDay.game)},
  r.streak.length>0&&{Icon:Flame,label:'Racha de caza',value:plural(r.streak.length,'día seguido','días seguidos'),detail:r.streak.length>1?'Del '+shortDate(r.streak.start)+' al '+shortDate(r.streak.end):shortDate(r.streak.start)},
  r.fastest&&{Icon:Hourglass,label:'Tu 100 % más rápido',value:r.fastest.entry.title,detail:plural(r.fastest.count,'logro','logros')+' '+spanLabel(r.fastest.days),go:go(r.fastest.entry.id)},
  r.longest&&r.longest!==r.fastest&&{Icon:Crown,label:'El viaje más largo',value:r.longest.entry.title,detail:'Del primer logro al 100 % '+spanLabel(r.longest.days),go:go(r.longest.entry.id)},
  r.rarest&&{Icon:Gem,label:'Tu logro más raro',value:'«'+r.rarest.name+'»',detail:game(r.rarest.game)+' · solo el '+formatPercent(r.rarest.percent!)+' de los jugadores',go:go(r.rarest.game)},
 ].filter(Boolean) as {Icon:typeof Zap;label:string;value:string;detail:string;go?:()=>void}[];
 return <section aria-labelledby="chron-records"><div className="chron-head"><h2 id="chron-records">Récords personales</h2><small>Calculados con la fecha de cada logro</small></div>
  <div className="record-grid">{cards.map(c=>{const body=<><c.Icon size={20} aria-hidden="true"/><span>{c.label}</span><b>{c.value}</b><small>{c.detail}</small></>;return c.go?<button key={c.label} className="record" onClick={c.go}>{body}</button>:<div key={c.label} className="record">{body}</div>;})}</div>
 </section>;
}

function PlatinumLine({entries,unlocks,open}:{entries:Entry[];unlocks:Unlock[];open:(t:Target)=>void}){
 const {runs,undated}=useMemo(()=>perfectTimeline(entries,unlocks),[entries,unlocks]);
 const track=useRef<HTMLOListElement>(null);
 useEffect(()=>{const t=track.current;if(t)t.scrollLeft=t.scrollWidth;},[runs.length]);
 if(!runs.length)return null;
 const items:React.ReactNode[]=[];let year=0;
 for(const r of runs){
  const y=new Date(r.completed).getFullYear();
  if(y!==year){year=y;items.push(<li key={'y'+y} className="plat-year" aria-hidden="true"><span>{y}</span></li>);}
  items.push(<li key={r.entry.id} className={r.milestone?'milestone':''}><button onClick={()=>open({kind:'game',id:r.entry.id})} aria-label={'Número '+r.n+': '+r.entry.title+', al 100 % el '+longDate(r.completed)}>
   <span className="plat-art"><Picture src={r.entry.cover} title={r.entry.title} appid={r.entry.appid}/></span>
   <span className="plat-n">#{r.n}</span>
   {r.milestone&&<span className="plat-flag">{r.n===1?'PRIMER 100 %':r.n+'.º 100 %'}</span>}
   <b>{r.entry.title}</b><small>{shortDate(r.completed)}</small><em>{plural(r.count,'logro','logros')} · {spanLabel(r.days)}</em>
  </button></li>);
 }
 return <section className="plat" aria-labelledby="chron-platinum">
  <div className="chron-head"><h2 id="chron-platinum"><Trophy size={20} aria-hidden="true"/> Línea de platinos</h2><small>{plural(runs.length,'juego al 100 %','juegos al 100 %')}, en el orden en que los cerraste{undated?' · '+plural(undated,'sin fecha todavía','sin fecha todavía'):''}</small></div>
  <ol className="plat-track" ref={track} tabIndex={0} aria-label="Juegos al 100 % en orden cronológico">{items}</ol>
 </section>;
}

function Rarities({unlocks,titles,open}:{unlocks:Unlock[];titles:Map<string,string>;open:(t:Target)=>void}){
 const breakdown=useMemo(()=>rarityBreakdown(unlocks),[unlocks]);
 const top=useMemo(()=>rarest(unlocks,12),[unlocks]);
 const [hover,setHover]=useState<string|null>(null);
 if(!breakdown.known)return null;
 const shown=breakdown.tiers.filter(t=>t.count>0);
 const active=breakdown.tiers.find(t=>t.id===hover);
 return <section className="rarity" aria-labelledby="chron-rare">
  <div className="chron-head"><h2 id="chron-rare"><Gem size={20} aria-hidden="true"/> Rarezas</h2><small>Según el porcentaje de jugadores de Steam que tiene cada logro</small></div>
  <div className="rarity-plot" onMouseLeave={()=>setHover(null)}>
   <div className="rarity-bar" role="img" aria-label={breakdown.tiers.map(t=>t.name+': '+fmt(t.count)).join(', ')}>
    {shown.map(t=><span key={t.id} className={'tier-'+t.id+(hover===t.id?' on':'')} style={{flexGrow:t.count}} onMouseEnter={()=>setHover(t.id)}/>)}
   </div>
   {active&&<div className="rarity-tip" role="tooltip"><b>{active.name}</b> · {active.label} · {plural(active.count,'logro','logros')} ({Math.round(active.count/breakdown.known*1000)/10} %)</div>}
  </div>
  <ul className="rarity-legend">{breakdown.tiers.map(t=><li key={t.id} onMouseEnter={()=>setHover(t.id)} onMouseLeave={()=>setHover(null)}><i className={'tier-'+t.id}/><span><b>{t.name}</b><small>{t.label}</small></span><strong>{fmt(t.count)}</strong></li>)}</ul>
  {breakdown.unknown>0&&<p className="chron-note">{plural(breakdown.unknown,'logro todavía sin dato de rareza','logros todavía sin dato de rareza')}.</p>}
  <h3>Tus logros más raros</h3>
  <ol className="rare-grid">{top.map((u,i)=>{const tier=rarityTier(u.percent)!;return <li key={i}><button onClick={()=>u.game&&open({kind:'game',id:u.game})}>
   <AchievementIcon appid={u.appid} icon={u.icon}/>
   <span><b>{u.name}</b><small>{u.game?titles.get(u.game)||'Juego de Steam':'Juego de Steam'}{u.at?' · '+shortDate(u.at):''}</small></span>
   <em className={'tier-chip tier-'+tier.id}>{formatPercent(u.percent!)}</em>
  </button></li>;})}</ol>
 </section>;
}

type HuntItem={appid:number;game:string;apiname:string;name:string;description:string;icon:string;hidden:boolean;percent:number|null};
type Hunt={easy:HuntItem[];almost:{appid:number;game:string;pending:HuntItem[]}[]};

/** Pending achievements worth chasing next. Fetched on demand: it needs the locked ones, which the log does not carry. */
function HuntGuide({titles,open,version}:{titles:Map<string,string>;open:(t:Target)=>void;version:number}){
 const [hunt,setHunt]=useState<Hunt|null>(null),[failed,setFailed]=useState(false),[revealed,setRevealed]=useState<Set<string>>(new Set());
 useEffect(()=>{const abort=new AbortController();fetch('/api/achievements?view=hunt',{signal:abort.signal}).then(r=>r.ok?r.json() as Promise<Hunt>:Promise.reject(new Error())).then((d:Hunt)=>{setHunt({easy:Array.isArray(d.easy)?d.easy:[],almost:Array.isArray(d.almost)?d.almost:[]});setFailed(false);}).catch(()=>{if(!abort.signal.aborted)setFailed(true);});return()=>abort.abort();},[version]);
 const row=(a:HuntItem,showGame:boolean)=>{const key=a.appid+':'+a.apiname,masked=a.hidden&&!revealed.has(key),tier=rarityTier(a.percent);return <li key={key} className="hunt-row">
  <AchievementIcon appid={a.appid} icon={a.icon} locked size={40}/>
  <span><b>{masked?'Logro oculto':a.name}</b>{masked?<button className="reveal" onClick={()=>setRevealed(s=>new Set(s).add(key))}><Eye size={13} aria-hidden="true"/> Mostrar (puede contener spoilers)</button>:a.description&&<small>{a.description}</small>}{showGame&&<button className="hunt-game-link" onClick={()=>open({kind:'game',id:a.game})}>{titles.get(a.game)||'Juego de Steam'}</button>}</span>
  {a.percent!==null&&tier&&<em className={'tier-chip tier-'+tier.id} title={'Lo tiene el '+formatPercent(a.percent)+' de los jugadores'}>{formatPercent(a.percent)}</em>}
 </li>;};
 return <section className="hunt" aria-labelledby="hunt-title">
  <div className="chron-head"><h2 id="hunt-title"><Sparkles size={20} aria-hidden="true"/> Guía de caza</h2><small>Lo que te falta en juegos que ya has empezado, del logro más común al más raro</small></div>
  {failed?<p className="chron-note">No se ha podido cargar la guía. Se reintentará al volver a esta sección.</p>:!hunt?<p className="chron-note">Buscando tus próximos logros…</p>:!hunt.easy.length&&!hunt.almost.length?<p className="chron-note">No hay logros pendientes con datos de rareza. Aparecerán tras la próxima revisión de Steam.</p>:
  <div className="hunt-cols">
   <div><h3>Los más fáciles</h3><p className="chron-note">El porcentaje es la parte de jugadores de Steam que ya lo tiene.</p><ol className="hunt-list">{hunt.easy.slice(0,12).map(a=>row(a,true))}</ol></div>
   <div><h3>A un paso del 100 %</h3>{hunt.almost.length?hunt.almost.map(g=><article className="hunt-game" key={g.appid}>
    <header><button onClick={()=>open({kind:'game',id:g.game})}>{titles.get(g.game)||'Juego de Steam'}</button><small>{g.pending.length===1?'Te falta 1 logro':'Te faltan '+g.pending.length+' logros'}</small></header>
    <ol className="hunt-list">{g.pending.map(a=>row(a,false))}</ol>
   </article>):<p className="chron-note">Ningún juego empezado está a menos de cuatro logros del 100 %.</p>}</div>
  </div>}
 </section>;
}

/** "Crónica": the whole achievement history, dated, on one page. */
export default function Chronicle({entries,log,open,syncing,progress}:{entries:Entry[];log:AchievementLog|null;open:(t:Target)=>void;syncing:boolean;progress:ScanProgress|null}){
 const titles=useMemo(()=>new Map(entries.map(e=>[e.id,e.title])),[entries]);
 const unlocks=useMemo(()=>log?.unlocks||[],[log]);
 const all=useMemo(()=>dated(unlocks),[unlocks]);
 const days=useMemo(()=>dayCounts(unlocks),[unlocks]);
 const years=useMemo(()=>chronicleYears(unlocks),[unlocks]);
 const [picked,setPicked]=useState<number|null>(null);
 const year=picked!==null&&years.includes(picked)?picked:years[0]??new Date().getFullYear();
 const summary=useMemo(()=>yearSummary(year,unlocks),[year,unlocks]);
 const timeline=useMemo(()=>perfectTimeline(entries,unlocks),[entries,unlocks]);
 const records=useMemo(()=>chronicleRecords(unlocks,timeline.runs),[unlocks,timeline]);
 const beat=useMemo(()=>rhythm(unlocks),[unlocks]);
 const career=useMemo(()=>yearlyCounts(unlocks),[unlocks]);
 const memories=useMemo(()=>onThisDay(unlocks),[unlocks]);
 // The hunt guide is a heavier query: refresh it when a Steam review ends, not every time the log grows during one.
 const huntVersion=useRef(unlocks.length);
 if(!syncing)huntVersion.current=unlocks.length;
 const head=<div className="collection-heading"><div><div className="eyebrow">ARCHIVO / 05</div><h1>Crónica<span>.</span></h1><p>Cada logro, con su fecha. Tu historia de cazador, día a día.</p></div></div>;
 if(!log)return <div className="chronicle">{head}<div className="empty compact">Abriendo tu crónica…</div></div>;
 if(!all.length)return <div className="chronicle">{head}<section className="chron-empty">
  <CalendarDays size={34} aria-hidden="true"/>
  <h2>Tu crónica se está escribiendo<span className="red">.</span></h2>
  <p>La próxima revisión de Steam descargará la fecha, la rareza y el icono de cada logro. La primera vez recorre toda la biblioteca y tarda unos minutos; después solo actualiza lo que cambia.</p>
  {syncing&&progress&&progress.total>0?<><progress value={progress.checked} max={progress.total} aria-label="Revisión de Steam"/><small>{fmt(progress.checked)} de {fmt(progress.total)} juegos revisados</small></>:<small>{unlocks.length?'Steam no ha dado fechas para tus logros todavía.':'Se pondrá en marcha sola al abrir NEXUS-R con Steam conectado.'}</small>}
 </section></div>;
 const ProfileIcon=beat.profile?profileIcons[beat.profile.id as keyof typeof profileIcons]:Moon;
 const first=records.first?new Date(records.first.at!).getFullYear():year;
 return <div className="chronicle">
  {head}
  <div className="chron-stats">
   <article><span>Logros con fecha</span><strong>{fmt(all.length)}</strong><small>desde {first}</small></article>
   <article><span>Días de caza</span><strong>{fmt(records.activeDays)}</strong><small>con al menos un logro</small></article>
   <article><span>Años cazando</span><strong>{fmt(records.years)}</strong><small>{career.length>1?first+' – '+career.at(-1)!.year:String(first)}</small></article>
   <article><span>Racha récord</span><strong>{fmt(records.streak.length)}</strong><small>{records.streak.length===1?'día':'días seguidos'}</small></article>
  </div>
  {syncing&&progress&&progress.remaining>0&&<p className="chron-note">Steam sigue revisando tu biblioteca ({fmt(progress.checked)} de {fmt(progress.total)}). La crónica se completa sola.</p>}
  <OnThisDay memories={memories} titles={titles} open={open}/>
  <section className="calendar" aria-labelledby="chron-calendar">
   <div className="chron-head"><h2 id="chron-calendar">Calendario {year}</h2>
    <div className="year-chips" role="group" aria-label="Año del calendario">{years.map(y=><button key={y} aria-pressed={y===year} onClick={()=>setPicked(y)}>{y}</button>)}</div>
   </div>
   <Heatmap year={year} days={days} titles={titles}/>
   <div className="calendar-facts">
    <span><b>{fmt(summary.total)}</b> {summary.total===1?'logro':'logros'}</span>
    <span><b>{fmt(summary.activeDays)}</b> {summary.activeDays===1?'día activo':'días activos'}</span>
    <span><b>{fmt(summary.games)}</b> {summary.games===1?'juego':'juegos'}</span>
    {summary.best&&<span>Mejor día: <b>{shortDate(summary.best.day)}</b> ({fmt(summary.best.count)})</span>}
    {summary.streak.length>1&&<span>Racha: <b>{plural(summary.streak.length,'día','días')}</b></span>}
   </div>
   <details className="activity-table"><summary>Ver por meses</summary><table><thead><tr><th scope="col">Mes</th><th scope="col">Logros</th></tr></thead><tbody>{summary.months.map((n,i)=><tr key={i}><td>{monthNames[i]}</td><td>{fmt(n)}</td></tr>)}</tbody></table></details>
  </section>
  <div className="chron-charts">
   {career.length>0&&<ColumnChart id="chron-career" title="Tu carrera de cazador" subtitle="Logros por año" format={n=>plural(n,'logro','logros')} axisFormat={fmt} tableHeader={['Año','Logros']}
    columns={career.map((c,i)=>({key:String(c.year),label:String(c.year),axisLabel:career.length<=12||i%2===(career.length-1)%2?String(c.year).slice(-2):'',value:c.count}))}/>}
   <section className="rhythm" aria-labelledby="chron-rhythm">
    <div className="rhythm-profile">{beat.profile&&<><ProfileIcon size={26} aria-hidden="true"/><span><small>TU RITMO</small><b id="chron-rhythm">{beat.profile.name}</b><em>{beat.profile.line} Tu hora punta: las {String(beat.peak).padStart(2,'0')}:00.</em></span></>}</div>
    <ColumnChart id="chron-hours" title="Por hora del día" subtitle="Hora local" format={n=>plural(n,'logro','logros')} axisFormat={fmt} tableHeader={['Hora','Logros']}
     columns={beat.hours.map((n,h)=>({key:'h'+h,label:String(h).padStart(2,'0')+':00 – '+String(h).padStart(2,'0')+':59',axisLabel:h%6===0?h+' h':'',value:n}))}/>
    <ColumnChart id="chron-weekdays" title="Por día de la semana" subtitle="Lunes a domingo" format={n=>plural(n,'logro','logros')} axisFormat={fmt} tableHeader={['Día','Logros']}
     columns={['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'].map((d,i)=>({key:d,label:d,axisLabel:d.slice(0,3),value:beat.weekdays[i]}))}/>
   </section>
  </div>
  <Records records={records} titles={titles} open={open}/>
  <PlatinumLine entries={entries} unlocks={unlocks} open={open}/>
  <Rarities unlocks={unlocks} titles={titles} open={open}/>
  <HuntGuide titles={titles} open={open} version={huntVersion.current}/>
 </div>;
}
