'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {BookOpen,CalendarDays,ChartNoAxesCombined,Compass,Heart,Home,Layers,Settings2,Trophy,UserRound} from 'lucide-react';
import {emptyArchive,mediaSchema,personalSchema,type Archive,type Media,type LibraryItem,type Shelf,type Character} from '../model';
import type {CompletionInput} from '../completion';
import {request,write} from '../client';
import Dashboard from './dashboard';
import Explore from './explore';
import Library from './library';
import Details from './details';
import Shelves from './shelves';
import {Statistics,Calendar} from './insights';
import {Characters,Profile,Settings} from './personal';
import {Skeleton} from './common';
import {WorldSidebar} from '../../world-nav';
const nav=[['home','Inicio',Home],['library','Mi biblioteca',BookOpen],['explore','Explorar anime',Compass],['rankings','Mis rankings',Trophy],['characters','Personajes',Heart],['collections','Colecciones',Layers],['stats','Estadísticas',ChartNoAxesCombined],['calendar','Calendario',CalendarDays],['profile','Mi perfil',UserRound],['settings','Configuración',Settings2]] as const;
export default function AnimeApp(){
 const [archive,setArchive]=useState<Archive>(emptyArchive),[view,setView]=useState('library'),[detail,setDetail]=useState<Media|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const moreNav=useRef<HTMLDetailsElement>(null),dirty=useRef(false),lock=useRef(false),main=useRef<HTMLElement>(null),loaded=useRef(false);
 const reload=useCallback(async()=>{const r=await request<Archive>('/api/anime/library');setArchive(r);return r;},[]);
 useEffect(()=>{let active=true;reload().catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[reload]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t);},[notice]);
 useEffect(()=>{
  if(loading)return;
  async function restore(){
   const p=new URLSearchParams(location.search),v=p.get('view')||'library';setView(nav.some(x=>x[0]===v)?v:'library');setDetail(null);
   const id=p.get('anime');if(!id)return;
   const local=archive.library.find(x=>x.media.id===id);if(local){setDetail(local.media);return;}
   if(/^kitsu-\d+$/.test(id))try{const r=await request<{media:Media}>('/api/anime/catalog?id='+id.slice(6));setDetail(r.media);}catch(e){setError((e as Error).message);}
  }
  if(!loaded.current){loaded.current=true;void restore();}const pop=()=>void restore();window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);
 },[loading,archive.library]);
 function navigate(v:string){if(dirty.current&&!confirm('¿Descartar los cambios sin guardar de esta ficha?'))return;dirty.current=false;if(moreNav.current)moreNav.current.open=false;setView(v);setDetail(null);setError('');history.pushState({},'',`/anime?view=${v}`);window.scrollTo({top:0});main.current?.focus();}
 function open(m:Media){if(dirty.current&&!confirm('¿Descartar los cambios sin guardar de esta ficha?'))return;dirty.current=false;setDetail(m);setError('');history.pushState({},'',`/anime?view=${view}&anime=${m.id}`);window.scrollTo({top:0});}
 async function mutation(action:unknown,message:string){
  if(lock.current)throw new Error('Espera a que termine el guardado actual.');lock.current=true;setBusy(true);
  try{await write(action);await reload();setNotice(message);}finally{lock.current=false;setBusy(false);}
 }
 async function save(x:LibraryItem){await mutation({action:'save',item:x},'Seguimiento guardado.');dirty.current=false;}
 async function add(m:Media){try{await save({media:m,personal:personalSchema.parse({}),revision:0,added:'',updated:''});open(m);}catch(e){setError((e as Error).message);}}
 const complete=async(items:CompletionInput)=>{await mutation({action:'complete',items},'Episodios completados y guardados.');dirty.current=false;};
 const remove=async(x:LibraryItem)=>mutation({action:'delete',kind:'library',id:x.media.id,revision:x.revision},'Anime eliminado.');
 const saveShelf=async(s:Shelf)=>mutation({action:'shelf',value:s},'Cambios guardados.');
 const removeShelf=async(s:Shelf)=>mutation({action:'delete',kind:'shelf',id:s.id},'Colección o ranking eliminado.');
 const saveCharacter=async(c:Character)=>mutation({action:'character',value:c},'Personaje guardado.');
 const p=archive.prefs;
 return <>
 <WorldSidebar current="anime" reset={()=>{if(!busy)navigate('library');}} canLeave={()=>!busy&&(!dirty.current||confirm('¿Descartar los cambios sin guardar de esta ficha?'))}/>
 <div className={`workspace anime-app anime-simple ${p.theme==='light'?'a-light':''} a-accent-${p.accent} ${!p.motion?'a-no-motion':''} a-density-${p.density}`}>
 <a href="#anime-content" className="a-skip">Saltar al contenido</a>
 <header className="a-simple-header"><strong className="a-simple-brand">Anime<span>.</span></strong><nav aria-label="Navegación de anime">{nav.filter(([id])=>['library','explore','collections'].includes(id)).map(([id,label,Icon])=><button key={id} aria-current={view===id?'page':undefined} className={view===id?'active':''} onClick={()=>navigate(id)}><Icon size={16}/>{id==='explore'?'Buscar anime':label}</button>)}<details ref={moreNav} className="a-more-nav"><summary>Más</summary><div>{nav.filter(([id])=>!['library','explore','collections'].includes(id)).map(([id,label,Icon])=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={16}/>{label}</button>)}</div></details></nav><span className="a-save-state" role="status">{busy?'Guardando…':''}</span></header>
 <div className="a-main-wrap">
 <main id="anime-content" ref={main} tabIndex={-1} className="a-main" onChangeCapture={e=>{if(detail&&(e.target as HTMLElement).closest("form.a-personal"))dirty.current=true;}}>{error&&<div className="a-error" role="alert">{error}<button onClick={()=>{setError('');setLoading(true);void reload().catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Recargar datos</button></div>}
 {loading?<Skeleton/>:detail?<Details saveSeries={s=>mutation({action:'series',value:s},'Ficha principal guardada.')} addSeason={(parent,m)=>mutation({action:'add-season',parent:parent.media.id,revision:parent.revision,media:m},'Temporada añadida a la ficha.')} onDirtyChange={value=>{dirty.current=value;}} complete={complete} busy={busy} key={detail.id} media={detail} archive={archive} save={save} remove={remove} open={open} back={()=>navigate(view)} favoriteCharacter={c=>void saveCharacter(c).catch(e=>setError(e.message))}/>:
 view==='home'?<Dashboard archive={archive} open={open} navigate={navigate}/>:
 view==='explore'?<Explore archive={archive} open={open} add={m=>void add(m)}/>:
 view==='library'?<><Library complete={complete} busy={busy} groupSeasons={(name,items)=>mutation({action:'group',name,items:items.map(x=>({id:x.media.id,revision:x.revision}))},'Temporadas agrupadas.')} archive={archive} open={open} save={save} explore={()=>navigate('explore')}/><details className="a-panel"><summary>Crear una ficha manual</summary><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),m=mediaSchema.parse({id:'local-'+crypto.randomUUID(),title:f.get('title'),episodes:f.get('episodes')?Number(f.get('episodes')):null});open(m);}}><div className="a-form-row"><label>Título<input required name="title" maxLength={300}/></label><label>Episodios (si los conoces)<input name="episodes" type="number" min="0" max="100000"/></label></div><button className="a-button" type="submit">Preparar ficha</button></form></details></>:
 view==='rankings'||view==='collections'?<Shelves key={view} kind={view==='rankings'?'ranking':'collection'} archive={archive} save={saveShelf} remove={removeShelf}/>:
 view==='characters'?<Characters archive={archive} save={saveCharacter} remove={c=>mutation({action:'delete',kind:'character',id:c.id},'Personaje eliminado.')}/>:
 view==='stats'?<Statistics archive={archive}/>:
 view==='calendar'?<Calendar archive={archive} open={open}/>:
 view==='profile'?<Profile archive={archive}/>:
 <Settings restore={value=>mutation({action:'restore',value},'Copia completa restaurada.')} archive={archive} save={p=>mutation({action:'prefs',value:p},'Preferencias guardadas.')} importItems={items=>mutation({action:'import',items},'Biblioteca importada.')}/>}
 <footer className="a-footer"><span>NEXUS-R <b> / </b> TU UNIVERSO DEL ANIME</span><a href="https://kitsu.app" target="_blank" rel="noreferrer">Catálogo e imágenes: Kitsu ↗</a></footer></main></div>
 {notice&&<div className="a-toast" role="status">{notice}</div>}
 </div></>;
}








