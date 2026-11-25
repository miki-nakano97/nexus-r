'use client';
import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
// Served from public/ so the dev server does not inject its browser client into the worker.
// Keep it identical to node_modules/pdfjs-dist/build/pdf.worker.min.mjs (checked by tests/stories.mjs).
const workerUrl='/pdfjs/pdf.worker.min.mjs';
export default function Reader({url,title}:{url:string;title:string}){
 const [doc,setDoc]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[mode,setMode]=useState<'page'|'text'>('page'),[text,setText]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[font,setFont]=useState(20),[theme,setTheme]=useState('paper');
 const canvas=useRef<HTMLCanvasElement>(null),container=useRef<HTMLDivElement>(null),[width,setWidth]=useState(750);
 useEffect(()=>{const el=container.current;if(!el)return;const observer=new ResizeObserver(([e])=>setWidth(Math.max(200,e.contentRect.width-32)));observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{let active=true,task:ReturnType<typeof import('pdfjs-dist')['getDocument']>|undefined;setError('');setLoading(true);setDoc(null);setPage(1);
  void import('pdfjs-dist').then(pdf=>{if(!active)return;pdf.GlobalWorkerOptions.workerSrc=workerUrl;task=pdf.getDocument({url,stopAtErrors:true,standardFontDataUrl:'/pdfjs/standard_fonts/',cMapUrl:'/pdfjs/cmaps/',cMapPacked:true,wasmUrl:'/pdfjs/wasm/'});return task.promise;}).then(value=>{if(active&&value)setDoc(value);}).catch(e=>{if(active){setError(e?.name==='PasswordException'?'Este PDF está protegido con contraseña. Sube una copia sin protección o ábrelo en tu visor.':'No se ha podido leer el PDF. Puedes abrir el original o subir una copia válida.');setLoading(false);}});
  return()=>{active=false;void task?.destroy();};
 },[url]);
 useEffect(()=>{if(!doc)return;let active=true,render:RenderTask|undefined;setLoading(true);setError('');
  void doc.getPage(page).then(async p=>{
   if(!active)return;
   if(mode==='text'){const content=await p.getTextContent();if(active)setText(content.items.map(i=>'str' in i?i.str+(i.hasEOL?'\n':' '):'').join(''));}
   else{const el=canvas.current;if(!el)return;const base=p.getViewport({scale:1}),scale=Math.min(width/base.width,1.8),ratio=Math.min(window.devicePixelRatio||1,2),viewport=p.getViewport({scale:scale*ratio});el.width=viewport.width;el.height=viewport.height;el.style.width=viewport.width/ratio+'px';el.style.height=viewport.height/ratio+'px';render=p.render({canvas:el,viewport});await render.promise;}
  }).catch(e=>{if(active&&e?.name!=='RenderingCancelledException')setError('No se ha podido mostrar esta página. Prueba la vista original.');}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;render?.cancel();};
 },[doc,page,mode,width]);
 return <section className={'story-reader theme-'+theme} aria-label={'Lector de '+title}>
 <div className="story-reader-toolbar"><div><button aria-pressed={mode==='page'} onClick={()=>setMode('page')}>Página original</button><button aria-pressed={mode==='text'} onClick={()=>setMode('text')}>Texto de lectura</button></div><a href={url} target="_blank" rel="noreferrer">Abrir PDF ↗</a></div>
 {mode==='text'&&<div className="story-reader-options"><label>Tamaño<input aria-label="Tamaño del texto" type="range" min="16" max="30" value={font} onChange={e=>setFont(Number(e.target.value))}/></label><label>Fondo<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="paper">Papel</option><option value="night">Noche</option><option value="white">Blanco</option></select></label></div>}
 <div className="story-reader-body" ref={container} aria-busy={loading}>{loading&&<p role="status">Preparando página…</p>}{error&&<p role="alert">{error}</p>}{mode==='page'?<canvas ref={canvas} aria-label={'Página '+page+' de '+title}/>:<div className="story-reading-text" style={{fontSize:font}}>{text||(!loading?'Esta página no contiene texto extraíble. Usa Página original para leer imágenes o documentos escaneados.':'')}</div>}</div>
 {doc&&<nav className="story-pages" aria-label="Páginas del manuscrito"><button disabled={page<=1} onClick={()=>setPage(n=>n-1)}>← Anterior</button><label>Página <input aria-label="Ir a página" type="number" min="1" max={doc.numPages} value={page} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=doc.numPages)setPage(n);}}/> de {doc.numPages}</label><button disabled={page>=doc.numPages} onClick={()=>setPage(n=>n+1)}>Siguiente →</button></nav>}
 </section>;
}
