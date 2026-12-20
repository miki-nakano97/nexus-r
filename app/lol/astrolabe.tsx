import {memo,type CSSProperties} from 'react';

// Original scenery, deterministic so the server and client render the same stars.
const series=(n:number)=>Array.from({length:n},(_,i)=>i);
const noise=(i:number)=>{const a=Math.sin(i*37.21+4.7)*42758;return a-Math.floor(a);};

function ridge(layer:number){
 const points=series(161).map(i=>{
  const x=i*8,edge=Math.abs(80-i)/80;
  const y=380+layer*54-edge*(210+layer*10)+Math.sin(i*.18+layer)*36+Math.sin(i*.6)*13-noise(i+layer*192)*38;
  return x+','+Math.round(y);
 });
 return 'M0 620 L'+points.join(' ')+' L1280 620Z';
}
export const Valley=memo(function Valley(){
 return <svg className="astral-sky" aria-hidden="true" viewBox="0 0 1280 600" preserveAspectRatio="xMidYMid slice">
  <defs>
   <radialGradient id="nx-night" cy="48%" r="62%"><stop stopColor="#5ad6cf"/><stop offset=".34" stopColor="#18596a"/><stop offset=".67" stopColor="#0b2335"/><stop offset="1" stopColor="#050a15"/></radialGradient>
   <linearGradient id="nx-fog" x2="0" y2="1"><stop stopColor="#37818e" stopOpacity=".4"/><stop offset="1" stopColor="#050812"/></linearGradient>
   <linearGradient id="nx-ray" x2="0" y2="1"><stop stopColor="#86ffe6" stopOpacity="0"/><stop offset=".72" stopColor="#5bffdc" stopOpacity=".14"/><stop offset="1" stopColor="#a1fff1" stopOpacity="0"/></linearGradient>
   <path id="nx-pine" d="M0 0 -3 10 -1 9 -5 16 -2 15 -7 23 -4 22 -10 30 -1 28 -1 34 1 34 1 28 10 30 4 22 7 23 2 15 5 16 1 9 3 10Z"/>
   <path id="nx-star" d="M0 -9 1 -1 6 0 1 1 0 9 -1 1 -6 0 -1 -1Z"/>
  </defs>
  <rect width="1280" height="600" fill="url(#nx-night)"/>
  <g className="astral-veil" fill="url(#nx-ray)">
   {series(30).map(i=><path key={i} d={'M'+(i*48-400)+' -50 l'+(10+noise(i)*95)+' 0 L'+(i*22+230)+' 430Z'}/>)}
  </g>
  {series(240).map(i=><circle key={i} cx={1280*noise(i)} cy={370*noise(i+310)} r={.3+noise(i+700)*1.1} fill="#e1fffc" opacity={.2+noise(i+60)*.7}/>)}
  <g fill="#fff2c0" className="astral-stars">{series(22).map(i=><use key={i} href="#nx-star" transform={'translate('+noise(i+34)*1280+' '+(noise(i+12)*260+10)+') scale('+(.35+noise(i)*.55)+')'}/>)}</g>
  <path d="M0 320 210 198 279 230 361 174 396 186 571 361 741 391 872 212 919 237 995 146 1070 208 1280 144V600H0Z" fill="#184457"/>
  <path d="M210 198l-55 45 39-12 31 16-9-33 48 24zM361 174l-38 42 36-19 30 30-7-26 48 28-34-43zM995 146l-70 90 60-47-21 45 51-52 37 15Z" fill="#6ea2aa" opacity=".58"/>
  {[0,1,2,3].map(layer=><g key={layer}>
   <path d={ridge(layer)} fill={['#123340','#0c2332','#081725','#050d17'][layer]}/>
   {layer<3&&<path d={ridge(layer)} fill="url(#nx-fog)"/>}
   {layer>=2&&<g fill={layer===2?'#0c202a':'#050c16'}>{series(170).map(i=>{
    const x=noise(i+layer*88)*1280,edge=Math.abs(640-x)/640;
    const h=(.3+noise(i+341)*2.8)*edge*layer/2;
    return <use key={i} href="#nx-pine" transform={'translate('+x+' '+(429+layer*43-edge*245-h*26+noise(i)*44)+') scale('+h+')'}/>;
   })}</g>}
  </g>)}
 </svg>;
});

export const Astrolabe=memo(function Astrolabe(){
 return <div className="astral-wheel" aria-hidden="true">
 <svg viewBox="-200 -200 400 400" fill="none">
  <defs>
   <linearGradient id="nx-brass" x2=".8" y2="1"><stop stopColor="#9b6538"/><stop offset=".27" stopColor="#ffedaa"/><stop offset=".51" stopColor="#ac773e"/><stop offset=".78" stopColor="#ffe5a0"/><stop offset="1" stopColor="#84512a"/></linearGradient>
   <linearGradient id="nx-ice" x2=".7" y2="1"><stop stopColor="white"/><stop offset=".48" stopColor="#55ffed"/><stop offset="1" stopColor="#087995"/></linearGradient>
   <radialGradient id="nx-orb"><stop stopColor="#34b5b4"/><stop offset=".62" stopColor="#08414f"/><stop offset="1" stopColor="#051525"/></radialGradient>
  </defs>
  <circle r="164" fill="#020c18" fillOpacity=".56" stroke="url(#nx-brass)" strokeWidth=".8"/>
  <circle r="152" stroke="#f3d09a" opacity=".46"/>
  <g className="astral-outer">
   {series(96).map(i=><path key={i} transform={'rotate('+i*3.75+')'} d={'M0 -158v'+(i%4?4:11)} stroke="#f0d7a2" strokeWidth={i%4?.8:2}/>)}
   {series(12).map(i=><g key={i} transform={'rotate('+i*30+')'} stroke="url(#nx-brass)">
    <path d="M-32 -164Q0 -174 32 -164M-12 -164 0 -180 12 -164 0 -154Z" fill="#0c2530" strokeWidth="1.5"/>
    <path d="M0 -173 4 -165 0 -161 -4 -165Z" fill={i%3?'#eec478':'#90fff6'}/>
   </g>)}
  </g>
  <g className="astral-inner" stroke="url(#nx-brass)">
   {series(8).map(i=><g key={i} transform={'rotate('+i*45+')'}>
    <path d="M0 -144 98 -102 135 0 98 102 0 144 -98 102 -135 0 -98 -102Z" opacity=".16" transform={'rotate('+i*3+')'}/>
    <path d="M-47 -128 -18 -127 0 -146 18 -127 47 -128 16 -112 0 -90 -16 -112Z" fill="#071d2b" strokeWidth="1.6"/>
    <path d="M-12 -120 0 -135 12 -120 0 -101Z" fill="url(#nx-brass)"/>
    <path d="M0 -130 6 -119 0 -110 -6 -119Z" fill="#125367"/>
   </g>)}
  </g>
  <circle r="104" fill="url(#nx-orb)" stroke="url(#nx-brass)" strokeWidth="3"/>
  <circle r="96" stroke="#77fbe8" strokeDasharray="1 5" opacity=".85"/>
  <g className="astral-prism">
   <path d="M0 -83 55 -7 0 83 -55 -7Z" stroke="#ffe2a0" strokeWidth="2"/>
   <path d="M0 -69 42 -6 0 64 -42 -6Z" fill="url(#nx-ice)"/>
   <path d="M0 -69 -14 -12 -42 -6Z" fill="#cffef3"/>
   <path d="M0 -69 42 -6 14 -12Z" fill="#08a7b0"/>
   <path d="M-14 -12 0 64 -42 -6Z" fill="#127692"/>
   <path d="M14 -12 42 -6 0 64Z" fill="#075a76"/>
   <path d="M0 -37 11 -9 0 35 -11 -9Z" fill="white"/>
  </g>
  {series(4).map(i=><path key={i} d="M0 -199 10 -176 0 -185 -10 -176Z" fill="url(#nx-brass)" transform={'rotate('+90*i+')'}/>)}
 </svg>
 <div className="astral-burst">{series(28).map(i=><i key={i} style={{'--angle':i*360/28+'deg','--reach':(110+noise(i)*80)+'%'} as CSSProperties}/>)}</div>
 </div>;
});
