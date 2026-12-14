'use client';
import {useMemo,useState} from 'react';
import {ShieldCheck,Flame,Star,CalendarCheck,CalendarDays,RefreshCw,Check,Circle,Camera,Scale,Ruler,Dumbbell,ArrowUpRight} from 'lucide-react';
import {type BunkerData,heatmap,change,daysAgo,stateLabel,photoUrl,dayCounts} from './lib/bunker';

const fmt=(n:number)=>n.toLocaleString('es-ES',{maximumFractionDigits:2});
const signed=(n:number)=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n));
const shortDay=(s:string)=>new Date(s+'T00:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
const codeName={C:'Completado',W:'Comodín',S:'Saltado',F:'Fallado'} as const;

/** One-series line chart: SVG stretched to the panel with non-scaling strokes; labels stay HTML so they never shrink. */
export function LineChart({points,unit,label}:{points:[string,number][];unit:string;label:string}){
 const [hover,setHover]=useState<number|null>(null);
 if(!points.length)return <p className="disc-empty-line">Sin registros todavía.</p>;
 const values=points.map(p=>p[1]),lo=Math.min(...values),hi=Math.max(...values),pad=(hi-lo)*0.15||1;
 const min=lo-pad,max=hi+pad;
 const x=(i:number)=>points.length===1?50:i/(points.length-1)*100,y=(v:number)=>100-(v-min)/(max-min)*100;
 const line=points.map((p,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(p[1]).toFixed(2)).join(' ');
 const last=points[points.length-1],shown=hover===null?points.length-1:hover;
 return <figure className="disc-chart" aria-label={label+': '+points.length+' registros, último '+fmt(last[1])+' '+unit}>
  <div className="disc-chart-plot" onMouseLeave={()=>setHover(null)}>
   <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path d={line+' L '+x(points.length-1)+' 100 L '+x(0)+' 100 Z'} className="disc-area"/>
    <path d={line} className="disc-line" vectorEffect="non-scaling-stroke"/>
   </svg>
   {points.map((p,i)=><button type="button" key={p[0]+i} className={'disc-dot'+(i===shown?' on':'')} style={{left:x(i)+'%',top:y(p[1])+'%'}}
    aria-label={shortDay(p[0])+': '+fmt(p[1])+' '+unit} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)}/>)}
   <span className="disc-tip" style={{left:Math.min(88,Math.max(12,x(shown)))+'%'}}><b>{fmt(points[shown][1])} {unit}</b>{shortDay(points[shown][0])}</span>
  </div>
  <figcaption><span>{shortDay(points[0][0])}</span><span>{shortDay(last[0])}</span></figcaption>
  <details className="activity-table"><summary>Ver tabla</summary><table><thead><tr><th scope="col">Fecha</th><th scope="col">{unit||'Valor'}</th></tr></thead>
   <tbody>{points.map((p,i)=><tr key={p[0]+i}><td>{shortDay(p[0])}</td><td>{fmt(p[1])}</td></tr>)}</tbody></table></details>
 </figure>;
}

function Heatmap({data,now}:{data:BunkerData;now:Date}){
 const weeks=useMemo(()=>heatmap(data,now,26),[data,now]);
 const counts=dayCounts(data);
 return <section className="disc-panel" aria-labelledby="disc-heat">
  <div className="section-heading"><h2 id="disc-heat">Tus días<span className="disc-dot-title">.</span></h2><span className="mono">ÚLTIMAS 26 SEMANAS</span></div>
  <div className="disc-heat" role="img" aria-label={counts.C+' días completados, '+counts.W+' comodines, '+(counts.S+counts.F)+' saltados o fallados'}>
   <div className="disc-heat-days" aria-hidden="true"><span>L</span><span/><span>X</span><span/><span>V</span><span/><span>D</span></div>
   {weeks.map((w,i)=><div className="disc-heat-col" key={i}>{w.map(c=><i key={c.day} className={'c-'+(c.future?'future':c.code||'none')} title={c.future?undefined:shortDay(c.day)+' · '+(c.code?codeName[c.code]:'sin datos')}/>)}</div>)}
  </div>
  <div className="disc-legend"><span><i className="c-C"/>Completado</span><span><i className="c-W"/>Comodín</span><span><i className="c-S"/>Saltado</span><span><i className="c-F"/>Fallado</span><span><i className="c-none"/>Sin datos</span></div>
 </section>;
}

function BeforeAfter({data,cloud}:{data:BunkerData;cloud:boolean}){
 const photos=data.peso.filter(p=>p.foto);
 const [a,setA]=useState(0),[b,setB]=useState(Math.max(0,photos.length-1));
 if(!photos.length)return <section className="disc-panel" aria-labelledby="disc-ba"><div className="section-heading"><h2 id="disc-ba">Antes y después<span className="disc-dot-title">.</span></h2></div><p className="disc-empty-line"><Camera size={15}/> Aún no hay fotos de progreso. Se guardan en el pesaje semanal del búnker.</p></section>;
 const pa=photos[Math.min(a,photos.length-1)],pb=photos[Math.min(b,photos.length-1)],diff=pb.kg-pa.kg;
 const option=(p:typeof photos[number],i:number)=><option key={p.fecha+i} value={i}>{shortDay(p.fecha)} · {fmt(p.kg)} kg</option>;
 return <section className="disc-panel" aria-labelledby="disc-ba">
  <div className="section-heading"><h2 id="disc-ba">Antes y después<span className="disc-dot-title">.</span></h2><span className="mono">{photos.length} {photos.length===1?'FOTO':'FOTOS'} DE PROGRESO</span></div>
  <div className="disc-ba">
   {[[pa,a,setA,'ANTES'],[pb,b,setB,'DESPUÉS']].map(([p,i,set,label])=>{const ph=p as typeof pa;return <figure key={label as string}>
    <label><span className="mono">{label as string}</span><select value={i as number} onChange={e=>(set as (n:number)=>void)(Number(e.target.value))}>{photos.map(option)}</select></label>
    <div className="disc-photo"><img src={photoUrl(ph.foto!,cloud)} alt={'Foto de progreso del '+shortDay(ph.fecha)} loading="lazy"/></div>
    <figcaption><b>{fmt(ph.kg)} kg</b><span>{shortDay(ph.fecha)}</span></figcaption>
   </figure>;})}
  </div>
  {pa!==pb&&<p className="disc-ba-diff"><b>{signed(Math.round(diff*100)/100)} kg</b> en {Math.round((new Date(pb.fecha).getTime()-new Date(pa.fecha).getTime())/86400000)} días</p>}
 </section>;
}

function Body({data}:{data:BunkerData}){
 const weights=data.peso.map(p=>[p.fecha,p.kg] as [string,number]);
 const measures=data.medidas.filter(m=>m.serie.length);
 const [m,setM]=useState(0);
 const sel=measures[Math.min(m,Math.max(0,measures.length-1))];
 const dw=change(weights);
 return <div className="disc-two">
  <section className="disc-panel" aria-labelledby="disc-weight">
   <div className="section-heading"><h2 id="disc-weight"><Scale size={18}/> Peso<span className="disc-dot-title">.</span></h2>{dw!==null&&<span className="mono">{signed(dw)} KG DESDE EL PRIMER PESAJE</span>}</div>
   <LineChart points={weights} unit="kg" label="Peso"/>
  </section>
  <section className="disc-panel" aria-labelledby="disc-measures">
   <div className="section-heading"><h2 id="disc-measures"><Ruler size={18}/> Medidas<span className="disc-dot-title">.</span></h2>
    {measures.length>1&&<select aria-label="Medida" value={m} onChange={e=>setM(Number(e.target.value))}>{measures.map((x,i)=><option key={x.nombre} value={i}>{x.nombre}</option>)}</select>}</div>
   {sel?<LineChart points={sel.serie} unit="cm" label={sel.nombre}/>:<p className="disc-empty-line">Las medidas se apuntan en el pesaje semanal del búnker.</p>}
  </section>
 </div>;
}

function Training({data}:{data:BunkerData}){
 const list=data.ejercicios.filter(e=>e.serie.length||e.enRutina);
 if(!list.length)return null;
 return <section className="disc-panel" aria-labelledby="disc-training">
  <div className="section-heading"><h2 id="disc-training"><Dumbbell size={18}/> Entrenamiento<span className="disc-dot-title">.</span></h2><span className="mono">IGUALA O SUPERA TU ÚLTIMO DÍA</span></div>
  <div className="disc-exercises">{list.map(e=>{const last=e.serie[e.serie.length-1],best=e.serie.length?Math.max(...e.serie.map(p=>p[1])):0,d=change(e.serie);
   return <article key={e.nombre} className="disc-exercise">
    <header><h3>{e.nombre}</h3>{!e.enRutina&&<span className="mono">FUERA DE LA RUTINA</span>}</header>
    {last?<><strong>{fmt(last[1])} <small>{e.unidad}</small></strong><p>Mejor: {fmt(best)} · {e.serie.length} {e.serie.length===1?'sesión':'sesiones'}{d!==null&&<> · <b className={d>0?'up':d<0?'down':''}>{signed(d)}</b></>}</p>
     <LineChart points={e.serie.slice(-30)} unit={e.unidad} label={e.nombre}/></>:<p className="disc-empty-line">Sin sesiones todavía.</p>}
   </article>;})}</div>
 </section>;
}

export default function Discipline({data,live,reload,now,cloud=false}:{data:BunkerData|null;live:boolean;reload:()=>void;now:Date;cloud?:boolean}){
 const status=<div className={'disc-status'+(live?' live':'')} role="status">
  <i/>{live?(cloud?'BUNKER DIARIO SINCRONIZADO':'BUNKER DIARIO CONECTADO'):data?(cloud?'ÚLTIMO ENVÍO DEL BÚNKER · ':'SIN CONEXIÓN · DATOS DE ')+daysAgo(data.generado.slice(0,10),now).toUpperCase():'BUNKER DIARIO NO RESPONDE'}
  {!live&&<button className="outline" onClick={reload}><RefreshCw size={14}/> Reintentar</button>}
 </div>;
 const heading=<div className="collection-heading"><div><div className="eyebrow">ARCHIVO / 04 · BUNKER DIARIO</div><h1>Disciplina<span className="disc-dot-title">.</span></h1><p>Lo que haces cada día cuando nadie te mira.</p></div>{status}</div>;
 if(!data)return <div className="discipline">{heading}<div className="empty"><div className="empty-glyph"><ShieldCheck/></div><h2>Conecta tu búnker.</h2>
  <p>{cloud?'NEXUS recibe tus hábitos de Bunker Diario, el programa que bloquea el PC hasta que cumples tus tareas. Instala la versión 2.3 o posterior en tu PC y pega en él tu clave de vínculo (Conexiones → Bunker Diario): desde entonces envía su resumen solo.':'NEXUS lee tus hábitos de Bunker Diario, el programa que bloquea el PC hasta que cumples tus tareas. El búnker solo escucha dentro de tu PC (127.0.0.1:47913) y NEXUS te trae sus datos, también al móvil: ábrelo en el PC o instala la versión 2.2 o posterior y pulsa Reintentar.'}</p>
  <button className="outline" onClick={reload}><RefreshCw size={15}/> REINTENTAR</button></div></div>;
 const counts=dayCounts(data),hoy=data.hoy;
 const stats=[
  {Icon:Flame,value:data.racha,label:data.racha===1?'día de racha':'días de racha'},
  {Icon:Star,value:data.mejorRacha,label:'mejor racha'},
  {Icon:CalendarCheck,value:counts.C,label:counts.C===1?'día completado':'días completados'},
  {Icon:CalendarDays,value:data.comodines.restantes,label:'comodines esta semana'},
 ];
 return <div className="discipline">
  {heading}
  <section className={'disc-today state-'+hoy.estado} aria-labelledby="disc-today">
   <div className="disc-today-main">
    <span className="mono">HOY · {new Date(hoy.fecha+'T00:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'}).toUpperCase()}</span>
    <h2 id="disc-today">{hoy.estado==='pendiente'?'Búnker a las '+hoy.hora:stateLabel[hoy.estado]}<span className="disc-dot-title">.</span></h2>
    <p>{hoy.estado==='pendiente'?hoy.hechas+' de '+hoy.total+' tareas hechas':hoy.estado==='completado'?'Todas las tareas cumplidas. El PC es tuyo.':hoy.estado==='comodin'?'Día de descanso: la racha sigue intacta.':hoy.estado==='libre'?'Hoy no toca búnker.':'Mañana es otro día.'}</p>
    {hoy.total>0&&<span className="disc-progress" role="meter" aria-valuemin={0} aria-valuemax={hoy.total} aria-valuenow={hoy.hechas} aria-label="Tareas de hoy"><i style={{width:hoy.hechas/hoy.total*100+'%'}}/></span>}
   </div>
   <ul className="disc-tasks">{hoy.tareas.map(t=><li key={t.nombre} className={t.hecha?'done':''}>{t.hecha?<Check size={15}/>:<Circle size={15}/>}{t.nombre}</li>)}</ul>
   <blockquote className="disc-quote">“{data.frase.texto}”{data.frase.autor&&<cite>— {data.frase.autor}</cite>}</blockquote>
  </section>
  <div className="disc-stats">{stats.map(({Icon,value,label})=><article key={label}><Icon size={18}/><strong>{fmt(value)}</strong><span>{label}</span></article>)}</div>
  <Heatmap data={data} now={now}/>
  <BeforeAfter data={data} cloud={cloud}/>
  <Body data={data}/>
  <Training data={data}/>
 </div>;
}

/** Archivo: one line with today's bunker. */
export function BunkerTeaser({data,open}:{data:BunkerData|null;open:()=>void}){
 if(!data)return null;
 const h=data.hoy;
 return <button className={'disc-teaser state-'+h.estado} onClick={open}>
  <ShieldCheck size={22}/>
  <span><small>DISCIPLINA · HOY</small><b>{h.estado==='pendiente'?h.hechas+' de '+h.total+' tareas · búnker a las '+h.hora:stateLabel[h.estado]}</b><em>Racha de {data.racha} {data.racha===1?'día':'días'} · mejor {data.mejorRacha}</em></span>
  <ArrowUpRight size={16}/>
 </button>;
}
