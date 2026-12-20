export const widgets={
 now:'Ahora mismo', totals:'Estadísticas', badge:'Próxima insignia', memories:'Tal día como hoy',
 habits:'Disciplina', missions:'Misiones', worlds:'Tres mundos', feed:'Actividad reciente', perfect:'Juegos al 100 %',
};
export type Widget=keyof typeof widgets;
export const colors={carmesi:'#ff384f',ambar:'#ffb34e',menta:'#48e3b2',cielo:'#67baff',lila:'#bd97ff'};
export type Preferences={color:keyof typeof colors;minimal:boolean;motion:boolean;large:boolean;cover:boolean;order:Widget[];hidden:Widget[]};
const ids=Object.keys(widgets) as Widget[];
export const defaults:Preferences={color:'carmesi',minimal:true,motion:true,large:false,cover:false,order:ids,hidden:[]};
export const key='nexus.preferences.v1';
export function parsePrefs(raw:string|null):Preferences{
 try{
  const v=JSON.parse(raw||'{}');
  const valid=(list:unknown):Widget[]=>Array.isArray(list)?[...new Set(list.filter(x=>ids.includes(x)))]:[];
  return {color:typeof v.color==='string'&&Object.hasOwn(colors,v.color)?v.color:defaults.color,
    minimal:v.minimal!==false,motion:v.motion!==false,large:v.large===true,cover:v.cover===true,
    order:[...new Set([...valid(v.order),...ids])],hidden:valid(v.hidden)};
 }catch{return defaults;}
}
export function readPrefs(){
 try{return parsePrefs(localStorage.getItem(key));}catch{return defaults;}
}
export function applyPrefs(p:Preferences){
 const root=document.documentElement;
 root.style.setProperty('--red',colors[p.color]);
 root.dataset.nxAccent=p.color;
 root.classList.toggle('nx-minimal',p.minimal);
 root.classList.toggle('nx-still',!p.motion);
 root.classList.toggle('nx-large',p.large);
}
