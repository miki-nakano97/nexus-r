'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {X,Plus,Minus,LocateFixed,List,MousePointerClick} from 'lucide-react';
import type {Entry} from './lib/model';
import type {Archive} from './anime/model';
import type {Target,World} from './lib/feed';
import {galaxy,galaxyWorlds,armAngle,dust,pickStar,project,screenRadius,zoomAt,worldColors,worldNames,type Camera,type Star} from './lib/universe';
import {sfx} from './lib/sound';

const unit={game:['juego','juegos'],anime:['serie','series'],story:['historia','historias'],movie:['película','películas']} as const;
const count=(w:World,n:number)=>n.toLocaleString('es-ES')+' '+unit[w][n===1?0:1];

function glow(color:string){
 const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d')!;
 const grad=g.createRadialGradient(32,32,0,32,32,32);grad.addColorStop(0,color);grad.addColorStop(.25,color+'88');grad.addColorStop(1,color+'00');
 g.fillStyle=grad;g.fillRect(0,0,64,64);return c;
}

/** "Tu universo": the whole archive as a rotating spiral galaxy. Drag, zoom, hover and click any star. */
export default function Universe({entries,anime,close,open}:{entries:Entry[];anime:Archive|null;close:()=>void;open:(t:Target)=>void}){
 const stars=useMemo(()=>galaxy(entries,anime),[entries,anime]);
 const worlds=useMemo(()=>galaxyWorlds(stars),[stars]);
 const specks=useMemo(()=>dust(),[]);
 const [hidden,setHidden]=useState<Record<World,boolean>>({game:false,anime:false,story:false,movie:false});
 const [tip,setTip]=useState<{star:Star;x:number;y:number}|null>(null);
 const [list,setList]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const cam=useRef<Camera>({w:0,h:0,x:0,y:0,scale:1,angle:0});
 const state=useRef({hidden,hover:null as string|null,dirty:true});
 state.current.hidden=hidden;state.current.dirty=true;
 const visible=stars.filter(s=>!hidden[s.world]);
 const totals=useMemo(()=>Object.fromEntries(worlds.map(w=>[w,stars.filter(s=>s.world===w).length])) as Record<World,number>,[stars,worlds]);

 const choose=(s:Star)=>{sfx.click();close();open(s.target);};
 const zoom=(factor:number)=>{const c=cam.current;Object.assign(c,zoomAt(c,factor,c.w/2,c.h/2));state.current.dirty=true;};
 const reset=()=>{Object.assign(cam.current,{x:0,y:0,scale:1});state.current.dirty=true;};

 useEffect(()=>{const back=document.activeElement as HTMLElement|null;closeButton.current?.focus();sfx.open();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;back?.focus?.();};},[]);

 // Drawing: one canvas, a sprite per world for the glow, redrawn every frame while it rotates.
 useEffect(()=>{
  const c=canvas.current;const ctx=c?.getContext('2d');if(!c||!ctx)return;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const sprites=Object.fromEntries(worlds.map(w=>[w,glow(worldColors[w])])) as Record<World,HTMLCanvasElement>;
  const ambient=getComputedStyle(document.documentElement).getPropertyValue('--ambient').trim()||'255, 48, 74';
  let dpr=1,frame=0,last=performance.now();
  const resize=()=>{dpr=Math.min(2,window.devicePixelRatio||1);cam.current.w=c.clientWidth;cam.current.h=c.clientHeight;c.width=Math.round(c.clientWidth*dpr);c.height=Math.round(c.clientHeight*dpr);state.current.dirty=true;};
  resize();const ro=new ResizeObserver(resize);ro.observe(c);
  const labelled=new Map<World,Set<string>>();
  for(const w of worlds)labelled.set(w,new Set(stars.filter(s=>s.world===w).sort((a,b)=>b.weight-a.weight).slice(0,w==='game'?4:3).map(s=>s.id)));
  const render=(t:number)=>{
   const k=cam.current,{w,h}=k;
   ctx.setTransform(dpr,0,0,dpr,0,0);
   ctx.fillStyle='#060609';ctx.fillRect(0,0,w,h);
   const core=project(k,0,0),size=Math.min(w,h)*0.46*k.scale;
   const g=ctx.createRadialGradient(core.x,core.y,0,core.x,core.y,size*0.7);
   g.addColorStop(0,'rgba('+ambient+',.32)');g.addColorStop(.35,'rgba('+ambient+',.08)');g.addColorStop(1,'rgba('+ambient+',0)');
   ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
   const slow={...k,angle:k.angle*0.6};
   ctx.fillStyle='#f0eeeb';
   for(const d of specks){const p=project(slow,d.x,d.y);if(p.x<-2||p.y<-2||p.x>w+2||p.y>h+2)continue;ctx.globalAlpha=d.alpha;ctx.fillRect(p.x,p.y,d.size,d.size);}
   ctx.globalAlpha=1;
   const hiddenNow=state.current.hidden,hover=state.current.hover;
   // Arm names at the outer end of each arm (direct labels: the legend is not the only key).
   ctx.font="600 11px 'IBM Plex Mono', monospace";ctx.textAlign='center';
   worlds.forEach((wd,arm)=>{if(hiddenNow[wd]||!totals[wd])return;const a=armAngle(arm,worlds.length)+3.4,p=project(k,Math.cos(a)*1.08,Math.sin(a)*1.08);ctx.fillStyle='#c9c6cc';ctx.fillText(worldNames[wd].toUpperCase(),Math.max(48,Math.min(w-48,p.x)),Math.max(150,Math.min(h-110,p.y)));});
   ctx.textAlign='left';
   const labels:{x:number;y:number;w:number;h:number}[]=[];
   for(const s of stars){
    if(hiddenNow[s.world])continue;
    const p=project(k,s.x,s.y);if(p.x<-30||p.y<-30||p.x>w+30||p.y>h+30)continue;
    const r=screenRadius(s,k.scale),tw=reduce?0.5:0.5+0.22*Math.sin(t*0.0018+s.twinkle);
    const gs=r*7;ctx.globalAlpha=0.55*tw+0.15;ctx.drawImage(sprites[s.world],p.x-gs/2,p.y-gs/2,gs,gs);
    ctx.globalAlpha=1;ctx.fillStyle=worldColors[s.world];ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff';ctx.globalAlpha=.85;ctx.beginPath();ctx.arc(p.x,p.y,Math.max(.6,r*.42),0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    if(s.perfect){ctx.strokeStyle='#e9b949';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(p.x,p.y,r+3,0,Math.PI*2);ctx.stroke();}
    if(hover===s.id){ctx.strokeStyle='#f0eeeb';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(p.x,p.y,r+6,0,Math.PI*2);ctx.stroke();}
    if(labelled.get(s.world)!.has(s.id)||(k.scale>2.4&&s.weight>0&&r>3)){
     const text=s.title.length>24?s.title.slice(0,23)+'…':s.title;ctx.font="500 12px Barlow, Arial, sans-serif";
     const lw=ctx.measureText(text).width,box={x:p.x+r+6,y:p.y-8,w:lw,h:16};
     if(!labels.some(b=>box.x<b.x+b.w+4&&box.x+box.w+4>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y)){labels.push(box);ctx.fillStyle='rgba(240,238,235,.86)';ctx.fillText(text,box.x,p.y+4);}
    }
   }
  };
  const loop=(t:number)=>{
   const dt=Math.min(64,t-last);last=t;
   if(!reduce&&!state.current.hover){cam.current.angle+=dt*0.00003;state.current.dirty=true;}
   if(!reduce)state.current.dirty=true;// twinkle
   if(state.current.dirty){state.current.dirty=false;render(t);}
   frame=requestAnimationFrame(loop);
  };
  frame=requestAnimationFrame(loop);
  return()=>{cancelAnimationFrame(frame);ro.disconnect();};
 },[stars,specks,totals,worlds]);

 // Pointer: drag to pan, wheel or pinch to zoom, hover for details, click to open.
 useEffect(()=>{
  const c=canvas.current;if(!c)return;
  const pointers=new Map<number,{x:number;y:number}>();let moved=0,pinch=0;
  const local=(e:PointerEvent|WheelEvent)=>{const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
  const hoverAt=(x:number,y:number)=>{
   const s=pickStar(cam.current,stars.filter(v=>!state.current.hidden[v.world]),x,y);
   state.current.hover=s?.id||null;state.current.dirty=true;c.style.cursor=s?'pointer':pointers.size?'grabbing':'grab';
   setTip(s?{star:s,x,y}:null);
  };
  const down=(e:PointerEvent)=>{c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,local(e));moved=0;if(pointers.size===2){const [a,b]=[...pointers.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y);}};
  const move=(e:PointerEvent)=>{
   const p=local(e),prev=pointers.get(e.pointerId);
   if(!prev){hoverAt(p.x,p.y);return;}
   if(pointers.size===2){pointers.set(e.pointerId,p);const [a,b]=[...pointers.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch){Object.assign(cam.current,zoomAt(cam.current,d/pinch,(a.x+b.x)/2,(a.y+b.y)/2));}pinch=d;moved+=10;state.current.dirty=true;return;}
   const dx=p.x-prev.x,dy=p.y-prev.y;moved+=Math.abs(dx)+Math.abs(dy);pointers.set(e.pointerId,p);
   if(moved>4){cam.current.x+=dx;cam.current.y+=dy;state.current.dirty=true;setTip(null);c.style.cursor='grabbing';}
  };
  const up=(e:PointerEvent)=>{
   const p=local(e);const wasTap=moved<=4&&pointers.size===1;pointers.delete(e.pointerId);if(pointers.size<2)pinch=0;
   if(wasTap){const s=pickStar(cam.current,stars.filter(v=>!state.current.hidden[v.world]),p.x,p.y);if(s){choose(s);return;}}
   hoverAt(p.x,p.y);
  };
  const leave=()=>{if(pointers.size)return;state.current.hover=null;state.current.dirty=true;setTip(null);};
  const wheel=(e:WheelEvent)=>{e.preventDefault();const p=local(e);Object.assign(cam.current,zoomAt(cam.current,Math.exp(-e.deltaY*0.0015),p.x,p.y));state.current.dirty=true;setTip(null);};
  c.addEventListener('pointerdown',down);c.addEventListener('pointermove',move);c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up);c.addEventListener('pointerleave',leave);c.addEventListener('wheel',wheel,{passive:false});
  return()=>{c.removeEventListener('pointerdown',down);c.removeEventListener('pointermove',move);c.removeEventListener('pointerup',up);c.removeEventListener('pointercancel',up);c.removeEventListener('pointerleave',leave);c.removeEventListener('wheel',wheel);};
 },[stars]);// eslint-disable-line react-hooks/exhaustive-deps

 // Keyboard, in capture so the page shortcuts wait: Esc, + / −, arrows, 0 and L.
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   const typing=(e.target as HTMLElement|null)?.matches?.('input,textarea,select');if(typing)return;
   const k=cam.current;
   if(e.key==='Escape'){e.stopPropagation();close();}
   else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.35);}
   else if(e.key==='-'||e.key==='_'){e.preventDefault();zoom(1/1.35);}
   else if(e.key==='0'){e.preventDefault();reset();}
   else if(e.key==='l'||e.key==='L'){e.preventDefault();setList(v=>!v);}
   else if(e.key.startsWith('Arrow')&&(e.target as HTMLElement|null)?.tagName!=='BUTTON'){e.preventDefault();const s=60;if(e.key==='ArrowLeft')k.x+=s;if(e.key==='ArrowRight')k.x-=s;if(e.key==='ArrowUp')k.y+=s;if(e.key==='ArrowDown')k.y-=s;state.current.dirty=true;}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[close]);// eslint-disable-line react-hooks/exhaustive-deps

 const summary=worlds.filter(w=>totals[w]).map(w=>count(w,totals[w])).join(', ');
 return <div className="universe" role="dialog" aria-modal="true" aria-labelledby="universe-title">
  <canvas ref={canvas} className="universe-canvas" role="img" aria-label={'Mapa galáctico de tu archivo: '+summary+'. Los más jugados y vistos están cerca del núcleo. Pulsa L para recorrerlo como lista.'}/>
  <header className="universe-head">
   <div><span className="eyebrow"><span/> MAPA GALÁCTICO</span><h2 id="universe-title">Tu universo<span className="red">.</span></h2><p>{visible.length.toLocaleString('es-ES')} estrellas. Cuanto más cerca del núcleo, más horas y episodios.</p></div>
   <button ref={closeButton} className="universe-close" aria-label="Salir del universo" onClick={close}><X size={20}/></button>
  </header>
  <div className="universe-legend" role="group" aria-label="Mundos visibles">
   {worlds.filter(w=>totals[w]).map(w=><button key={w} aria-pressed={!hidden[w]} onClick={()=>setHidden(h=>({...h,[w]:!h[w]}))}><i style={{background:worldColors[w]}}/>{worldNames[w]}<small>{totals[w].toLocaleString('es-ES')}</small></button>)}
   {stars.some(s=>s.perfect)&&<span className="universe-key"><i/> Completado</span>}
  </div>
  {tip&&<div className="universe-tip" style={{left:Math.min(tip.x+16,(cam.current.w||800)-250),top:Math.max(8,tip.y-14)}} aria-hidden="true">
   <small><i style={{background:worldColors[tip.star.world]}}/>{worldNames[tip.star.world]}{tip.star.perfect?' · completado':''}</small>
   <b>{tip.star.title}</b><span>{tip.star.detail}</span><em><MousePointerClick size={12}/> Clic para abrir</em>
  </div>}
  <div className="universe-controls">
   <button aria-label="Acercar" onClick={()=>zoom(1.35)}><Plus size={18}/></button>
   <button aria-label="Alejar" onClick={()=>zoom(1/1.35)}><Minus size={18}/></button>
   <button aria-label="Volver al centro" onClick={reset}><LocateFixed size={17}/></button>
   <button aria-pressed={list} aria-label="Ver como lista" onClick={()=>setList(v=>!v)}><List size={18}/></button>
  </div>
  <p className="universe-hint" aria-hidden="true">Arrastra para moverte · rueda o pellizca para acercar · clic en una estrella para abrirla</p>
  {list&&<section className="universe-list" aria-label="Las estrellas más brillantes">
   {worlds.filter(w=>totals[w]&&!hidden[w]).map(w=><div key={w}><h3><i style={{background:worldColors[w]}}/>{worldNames[w]}<small>{count(w,totals[w])}</small></h3>
    <ol>{stars.filter(s=>s.world===w).sort((a,b)=>b.weight-a.weight||a.title.localeCompare(b.title,'es')).slice(0,12).map(s=><li key={s.id}><button onClick={()=>choose(s)}><b>{s.title}</b><span>{s.detail}</span></button></li>)}</ol></div>)}
   {!worlds.some(w=>totals[w]&&!hidden[w])&&<p>Activa algún mundo en la leyenda.</p>}
  </section>}
 </div>;
}
