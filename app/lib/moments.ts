import type {Entry} from './model';

/**
 * Momentos: vídeos de escenas de una historia. Viven dentro de la ficha (como la cronología) y cada uno apunta
 * a un capítulo de La Forja; se ven en el orden de los capítulos y, dentro de un capítulo, en el orden en que se añadieron.
 * Los «no canon» son escenas de otras historias del mismo universo: no tienen capítulo y van juntos al final.
 */
export type Moment = NonNullable<Entry['moments']>[number];
type Character = Entry['characters'][number];
export type ChapterRef = {id:string;position:number;title:string};
export type CastMember = {character:Character;index:number;form:number;label:string};
export type MomentCard = {moment:Moment;index:number;chapter:ChapterRef|null;cast:CastMember[]};
export type MomentGroup = {chapter:ChapterRef|null;noncanon:boolean;cards:MomentCard[]};
export type MomentKind = 'canon'|'free'|'noncanon';

/** Cómo encaja un momento en la historia: como ocurre, versión libre o de otra historia del universo (no canon). */
export const kindOf=(m:Moment):MomentKind=>m.noncanon?'noncanon':m.free?'free':'canon';
/** «Fran, Ciscou;Amika» → ['Fran','Ciscou','Amika']: sin vacíos ni repetidos, como mucho 12 de 60 caracteres. */
export function parseGuests(text:string){
 const out:string[]=[];
 for(const raw of text.split(/[,;\n]/)){const name=raw.trim().slice(0,60).trim();if(name&&!out.some(x=>x.toLocaleLowerCase('es')===name.toLocaleLowerCase('es')))out.push(name);}
 return out.slice(0,12);
}

export const VIDEO_LIMIT = 250 * 1024 * 1024;
export const MAX_MOMENTS = 200;

/** «Capítulo 7 – Alas del Firmamento» → «Alas del Firmamento». Un título sin ese prefijo se queda igual. */
export function chapterName(title:string){
 const clean=title.replace(/^\s*cap[ií]tulo\s+\d+\s*[–—:.-]\s*/i,'').trim();
 return clean||title.trim()||'Sin título';
}
export const chapterLabel=(c:ChapterRef)=>'Capítulo '+c.position+' · '+chapterName(c.title);

/** 45 → «0:45»; 3725 → «1:02:05». */
export function formatDuration(seconds?:number){
 if(seconds===undefined||!Number.isFinite(seconds))return '';
 const s=Math.max(0,Math.round(seconds)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;
 return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(r).padStart(2,'0');
}
/** «4 min» / «1 h 12 min» para el total de una historia. */
export function formatTotal(seconds:number){
 const m=Math.round(seconds/60);
 if(m<1)return seconds>0?'menos de 1 min':'0 min';
 return m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'');
}

/** Quién sale en un momento: solo personajes que siguen en el álbum, con la forma elegida si existe. */
export function castOf(story:Entry,moment:Moment):CastMember[]{
 const out:CastMember[]=[];
 for(const id of moment.characters){
  const index=story.characters.findIndex(c=>c.id===id);if(index<0)continue;
  const character=story.characters[index],wanted=moment.forms?.[id];
  const form=wanted?(character.transformations||[]).findIndex(t=>t.name===wanted):-1;
  out.push({character,index,form,label:character.name+(form>=0?' · '+character.transformations![form].name:'')});
 }
 return out;
}

/**
 * Los momentos en el orden de la historia: por capítulo y, dentro de cada uno, como se añadieron. Después, los que no
 * tienen capítulo, y al final los no canon (aunque guarden un capítulo, no se colocan en él).
 */
export function momentsView(story:Entry,chapters:ChapterRef[]){
 const byId=new Map(chapters.map(c=>[c.id,c]));
 const cards:MomentCard[]=(story.moments||[]).map((moment,index)=>({moment,index,chapter:(!moment.noncanon&&moment.chapter&&byId.get(moment.chapter))||null,cast:castOf(story,moment)}));
 const rank=(c:MomentCard)=>c.moment.noncanon?2:c.chapter?0:1;
 cards.sort((a,b)=>rank(a)-rank(b)||(a.chapter?.position??0)-(b.chapter?.position??0)||a.index-b.index);
 const groups:MomentGroup[]=[];
 for(const card of cards){
  const last=groups[groups.length-1],noncanon=!!card.moment.noncanon;
  if(last&&last.noncanon===noncanon&&last.chapter?.id===card.chapter?.id)last.cards.push(card);else groups.push({chapter:card.chapter,noncanon,cards:[card]});
 }
 const seconds=cards.reduce((n,c)=>n+(c.moment.seconds||0),0);
 const count=(k:MomentKind)=>cards.filter(c=>kindOf(c.moment)===k).length;
 return {cards,groups,seconds,free:count('free'),noncanon:count('noncanon')};
}

/** `character` es el id de una ficha del álbum o `guest:<nombre>` para quien sale sin ficha. */
export type MomentFilter={kind:'all'|MomentKind;character:string|null};
export function filterCards(cards:MomentCard[],f:MomentFilter){
 const guest=f.character?.startsWith('guest:')?f.character.slice(6).toLocaleLowerCase('es'):null;
 return cards.filter(c=>(f.kind==='all'||kindOf(c.moment)===f.kind)&&(!f.character||(guest!==null?(c.moment.guests||[]).some(g=>g.toLocaleLowerCase('es')===guest):c.moment.characters.includes(f.character))));
}
/** Quien sale sin ficha en el álbum, del que más sale al que menos (para el filtro). */
export function momentGuests(cards:MomentCard[]){
 const count=new Map<string,{name:string;n:number}>();
 for(const c of cards)for(const name of c.moment.guests||[]){const k=name.toLocaleLowerCase('es');const x=count.get(k);if(x)x.n++;else count.set(k,{name,n:1});}
 return [...count.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,'es'));
}
/** Personajes que salen en algún momento, del que más sale al que menos (para el filtro). */
export function momentCast(cards:MomentCard[]){
 const count=new Map<string,{character:Character;n:number}>();
 for(const c of cards)for(const m of c.cast){const id=m.character.id!;const x=count.get(id);if(x)x.n++;else count.set(id,{character:m.character,n:1});}
 return [...count.values()].sort((a,b)=>b.n-a.n||a.character.name.localeCompare(b.character.name,'es'));
}

/** Los momentos en los que sale un personaje (para su ficha del álbum), en el orden en que se añadieron. */
export function momentsOf(story:Entry,characterId:string){
 return (story.moments||[]).filter(m=>m.characters.includes(characterId));
}

/** Quita personajes borrados del álbum, y sus formas. */
export function pruneMoments(moments:Moment[],ids:Set<string>):Moment[]{
 return moments.map(m=>{
  const characters=m.characters.filter(id=>ids.has(id));
  const forms=m.forms?Object.fromEntries(Object.entries(m.forms).filter(([id,form])=>characters.includes(id)&&form)):undefined;
  const next:Moment={...m,characters};
  if(forms&&Object.keys(forms).length)next.forms=forms;else delete next.forms;
  return next;
 });
}

/** El fotograma de la portada: hacia un tercio del vídeo, que suele estar en plena escena. */
export function posterTime(duration:number){
 if(!Number.isFinite(duration)||duration<=0)return 0;
 return Math.min(Math.max(duration*0.35,0.3),Math.max(0,duration-0.3));
}
/** Tamaño de la portada: como mucho 1280 px de ancho, sin cambiar la proporción. */
export function fitSize(width:number,height:number,max=1280){
 if(!width||!height)return {width:0,height:0};
 return width<=max?{width,height}:{width:max,height:Math.round(height*max/width)};
}
export const megabytes=(bytes:number)=>(bytes/1048576).toLocaleString('es-ES',{maximumFractionDigits:1})+' MB';
