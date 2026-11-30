'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {X,Pause,Play,Download,RotateCcw,Trophy,Sparkles} from 'lucide-react';
import type {RecapData} from './lib/recap';
import {formatDuration} from './lib/activity';
import {heroCandidates} from './lib/artwork';
import {tierNames} from './lib/badges';
import {useCountUp} from './home-showcase';
import {LevelRing} from './level-view';
import {confetti} from './lib/confetti';
import {sfx} from './lib/sound';
import Picture from './picture';
import {AchievementIcon} from './chronicle';
import {formatPercent} from './lib/chronicle';

const SLIDE_MS=6500;
const fmt=(n:number)=>Math.round(n).toLocaleString('es-ES');

function Big({value,unit}:{value:number;unit:string}){
 const shown=useCountUp(value,1600);
 return <strong className="recap-big" aria-label={fmt(value)+' '+unit}><span aria-hidden="true">{fmt(shown)}</span><small aria-hidden="true">{unit}</small></strong>;
}

/** Same-origin artwork only, so the card canvas can be exported. */
function loadArt(urls:string[]):Promise<HTMLImageElement|null>{
 return new Promise(resolve=>{
  const list=urls.filter(u=>u.startsWith('/'));
  const next=(i:number)=>{if(i>=list.length){resolve(null);return;}const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>next(i+1);img.src=list[i];};
  next(0);
 });
}

/** The shareable 1080×1350 card, drawn on a canvas with the page fonts. */
export async function drawRecapCard(d:RecapData,name='Jugador'){
 const c=document.createElement('canvas');c.width=1080;c.height=1350;const g=c.getContext('2d')!;
 try{await Promise.all(["800 96px 'Barlow Condensed'","600 22px 'IBM Plex Mono'","500 30px Barlow"].map(f=>document.fonts?.load(f)));}catch{/* fallback fonts */}
 g.fillStyle='#0c0c0f';g.fillRect(0,0,1080,1350);
 const top=d.top[0];
 const art=top?.appid?await loadArt(heroCandidates(top.cover,top.appid)):null;
 if(art){const s=Math.max(1080/art.width,460/art.height);g.globalAlpha=.85;g.drawImage(art,(1080-art.width*s)/2,(460-art.height*s)/2,art.width*s,art.height*s);g.globalAlpha=1;}
 const head=g.createLinearGradient(0,0,0,190);head.addColorStop(0,'rgba(12,12,15,.88)');head.addColorStop(1,'rgba(12,12,15,0)');g.fillStyle=head;g.fillRect(0,0,1080,190);
 const fade=g.createLinearGradient(0,120,0,520);fade.addColorStop(0,'rgba(12,12,15,0)');fade.addColorStop(1,'#0c0c0f');g.fillStyle=fade;g.fillRect(0,0,1080,520);
 g.fillStyle='rgba(255,48,74,.08)';g.beginPath();g.moveTo(640,1350);g.lineTo(1080,700);g.lineTo(1080,1350);g.fill();
 g.fillStyle='#ff304a';g.fillRect(0,0,1080,10);
 g.textBaseline='alphabetic';
 g.font="800 58px 'Barlow Condensed', Impact, sans-serif";g.fillStyle='#f0eeeb';g.fillText('NEXUS',64,104);g.fillStyle='#ff304a';g.fillText('-R',64+g.measureText('NEXUS').width,104);
 g.font="600 24px 'IBM Plex Mono', monospace";g.fillStyle='#f0eeeb';g.textAlign='right';g.fillText('RECAP '+d.year,1016,100);g.textAlign='left';
 g.font="600 22px 'IBM Plex Mono', monospace";g.fillStyle='#ff304a';g.fillText('TU CLASE NEXUS',64,560);
 g.font="800 92px 'Barlow Condensed', Impact, sans-serif";g.fillStyle='#f0eeeb';g.fillText(d.archetype.name.toUpperCase(),64,650,952);
 g.font="500 30px Barlow, Arial, sans-serif";g.fillStyle='#b9b4bd';g.fillText(d.archetype.line,64,700,952);
 const cells:[string,string][]=[[fmt(d.hours)+' h','HORAS DE JUEGO'],[fmt(d.games),'JUEGOS'],[fmt(d.perfect),'AL 100 %'],[fmt(d.episodes),'EPISODIOS'],[fmt(d.characters),'PERSONAJES'],['NV. '+d.level.level,d.level.rank.toUpperCase()]];
 cells.forEach(([value,label],i)=>{
  const x=64+(i%3)*330,y=820+Math.floor(i/3)*190;
  g.fillStyle='#29292f';g.fillRect(x,y-92,300,2);
  g.font="800 84px 'Barlow Condensed', Impact, sans-serif";g.fillStyle='#f0eeeb';g.fillText(value,x,y,300);
  g.font="600 20px 'IBM Plex Mono', monospace";g.fillStyle='#929198';g.fillText(label,x,y+40,300);
 });
 if(top){g.font="600 20px 'IBM Plex Mono', monospace";g.fillStyle='#ff304a';g.fillText('TU JUEGO MÁS JUGADO',64,1170);
  g.font="700 46px 'Barlow Condensed', Impact, sans-serif";g.fillStyle='#f0eeeb';g.fillText(top.title+' · '+formatDuration(top.hours),64,1224,952);}
 g.fillStyle='#29292f';g.fillRect(64,1262,952,2);
 g.font="600 20px 'IBM Plex Mono', monospace";g.fillStyle='#929198';g.fillText(('EL ARCHIVO DE '+name).toUpperCase().slice(0,34),64,1306);g.textAlign='right';g.fillText(d.badges.earned+' / '+d.badges.total+' INSIGNIAS',1016,1306);
 return c;
}

type Slide={id:string;node:React.ReactNode;art?:{cover:string;appid?:number}};

/** "NEXUS Recap": the archive told as full-screen stories, ending with a card to download. */
export default function Recap({data,close,name='Jugador'}:{data:RecapData;close:()=>void;name?:string}){
 const [index,setIndex]=useState(0),[paused,setPaused]=useState(false),[saving,setSaving]=useState(false);
 const closeButton=useRef<HTMLButtonElement>(null);
 const top=data.top[0];
 const slides:Slide[]=[
  {id:'intro',node:<><span className="recap-kicker">NEXUS RECAP · {data.year}</span><h2>{name}, esto es lo que has construido<span className="red">.</span></h2><p>Tu archivo entero en unas pocas pantallas. Toca a la derecha para avanzar.</p></>},
  {id:'hours',art:top,node:<><span className="recap-kicker">HORAS DE JUEGO</span><Big value={data.hours} unit="horas"/><p>Eso son {fmt(data.hours/24)} días enteros sin soltar el mando, repartidos en {fmt(data.played)} de tus {fmt(data.games)} juegos.</p>{data.hoursYear>0&&<p className="recap-note">+{formatDuration(data.hoursYear)} registradas este año en tu historial.</p>}</>},
  ...(data.top.length?[{id:'top',art:top,node:<><span className="recap-kicker">TU PODIO</span><h2>Los que más te han atrapado<span className="red">.</span></h2>
   <ol className="recap-podium">{data.top.map((g,i)=><li key={g.id}><span>{i+1}</span><div><b>{g.title}{g.perfect&&<Trophy size={14} aria-label="completado al 100 %"/>}</b><i style={{width:Math.max(4,g.hours/Math.max(1,data.top[0].hours)*100)+'%'}}/></div><small>{formatDuration(g.hours)}</small></li>)}</ol></>}]:[]),
  {id:'trophies',node:<><span className="recap-kicker">LOGROS</span><Big value={data.perfect} unit={data.perfect===1?'juego al 100 %':'juegos al 100 %'}/><p>{fmt(data.achievements)} logros desbloqueados en Steam.{data.achievementsYear>0?' '+fmt(data.achievementsYear)+' de ellos este año.':''}</p>{data.rare&&<div className="recap-rare"><AchievementIcon appid={data.rare.appid} icon={data.rare.icon} size={56}/><span><small>{data.rare.ofYear?'TU LOGRO MÁS RARO DE '+data.year:'TU LOGRO MÁS RARO'}</small><b>«{data.rare.name}»</b><em>{data.rare.game} · solo el {formatPercent(data.rare.percent)} de los jugadores</em></span></div>}</>},
  ...(data.series?[{id:'anime',node:<><span className="recap-kicker">ANIME</span><Big value={data.episodes} unit="episodios"/><p>Unas {fmt(data.animeHours)} h delante de la pantalla en {data.series===1?'1 serie':data.series+' series'}.</p>
   {data.favourite&&<div className="recap-fav">{data.favourite.poster&&<img src={data.favourite.poster} alt=""/>}<span><small>{data.favourite.rating>=0?'TU MEJOR NOTA':'LA QUE MÁS HAS VISTO'}</small><b>{data.favourite.title}</b>{data.favourite.rating>=0&&<em>{data.favourite.rating.toLocaleString('es-ES')} / 10</em>}</span></div>}</>}]:[]),
  ...(data.movies.seen?[{id:'movies',node:<><span className="recap-kicker">CINE</span><Big value={data.movies.seen} unit={data.movies.seen===1?'película':'películas'}/><p>{fmt(data.movies.hours)} h de cine{data.movies.viewings>data.movies.seen?' en '+fmt(data.movies.viewings)+' visionados':''}.{data.movies.year>0?' '+(data.movies.year===1?'1 de ellas':fmt(data.movies.year)+' de ellas')+' este año.':''}</p>
   {data.movies.best&&<div className="recap-fav">{data.movies.best.poster&&<img src={data.movies.best.poster} alt=""/>}<span><small>{data.movies.best.rating>0?'TU MEJOR NOTA':'LA QUE MÁS HAS VISTO'}</small><b>{data.movies.best.title}</b>{data.movies.best.rating>0&&<em>{data.movies.best.rating.toLocaleString('es-ES')} / 10{data.movies.best.times>1?' · vista '+data.movies.best.times+' veces':''}</em>}</span></div>}</>}]:[]),
  {id:'stories',node:<><span className="recap-kicker">HISTORIAS</span>{data.characters?<><Big value={data.characters} unit={data.characters===1?'personaje':'personajes'}/><p>{data.stories===1?'1 historia':data.stories+' historias'} y {data.forms===1?'1 transformación':data.forms+' transformaciones'}. Mundos que solo existen porque tú los escribiste.</p>{data.words>0&&<p className="recap-note">{fmt(data.words)} palabras en {data.chapters===1?'1 capítulo':fmt(data.chapters)+' capítulos'} de La Forja{data.wordsYear>0?', '+fmt(data.wordsYear)+' de ellas este año':''}.</p>}</>:<><h2>Tu primera historia te espera<span className="red">.</span></h2><p>Los personajes que crees aparecerán aquí el año que viene.</p></>}</>},
  {id:'class',node:<><span className="recap-kicker">TU CLASE NEXUS</span><h2 className="recap-class">{data.archetype.name}</h2><p>{data.archetype.line}</p></>},
  {id:'level',node:<><span className="recap-kicker">NIVEL NEXUS</span><div className="recap-level"><LevelRing level={data.level.level} progress={1} size={150}/><span><b>{data.level.rank}</b><small>{fmt(data.level.xp)} XP</small></span></div>
   <p>{data.badges.earned} de {data.badges.total} insignias desbloqueadas{data.badges.best?'. La mejor: '+data.badges.best.name+' '+tierNames[data.badges.best.tier]:''}.</p></>},
  {id:'card',node:<><span className="recap-kicker">TU TARJETA</span><div className="recap-card" aria-label="Resumen de tu tarjeta">
    <div className="recap-card-head"><b>NEXUS<span>-R</span></b><small>RECAP {data.year}</small></div>
    <strong>{data.archetype.name}</strong>
    <dl>{([['Horas',fmt(data.hours)],['Juegos',fmt(data.games)],['Al 100 %',fmt(data.perfect)],['Episodios',fmt(data.episodes)],['Personajes',fmt(data.characters)],['Nivel',String(data.level.level)]] as const).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   </div></>},
 ];
 const last=slides.length-1,slide=slides[Math.min(index,last)];
 const go=useCallback((step:number)=>setIndex(i=>Math.max(0,Math.min(last,i+step))),[last]);
 useEffect(()=>{const back=document.activeElement as HTMLElement|null;closeButton.current?.focus();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;back?.focus?.();};},[]);
 useEffect(()=>{if(index>0)sfx.whoosh();if(index===last){confetti({y:.35});sfx.land();}},[index,last]);
 useEffect(()=>{if(paused||index>=last)return;const t=window.setTimeout(()=>go(1),SLIDE_MS);return()=>clearTimeout(t);},[index,paused,last,go]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.stopPropagation();close();}
   else if(e.key==='ArrowRight'){e.preventDefault();go(1);}
   else if(e.key==='ArrowLeft'){e.preventDefault();go(-1);}
   else if(e.key===' '&&(e.target as HTMLElement).tagName!=='BUTTON'){e.preventDefault();setPaused(p=>!p);}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[close,go]);
 async function download(){
  setSaving(true);
  try{
   const canvas=await drawRecapCard(data,name);
   const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,'image/png'));
   if(blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='nexus-recap-'+data.year+'.png';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),4000);}
  }finally{setSaving(false);}
 }
 // Tap zones: left third goes back, the rest goes forward (buttons keep their own action).
 const tap=(e:React.MouseEvent<HTMLDivElement>)=>{if((e.target as HTMLElement).closest('button,a'))return;const r=e.currentTarget.getBoundingClientRect();go(e.clientX-r.left<r.width/3?-1:1);};
 return <div className="recap" role="dialog" aria-modal="true" aria-label={'NEXUS Recap '+data.year}>
  <div className="recap-bars" aria-hidden="true">{slides.map((s,i)=><span key={s.id}><i className={i<index?'full':i===index?(paused||i===last?'full still':'run'):''} style={i===index&&!paused&&i<last?{animationDuration:SLIDE_MS+'ms'}:undefined} key={i===index?index+':'+paused:'x'}/></span>)}</div>
  <div className="recap-top"><span className="mono">{index+1} / {slides.length}</span>
   <button aria-label={paused?'Reanudar':'Pausar'} onClick={()=>setPaused(p=>!p)}>{paused?<Play size={17}/>:<Pause size={17}/>}</button>
   <button ref={closeButton} aria-label="Cerrar el Recap" onClick={close}><X size={18}/></button></div>
  <div className={'recap-stage recap-'+slide.id} onClick={tap}>
   {slide.art?.appid&&<span className="recap-art" aria-hidden="true"><Picture src={slide.art.cover} title="" appid={slide.art.appid} variant="hero"/></span>}
   <div className="recap-content" key={slide.id} aria-live="polite">{slide.node}
    {slide.id==='card'&&<div className="recap-actions"><button className="primary" disabled={saving} onClick={()=>void download()}><Download size={17}/> {saving?'PREPARANDO…':'DESCARGAR TARJETA'}</button><button className="outline" onClick={()=>setIndex(0)}><RotateCcw size={15}/> VER OTRA VEZ</button></div>}
    {slide.id==='intro'&&<button className="outline recap-start" onClick={()=>go(1)}><Sparkles size={15}/> EMPEZAR</button>}
   </div>
  </div>
 </div>;
}
