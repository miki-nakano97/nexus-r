import {achievementProgress,pulse} from './spotlight';
import {playtimeSummary,formatDuration,localDay,type ActivityData} from './activity';
import {isSeen} from './movies';
import type {Archive} from '../anime/model';
import type {WritingSummary} from './writing';
import type {Entry} from './model';
import type {Target} from './feed';
import type {Intent} from './intents';

export type Sources={entries:Entry[];anime:Archive|null;activity:ActivityData|null;writing:WritingSummary|null};
export type Answer={text:string;links?:{title:string;detail:string;target:Target}[]};
const num=(n:number)=>n.toLocaleString('es-ES');
const missing={text:'Esta parte del archivo no está disponible todavía. Vuelve a probar en unos segundos.'};

export function answer(intent:Intent,{entries,anime,activity,writing}:Sources,now=new Date()):Answer{
 const games=entries.filter(e=>e.kind==='game');
 switch(intent){
  case 'close':{
   const list=games.flatMap(e=>{
    const a=achievementProgress(e);
    return a&&a.unlocked>0&&a.total>a.unlocked?[{e,left:a.total-a.unlocked,percent:a.percent}]:[];
   }).sort((a,b)=>a.left-b.left||b.percent-a.percent);
   return {text:list.length?'Juegos empezados con menos logros pendientes, según Steam.':'No hay juegos con progreso parcial verificado en Steam.',
    links:list.slice(0,5).map(({e,left,percent})=>({target:{kind:'game',id:e.id},title:e.title,detail:(left===1?'Falta 1 logro':'Faltan '+left+' logros')+' · '+percent+' %'}))};
  }
  case 'games':{
   const list=games.filter(e=>e.hours>0).sort((a,b)=>b.hours-a.hours);
   return {text:list.length?'Tus juegos con más tiempo registrado.':'Todavía no hay horas registradas.',
    links:list.slice(0,5).map(e=>({target:{kind:'game',id:e.id},title:e.title,detail:formatDuration(e.hours)}))};
  }
  case 'week':{
   if(!activity)return missing;
   const s=playtimeSummary(activity.games,now);
   return {text:'Últimos 7 días · '+formatDuration(s.weekHours)+' en '+s.weekGames+(s.weekGames===1?' juego.':' juegos.')+' Las horas se asignan al día de la sincronización.'};
  }
  case 'anime':{
   if(!anime)return missing;
   const list=anime.library.filter(x=>['Viendo','Reviendo'].includes(x.personal.status)&&x.media.episodes&&x.media.episodes>x.personal.watched)
    .map(x=>({x,left:x.media.episodes!-x.personal.watched})).sort((a,b)=>a.left-b.left);
   return {text:list.length?'Temporadas en curso con menos episodios pendientes.':'No hay temporadas en curso con episodios pendientes y total conocido.',
    links:list.slice(0,5).map(({x,left})=>({target:{kind:'anime',id:x.media.id},title:x.media.title,detail:left===1?'Falta 1 episodio':'Faltan '+left+' episodios'}))};
  }
  case 'films':{
   const list=entries.filter(e=>e.kind==='movie'&&!isSeen(e)&&e.status==='Pendiente');
   return {text:list.length?'Películas pendientes en tu archivo · '+num(list.length):'No tienes películas marcadas como pendientes.',
    links:list.slice(0,5).map(e=>({target:{kind:'movie',id:e.id},title:e.title,detail:e.genre||'Ver ficha'}))};
  }
  case 'writing':{
   if(!writing)return missing;
   const month=localDay(now).slice(0,7);
   const edits=writing.log.filter(e=>e.delta>0&&localDay(e.at).startsWith(month)&&Date.parse(e.at)<=now.getTime());
   const words=edits.reduce((n,e)=>n+e.delta,0);
   return {text:'En '+now.toLocaleString('es-ES',{month:'long'})+' llevas '+num(words)+' palabras añadidas. Días con escritura · '+new Set(edits.map(e=>localDay(e.at))).size+'. Se suman los aumentos registrados en el Taller.'};
  }
  case 'summary':{
   const p=pulse(entries,anime);
   return {text:[num(p.games)+' juegos ('+num(p.perfect)+' al 100 %)',formatDuration(p.hours)+' de juego',anime?num(p.episodes)+' episodios vistos':'Anime sin datos',num(p.movies)+' películas vistas',num(p.characters)+' personajes'].join(' · ')};
  }
  default:return {text:'No he identificado esa consulta. Prueba una de las preguntas sugeridas o busca un título con Ctrl + K.'};
 }
}
