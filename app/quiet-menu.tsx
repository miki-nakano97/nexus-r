import {useEffect,useRef,type ReactNode} from 'react';
import {MoreHorizontal} from 'lucide-react';

export default function QuietMenu({label,children,icon}:{label:string;children:ReactNode;icon?:ReactNode}){
 const ref=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const el=ref.current!;
  const outside=(e:Event)=>{if(!el.contains(e.target as Node))el.open=false;};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);};
 },[]);
 return <details ref={ref} className="quiet-menu" onKeyDown={e=>{
  if(e.key==='Escape'){e.stopPropagation();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}
 }}>
  <summary title={label} aria-label={label}>{icon??<MoreHorizontal size={21}/>}</summary>
  <div onClick={e=>{if((e.target as Element).closest('button'))ref.current!.open=false;}}>{children}</div>
 </details>;
}
