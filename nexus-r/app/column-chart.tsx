'use client';
import {useState} from 'react';

/** Smallest of 1, 2, 5 × 10^k that is ≥ value, so the axis top is a clean number. */
export function niceCeil(value:number){
 if(!(value>0))return 1;
 const power=10**Math.floor(Math.log10(value));
 for(const step of [1,2,5,10])if(step*power>=value)return step*power;
 return 10*power;
}

export type Column={key:string;label:string;axisLabel?:string;value:number};

/**
 * Single-series column chart: one hue (NEXUS red), thin columns with a 4 px rounded cap, a recessive
 * axis, only the peak labelled, a hover/focus tooltip on every column and a table view.
 */
export default function ColumnChart({id,title,subtitle,columns,format,axisFormat=format,tableHeader}:{id:string;title:string;subtitle:string;columns:Column[];format:(v:number)=>string;axisFormat?:(v:number)=>string;tableHeader:[string,string]}){
 const [hover,setHover]=useState<number|null>(null);
 const max=Math.max(0,...columns.map(c=>c.value)),scale=niceCeil(max);
 const peak=max>0?columns.findIndex(c=>c.value===max):-1;
 return <section className="activity-chart" aria-labelledby={id}>
  <div className="activity-chart-head"><h3 id={id}>{title}</h3><small>{subtitle}</small></div>
  <div className="activity-plot" onMouseLeave={()=>setHover(null)}>
   <div className="activity-axis" aria-hidden="true"><span>{axisFormat(scale)}</span><span>{axisFormat(scale/2)}</span><span>0</span></div>
   <div className="activity-columns">
    {columns.map((c,i)=><button type="button" key={c.key} className={'activity-column'+(hover===i?' active':'')} aria-label={c.label+': '+format(c.value)} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)}>
     <span className="activity-bar-area">{i===peak&&<b className="activity-cap" style={{bottom:'calc('+c.value/scale*100+'% + 3px)'}}>{axisFormat(c.value)}</b>}<i style={{height:Math.max(0,c.value/scale*100)+'%'}}/></span>
     <small>{c.axisLabel||''}</small>
     {hover===i&&<span className="activity-tip" role="tooltip"><b>{c.label}</b>{format(c.value)}</span>}
    </button>)}
   </div>
  </div>
  <details className="activity-table"><summary>Ver tabla</summary><table><thead><tr><th scope="col">{tableHeader[0]}</th><th scope="col">{tableHeader[1]}</th></tr></thead><tbody>{columns.map(c=><tr key={c.key}><td>{c.label}</td><td>{format(c.value)}</td></tr>)}</tbody></table></details>
 </section>;
}
