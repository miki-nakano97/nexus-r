'use client';
import {Gamepad2,Flame,BookOpen,ArrowUpRight,Clapperboard} from 'lucide-react';
import type {FeedItem,Target} from './lib/feed';
import {relativeDay} from './lib/activity';

const icons={game:Gamepad2,anime:Flame,story:BookOpen,movie:Clapperboard};
const worldName={game:'Gaming',anime:'Anime',story:'Historias',movie:'Películas'};

export default function ArchiveFeed({items,loading,open}:{items:FeedItem[];loading:boolean;open:(t:Target)=>void}){
 return <section className="archive-feed" aria-labelledby="feed-title">
  <div className="section-heading"><h2 id="feed-title">Actividad reciente<span className="red">.</span></h2><span className="mono">GAMING · ANIME · HISTORIAS</span></div>
  {loading?<p className="gaming-note">Reuniendo tu actividad…</p>:!items.length?<div className="activity-empty"><strong>Todavía no hay movimientos registrados.</strong><p>Aquí aparecerán juntas tus partidas, los episodios que veas y las historias que edites.</p></div>:
  <ol className="feed-list">{items.map(item=>{const Icon=icons[item.world];return <li key={item.key} className={'feed-'+item.world}>
   <span className="feed-icon" aria-hidden="true"><Icon size={16}/></span>
   <div><span className="feed-world">{worldName[item.world]} · {relativeDay(item.at)}</span>{item.target?<button onClick={()=>open(item.target!)}>{item.title} <ArrowUpRight size={13}/></button>:<b>{item.title}</b>}<small>{item.detail}</small></div>
  </li>;})}</ol>}
 </section>;
}
