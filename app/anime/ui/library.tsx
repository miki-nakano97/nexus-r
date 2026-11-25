'use client';
import {useState} from 'react';
import {Plus,Search} from 'lucide-react';
import {states,groups,groupSummary,seriesSummary,title,type Archive,type Media,type LibraryItem} from '../model';
import {PosterCard,Empty,Head} from './common';
import GroupEditor from './group-editor';

import type {CompletionInput} from '../completion';
export default function Library({archive,open,save,explore,groupSeasons,complete,busy=false}:{archive:Archive;open:(m:Media)=>void;save:(x:LibraryItem)=>Promise<void>;explore:()=>void;groupSeasons:(name:string,items:LibraryItem[])=>Promise<void>;complete:(items:CompletionInput)=>Promise<void>;busy?:boolean}){
 const [quickError,setQuickError]=useState(''),[quickBusy,setQuickBusy]=useState(false);
 const watching=groups(archive.library).map(g=>[...g].sort((a,b)=>a.personal.seasonOrder-b.personal.seasonOrder).find(x=>['Viendo','Reviendo'].includes(x.personal.status)&&(x.media.episodes===null||x.personal.watched<x.media.episodes))).filter((x):x is LibraryItem=>!!x).slice(0,6);
 const [grouping,setGrouping]=useState(false);
 const [query,setQuery]=useState(''),[status,setStatus]=useState('Todos'),[sort,setSort]=useState<string>(archive.prefs.librarySort),[view,setView]=useState(archive.prefs.view),[group,setGroup]=useState(archive.prefs.groupSeasons),[page,setPage]=useState(1);
 const records=(group?groups(archive.library):archive.library.map(x=>[x])).map(items=>({items,summary:seriesSummary(items,archive.series)}));
 const visible=records.filter(({items,summary})=>(status==='Todos'||summary.personal.status===status)&&items.some(x=>[x.media.title,x.media.original,x.media.english,x.personal.group,...x.personal.tags].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase()))).sort((a,b)=>sort==='title'?title(a.summary.media,archive.prefs.language).localeCompare(title(b.summary.media,archive.prefs.language),'es'):sort==='rating'?(b.summary.personal.rating??-1)-(a.summary.personal.rating??-1):b.items.reduce((d,x)=>x.added>d?x.added:d,'').localeCompare(a.items.reduce((d,x)=>x.added>d?x.added:d,'')));
 const grouped=visible.map(x=>x.items),pages=Math.max(1,Math.ceil(grouped.length/24)),current=Math.min(page,pages);
 return <><Head eyebrow="02 / TU ARCHIVO" title="Mi biblioteca" ><button className="a-button" onClick={explore}><Plus size={16}/> Añadir anime</button></Head>
 {watching.length>0&&<section className="a-continue"><h2>Continuar viendo</h2>{quickError&&<p role="alert" className="a-error">{quickError}</p>}<div>{watching.map(x=><article key={x.media.id}><button onClick={()=>open(x.media)}><b>{archive.series?.find(s=>s.id===x.personal.seriesId)?.title||x.media.title}</b><small>{x.media.title} · {x.personal.watched}/{x.media.episodes??'?'} ep.</small></button><button className="a-button secondary" disabled={busy||quickBusy} onClick={async()=>{setQuickBusy(true);setQuickError('');try{await save({...x,personal:{...x.personal,watched:x.personal.watched+1,status:x.media.episodes===x.personal.watched+1?'Completado':x.personal.status}});}catch(e){setQuickError((e as Error).message);}finally{setQuickBusy(false);}}}>+1 episodio</button></article>)}</div></section>}
 <div className="a-toolbar"><label className="a-search"><Search size={17}/><span className="sr-only">Buscar en biblioteca</span><input placeholder="Buscar en mi biblioteca…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><label><span className="sr-only">Estado</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}>{['Todos',...states].map(s=><option key={s}>{s}</option>)}</select></label></div>
 <div className="a-library-meta"><span>{grouped.length} {group?'animes':'temporadas'}</span><details className="a-organize"><summary>Organizar biblioteca</summary><div><label>Orden<select value={sort} onChange={e=>setSort(e.target.value)}><option value="added">Últimos añadidos</option><option value="title">Alfabético</option><option value="rating">Mi puntuación</option></select></label><label>Vista<select value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="grid">Tarjetas</option><option value="list">Lista</option></select></label><label className="a-check"><input type="checkbox" checked={group} onChange={e=>setGroup(e.target.checked)}/> Mostrar temporadas agrupadas</label><button className="a-button secondary" onClick={()=>setGrouping(!grouping)}>{grouping?'Cerrar agrupación':'Agrupar temporadas'}</button></div></details></div>
 {grouping&&<GroupEditor items={archive.library} save={groupSeasons} close={()=>{setGrouping(false);setGroup(true);}}/>}
 {!grouped.length?<Empty title={archive.library.length?'Sin coincidencias':'Tu historia empieza con un anime'}>{archive.library.length?'Cambia el estado o la búsqueda.':'Explora el catálogo y añade tus primeras series.'}</Empty>:
 <div className={'a-grid a-poster-grid '+(view==='list'?'a-poster-list':'')}>{grouped.slice((current-1)*24,current*24).map(g=>{const summary=seriesSummary(g,archive.series);return <PosterCard key={summary.media.id} media={summary.media} item={summary} prefs={archive.prefs} seasons={g.length} composition={g.length>1?([['season','temporadas'],['movie','películas'],['special','especiales']].map(([k,label])=>{const n=g.filter(x=>x.personal.seasonKind===k).length;return n?n+' '+label:'';}).filter(Boolean).join(' · ')):undefined} onOpen={()=>open(g.find(x=>x.media.id===summary.media.id)!.media)}/>;})}</div>}
 {pages>1&&<div className="a-pagination"><button disabled={current===1} onClick={()=>setPage(current-1)}>← Anterior</button><span>{current} / {pages}</span><button disabled={current===pages} onClick={()=>setPage(current+1)}>Siguiente →</button></div>}</>;
}




