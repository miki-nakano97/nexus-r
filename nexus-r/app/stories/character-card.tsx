'use client';
import {useEffect,useRef,useState} from 'react';
import {Download,X} from 'lucide-react';
import type {Entry} from '../lib/model';
import {fileName} from '../lib/writing';
import {relationsOf,relationStyle} from '../lib/forge';
import {sectionOf} from '../lib/album';

type Character=Entry['characters'][number];
export const CARD_W=1080,CARD_H=1512;

/** Only same-origin images can be drawn and still exported (anything else would taint the canvas). */
export function exportable(src:string,origin=typeof location==='undefined'?'':location.origin){
 if(!src)return false;
 if(src.startsWith('/api/files?'))return true;
 try{return new URL(src).origin===origin;}catch{return false;}
}
function loadImage(src:string){return new Promise<HTMLImageElement|null>(resolve=>{const img=new Image();const t=setTimeout(()=>resolve(null),5000);img.onload=()=>{clearTimeout(t);resolve(img.naturalWidth?img:null);};img.onerror=()=>{clearTimeout(t);resolve(null);};img.src=src;});}
function wrapText(ctx:CanvasRenderingContext2D,text:string,width:number,maxLines:number){
 const words=text.replace(/\s+/g,' ').trim().split(' ');const lines:string[]=[];let line='';
 for(const w of words){const next=line?line+' '+w:w;if(ctx.measureText(next).width>width&&line){lines.push(line);line=w;if(lines.length===maxLines)break;}else line=next;}
 if(lines.length<maxLines&&line)lines.push(line);
 if(lines.length===maxLines&&words.join(' ').length>lines.join(' ').length)lines[maxLines-1]=lines[maxLines-1].replace(/\s*\S*$/,'')+'…';
 return lines;
}

/** A trading card for one character, drawn on a canvas so it can be saved as a PNG. */
export async function drawCard(character:Character,story:Entry){
 const canvas=document.createElement('canvas');canvas.width=CARD_W;canvas.height=CARD_H;
 const ctx=canvas.getContext('2d')!;
 try{await Promise.all([document.fonts.load('800 90px "Barlow Condensed"'),document.fonts.load('500 30px Barlow'),document.fonts.load('500 24px "IBM Plex Mono"')]);}catch{/* system fonts are fine */}
 const section=sectionOf(character),villain=character.role==='antagonist'||character.role==='demon',accent=section.accent;
 const bg=ctx.createLinearGradient(0,0,CARD_W,CARD_H);bg.addColorStop(0,villain?'#24080f':'#1d1408');bg.addColorStop(.55,'#100c12');bg.addColorStop(1,'#0b0a0e');
 ctx.fillStyle=bg;ctx.fillRect(0,0,CARD_W,CARD_H);
 // Frame
 ctx.strokeStyle=accent;ctx.lineWidth=10;ctx.strokeRect(34,34,CARD_W-68,CARD_H-68);
 ctx.strokeStyle=accent+'55';ctx.lineWidth=2;ctx.strokeRect(58,58,CARD_W-116,CARD_H-116);
 // Header
 ctx.fillStyle=accent;ctx.font='500 26px "IBM Plex Mono", monospace';ctx.textBaseline='alphabetic';
 ctx.fillText(section.one.toUpperCase().slice(0,26)+' · '+story.title.toUpperCase().slice(0,Math.max(12,52-section.one.length)),90,124);
 ctx.fillStyle='#f7f1f4';ctx.font='800 96px "Barlow Condensed", Arial Narrow, sans-serif';
 const name=character.name.trim()||'Sin nombre';let size=96;while(ctx.measureText(name.toUpperCase()).width>CARD_W-180&&size>48){size-=4;ctx.font='800 '+size+'px "Barlow Condensed", Arial Narrow, sans-serif';}
 ctx.fillText(name.toUpperCase(),90,222);
 // Art window
 const ax=90,ay=262,aw=CARD_W-180,ah=640;
 ctx.save();ctx.beginPath();ctx.rect(ax,ay,aw,ah);ctx.clip();
 const glow=ctx.createRadialGradient(ax+aw/2,ay+ah*.45,40,ax+aw/2,ay+ah/2,aw*.7);glow.addColorStop(0,accent+'66');glow.addColorStop(1,'#0b0a0e');ctx.fillStyle=glow;ctx.fillRect(ax,ay,aw,ah);
 const img=exportable(character.image)?await loadImage(character.image):null;
 if(img){const s=Math.max(aw/img.naturalWidth,ah/img.naturalHeight),w=img.naturalWidth*s,h=img.naturalHeight*s;ctx.drawImage(img,ax+(aw-w)/2,ay+(ah-h)/2,w,h);}
 else{ctx.fillStyle=accent;ctx.globalAlpha=.85;ctx.font='800 360px "Barlow Condensed", sans-serif';ctx.textAlign='center';ctx.fillText(name.slice(0,1).toUpperCase(),ax+aw/2,ay+ah/2+130);ctx.textAlign='left';ctx.globalAlpha=1;}
 const shade=ctx.createLinearGradient(0,ay+ah*.6,0,ay+ah);shade.addColorStop(0,'#0b0a0e00');shade.addColorStop(1,'#0b0a0ecc');ctx.fillStyle=shade;ctx.fillRect(ax,ay,aw,ah);
 ctx.restore();ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.strokeRect(ax,ay,aw,ah);
 // Description
 ctx.fillStyle='#d8d0da';ctx.font='500 31px Barlow, Arial, sans-serif';
 const lines=wrapText(ctx,character.description||'Una ficha por escribir.',CARD_W-180,5);
 lines.forEach((l,i)=>ctx.fillText(l,90,962+i*44));
 // Forms and ties
 let y=962+lines.length*44+40;
 const forms=character.transformations||[];
 ctx.fillStyle=accent;ctx.font='500 24px "IBM Plex Mono", monospace';ctx.fillText(forms.length?'FORMAS · '+forms.length:'FORMA BASE',90,y);y+=46;
 ctx.font='700 34px "Barlow Condensed", sans-serif';let x=90;
 for(const f of (forms.length?forms.map(f=>f.name):['Forma base']).slice(0,6)){const w=ctx.measureText(f).width+36;if(x+w>CARD_W-90){x=90;y+=58;if(y>CARD_H-170)break;}ctx.strokeStyle=accent+'aa';ctx.lineWidth=2;ctx.strokeRect(x,y-36,w,48);ctx.fillStyle='#f7f1f4';ctx.fillText(f,x+18,y);x+=w+14;}
 const ties=character.id?relationsOf(character.id,story.characters,story.relations||[]).slice(0,3):[];
 if(ties.length&&y<CARD_H-200){y+=74;ctx.font='500 26px Barlow, sans-serif';for(const t of ties){ctx.fillStyle=relationStyle[t.kind].color;ctx.fillRect(90,y-18,16,16);ctx.fillStyle='#cfc6d1';ctx.fillText(relationStyle[t.kind].label+' de '+t.name,118,y);y+=40;}}
 // Footer
 ctx.fillStyle='#8f8696';ctx.font='500 22px "IBM Plex Mono", monospace';ctx.fillText('NEXUS-R · LA FORJA',90,CARD_H-86);
 ctx.textAlign='right';ctx.fillStyle=accent;ctx.fillText(villain?'✦ '+section.one.toUpperCase():'✦ '+(forms.length?forms.length+(forms.length===1?' FORMA':' FORMAS'):'ORIGINAL'),CARD_W-90,CARD_H-86);ctx.textAlign='left';
 return {canvas,usedImage:!!img};
}

/** Preview and download of the card. The preview is the PNG itself, so what you see is what you save. */
export default function CharacterCard({character,story,close}:{character:Character;story:Entry;close:()=>void}){
 const [url,setUrl]=useState(''),[note,setNote]=useState(''),[tilt,setTilt]=useState({x:0,y:0});
 const box=useRef<HTMLDivElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{let live=true,made='';void drawCard(character,story).then(({canvas,usedImage})=>{canvas.toBlob(b=>{if(!live||!b)return;made=URL.createObjectURL(b);setUrl(made);},'image/png');if(!usedImage&&character.image)setNote('La imagen es un enlace externo: para incluirla en la carta, súbela a NEXUS-R desde Editar historia.');});return()=>{live=false;if(made)URL.revokeObjectURL(made);};},[character,story]);
 useEffect(()=>{const back=document.activeElement as HTMLElement|null;closeButton.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close();}};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);back?.focus?.();};},[close]);
 const reduce=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 return <div className="forge-card-overlay" onClick={e=>{if(e.target===e.currentTarget)close();}}>
  <section className="forge-card-modal" role="dialog" aria-modal="true" aria-label={'Carta de '+character.name}>
   <button ref={closeButton} className="forge-card-close" aria-label="Cerrar carta" onClick={close}><X size={18}/></button>
   <div ref={box} className="forge-card-stage" onPointerMove={e=>{if(reduce||e.pointerType!=='mouse')return;const r=box.current!.getBoundingClientRect();setTilt({x:((e.clientY-r.top)/r.height-.5)*-10,y:((e.clientX-r.left)/r.width-.5)*12});}} onPointerLeave={()=>setTilt({x:0,y:0})}>
    {url?<img className="forge-card-img" src={url} alt={'Carta de personaje de '+character.name} style={{transform:'rotateX('+tilt.x+'deg) rotateY('+tilt.y+'deg)'}}/>:<p className="forge-note" role="status">Forjando la carta…</p>}
   </div>
   <div className="forge-card-actions">
    {note&&<p className="forge-note">{note}</p>}
    <a className={'story-primary forge-card-download'+(url?'':' disabled')} href={url||undefined} download={fileName(story.title)+'-'+fileName(character.name)+'.png'} aria-disabled={!url}><Download size={17}/> Descargar carta (PNG)</a>
   </div>
  </section>
 </div>;
}
