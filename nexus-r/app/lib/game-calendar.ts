import {localDay,type GameEvent} from './activity';
import {heatmap} from './chronicle';

type Game={id:string;title:string;hours:number;unlocks:number;perfect:boolean};
export type Day={date:string;hours:number;unlocks:number;games:Map<string,Game>};
export type CalendarPage={first:string|null;games:GameEvent[];more:boolean};

export async function fetchYear(year:number,signal:AbortSignal){
 const params=new URLSearchParams({calendar:'1',since:new Date(year,0,1).toISOString(),until:new Date(year+1,0,1).toISOString()});
 const events:GameEvent[]=[];
 for(;;){
  const response=await fetch('/api/activity?'+params,{signal,cache:'no-store'});
  if(!response.ok)throw Error('calendar');
  const page=await response.json() as CalendarPage;
  events.push(...page.games);
  if(!page.more)return {first:page.first,events};
  const last=page.games.at(-1);
  if(!last||last.id===params.get('cursor'))throw Error('cursor');
  params.set('before',last.at);
  params.set('cursor',last.id);
 }
}

export function gameCalendar(events:GameEvent[],year:number,now=new Date()){
 const days=new Map<string,Day>();
 const today=localDay(now);
 for(const e of events){
  const date=localDay(e.at);
  if(!date.startsWith(year+'-')||date>today)continue;
  const day:Day=days.get(date)??{date,hours:0,unlocks:0,games:new Map()};
  const game=day.games.get(e.game)??{id:e.game,title:e.title,hours:0,unlocks:0,perfect:false};
  if(e.kind==='playtime'){game.hours+=e.delta;day.hours+=e.delta;}
  if(e.kind==='achievements'){game.unlocks+=e.delta;day.unlocks+=e.delta;}
  if(e.kind==='perfect')game.perfect=true;
  day.games.set(e.game,game);
  days.set(date,day);
 }
 const months=Array.from({length:12},(_,i)=>({label:new Date(year,i,1).toLocaleDateString('es-ES',{month:'long'}),days:[] as Day[],hours:0,unlocks:0}));
 let hours=0,unlocks=0;
 for(const day of [...days.values()].sort((a,b)=>a.date.localeCompare(b.date))){
  const month=months[Number(day.date.slice(5,7))-1];
  month.days.push(day);month.hours+=day.hours;month.unlocks+=day.unlocks;
  hours+=day.hours;unlocks+=day.unlocks;
 }
 const grid=heatmap(year,new Map(Array.from(days,([key,d])=>[key,{count:d.hours}])),now);
 return {days,months,hours,unlocks,grid};
}
