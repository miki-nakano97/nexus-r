import {type Entry,isPerfect} from './model';
export const gamingGroups=['No jugados','En progreso','100 %'] as const;
export function gamingGroup(e:Entry):typeof gamingGroups[number]{
 if(isPerfect(e))return '100 %';
 const unlocked=e.achievements?.state==='verified'?e.achievements.unlocked:0;
 return e.hours>0||unlocked>0||(e.platform!=='Steam'&&e.status!=='Pendiente')?'En progreso':'No jugados';
}
export function gamingRankings(entries:Entry[]){
 const games=entries.filter(e=>e.kind==='game');
 const byTitle=(a:Entry,b:Entry)=>a.title.localeCompare(b.title,'es')||a.id.localeCompare(b.id);
 return {
  mostPlayed:games.filter(e=>e.hours>0).sort((a,b)=>b.hours-a.hours||byTitle(a,b)),
  closest:games.filter(e=>e.platform==='Steam'&&e.achievements?.state==='verified'&&e.achievements.total>0&&e.achievements.unlocked>0&&e.achievements.unlocked<e.achievements.total).sort((a,b)=>{
   const x=a.achievements!,y=b.achievements!;
   return y.unlocked/y.total-x.unlocked/x.total||(x.total-x.unlocked)-(y.total-y.unlocked)||byTitle(a,b);
  }),
 };
}
export function formatHours(hours:number){return hours.toLocaleString('es-ES',{maximumFractionDigits:2});}


export const gamingSorts={title:'Título A–Z',hours:'Más horas',progress:'Más cerca del 100 %'} as const;
export type GamingSort=keyof typeof gamingSorts;
export function sortGames(entries:Entry[],order:GamingSort){
 const byTitle=(a:Entry,b:Entry)=>a.title.localeCompare(b.title,'es',{sensitivity:'base',numeric:true})||a.id.localeCompare(b.id);
 const progress=(e:Entry)=>e.achievements?.state==='verified'&&e.achievements.total>0&&e.achievements.unlocked<e.achievements.total?e.achievements.unlocked/e.achievements.total:-1;
 return [...entries].sort((a,b)=>order==='hours'?b.hours-a.hours||byTitle(a,b):order==='progress'?progress(b)-progress(a)||byTitle(a,b):byTitle(a,b));
}

