'use client';
import {useEffect,useState} from 'react';
import {ArrowUpRight,Check,Copy,RefreshCw} from 'lucide-react';
import ColumnChart from './column-chart';
import {BOT_CACHE,BOT_COMMANDS,BOT_NAME,BOT_PROXY,ago,botState,dayLabel,formatLabel,inviteUrl,matchLabel,matchNumber,minutesLabel,parseBot,plural,sideShare,type BotDetail,type BotSummary} from './lib/discord-bot';

/**
 * Nexus-R en Discord (/?s=lol&t=bot): el bot de NEXUS para organizar partidas de League of Legends.
 * Siempre: qué hace, sus comandos y el botón para añadirlo a un servidor (es público).
 * En el PC donde vive el bot, además: estado en directo, recuentos, actividad por día, victorias
 * por lado, duración media, servidores y últimas partidas, leídos de su API local de solo
 * lectura. Sin datos de jugadores. Última lectura en localStorage `nexus-bot`.
 */
export async function fetchBot():Promise<BotSummary|null>{
 try{const r=await fetch(BOT_PROXY+'/v1/resumen',{signal:AbortSignal.timeout(4000),cache:'no-store'});if(r.ok&&(r.headers.get('content-type')||'').includes('json'))return parseBot(await r.json());}catch{/* sin bot en este PC */}
 return null;
}

/**
 * Lo que se sabe de las partidas terminadas: actividad por día, victorias por lado y unas pocas
 * cifras. Los dos lados no se distinguen solo por el color: cada uno lleva su nombre y su número.
 */
export function BotDetailView({detail,finished,cancelled,stale}:{detail:BotDetail;finished:number;cancelled:number;stale:boolean}){
 if(finished<1)return <p className="nxbot-empty">Todavía no hay ninguna partida terminada. Cuando las haya, aquí saldrán la actividad por día, las victorias de cada lado y la duración media.</p>;
 const share=sideShare(detail.victoriasAzul,detail.victoriasRojo);
 const facts:[string,string][]=[
  ['Duración media',detail.duracionMedia!==null?minutesLabel(detail.duracionMedia):'Sin datos'],
  ['Jugadores activos · 30 días',detail.jugadoresActivos.toLocaleString('es-ES')],
  ['Canceladas',cancelled.toLocaleString('es-ES')],
  ['Formatos',detail.formatos.map(f=>formatLabel(f.formato)+' · '+f.partidas).join(', ')||'Sin datos'],
 ];
 return <div className={'nxbot-detail'+(stale?' stale':'')}>
  {detail.actividad.length>0&&<ColumnChart id="nxbot-activity" title="Partidas por día" subtitle={'Terminadas · '+detail.actividad.length+' días'} format={n=>plural(n,'partida','partidas')} axisFormat={n=>Number.isInteger(n)?String(n):''} tableHeader={['Día','Partidas']}
   columns={detail.actividad.map((d,i)=>({key:d.dia,label:dayLabel(d.dia),axisLabel:i%2===(detail.actividad.length-1)%2?dayLabel(d.dia).split(' ')[0]:'',value:d.partidas}))}/>}
  <div className="nxbot-facts">
   {share&&<section className="nxbot-sides" aria-labelledby="nxbot-sides-title"><h3 id="nxbot-sides-title">Victorias por lado</h3>
    <div className="nxbot-sidebar" role="img" aria-label={'Azul '+detail.victoriasAzul+' ('+share.azul+' %), Rojo '+detail.victoriasRojo+' ('+share.rojo+' %)'}><i className="blue" style={{width:share.azul+'%'}}/><i className="red" style={{width:share.rojo+'%'}}/></div>
    <div className="nxbot-sidelegend"><span className="blue"><b>{detail.victoriasAzul}</b> Azul · {share.azul} %</span><span className="red">Rojo · {share.rojo} % <b>{detail.victoriasRojo}</b></span></div>
   </section>}
   <dl className="nxbot-dl">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </div>
 </div>;
}

const STATE_TEXT={online:'EN LÍNEA',connecting:'CONECTANDO',silent:'SIN RESPUESTA',unknown:''} as const;

export function BotView({data,live,now,reload,loading}:{data:BotSummary|null;live:boolean;now:Date;reload?:()=>void;loading?:boolean}){
 const [copied,setCopied]=useState(false);
 const state=botState(data,live),name=data?.bot.nombre||BOT_NAME,url=data?.bot.invitacion||inviteUrl();
 const commands=data?.comandos.length?data.comandos:BOT_COMMANDS;
 const copy=()=>{void navigator.clipboard?.writeText(url).then(()=>{setCopied(true);window.setTimeout(()=>setCopied(false),2200);}).catch(()=>{});};
 const t=data?.totales;
 const withPlayers=!!data?.recientes.some(m=>m.jugadores!==undefined),withMinutes=!!data?.recientes.some(m=>typeof m.minutos==='number');
 return <section className="lol-panel nxbot" aria-label={name+' en Discord'}>
  <div className="nxbot-hero">
   {data?.bot.avatar?<img className="nxbot-avatar" src={data.bot.avatar} alt="" width={96} height={96} referrerPolicy="no-referrer"/>:<span className="nxbot-avatar nxbot-mark" aria-hidden="true">N</span>}
   <div className="nxbot-id">
    <div className="eyebrow"><span/> BOT DE DISCORD · PÚBLICO</div>
    <h2>{name}{state!=='unknown'&&<span className={'nxbot-pill '+state}><i/> {STATE_TEXT[state]}</span>}</h2>
    <p>Organiza partidas de League of Legends en tu servidor: inscripción con botones, equipos al azar, resultado confirmado por los dos equipos, ranking e historial de la comunidad.</p>
   </div>
   <div className="nxbot-cta">
    <a className="primary" href={url} target="_blank" rel="noopener noreferrer">AÑADIR A UN SERVIDOR <ArrowUpRight size={18}/></a>
    <button className="outline" onClick={copy}>{copied?<Check size={15}/>:<Copy size={15}/>} {copied?'ENLACE COPIADO':'COPIAR ENLACE'}</button>
   </div>
  </div>

  <p className="nxbot-status" role="status"><span>
   {state==='online'&&<>En línea como <b>{data!.bot.usuario||name}</b> · encendido {ago(data!.bot.encendidoDesde,now)} · {plural(t!.servidores,'servidor','servidores')}.</>}
   {state==='connecting'&&<>El bot está encendido y conectando con Discord…</>}
   {state==='silent'&&<>El bot no responde en este PC: está apagado. Última lectura {ago(data!.generado,now)}. Para encenderlo, abre su carpeta y ejecuta <code>scripts\mantener-encendido.ps1</code>.</>}
   {state==='unknown'&&<>El estado en directo solo se ve en el PC donde vive el bot.</>}
   </span>{reload&&<button className="text-link" onClick={reload} disabled={loading}><RefreshCw size={13} className={loading?'spin':''}/> Actualizar</button>}
  </p>
  {data&&live&&!data.bot.riot&&<p className="nxbot-warning">Sin clave de Riot: <code>/vincular</code> y la clasificación de <code>/perfil</code> están desactivados. Las partidas funcionan igual.</p>}

  <ol className="nxbot-steps">
   <li><b>Añádelo</b><span>Pulsa «Añadir a un servidor», elige el tuyo y acepta. Necesitas el permiso «Gestionar servidor».</span></li>
   <li><b>Vincula tu cuenta</b><span>Con <code>/vincular</code> unes tu Discord con tu Riot ID. Te sirve en todos los servidores.</span></li>
   <li><b>Crea una partida</b><span><code>/partida crear</code> abre las inscripciones. Cada servidor tiene su ranking y su historial.</span></li>
  </ol>

  {t&&<div className={'nxbot-stats'+(live?'':' stale')} aria-label="Cifras del bot">
   {([[t.servidores,'Servidores'],[t.jugadores,'Jugadores'],[t.cuentasVinculadas,'Cuentas vinculadas'],[t.partidas,'Partidas'],[t.terminadas,'Terminadas'],[t.enMarcha,'En marcha']] as const).map(([n,label])=><div key={label}><b>{n.toLocaleString('es-ES')}</b><small>{label}</small></div>)}
  </div>}

  {data?.detalle&&t&&<div className="nxbot-block"><h3>Actividad</h3><BotDetailView detail={data.detalle} finished={t.terminadas} cancelled={t.canceladas} stale={!live}/></div>}

  {data&&data.servidores.length>0&&<div className="nxbot-block"><h3>Servidores <small>{data.servidores.length<t!.servidores?'los '+data.servidores.length+' primeros de '+t!.servidores:data.servidores.length}</small></h3>
   <ul className="nxbot-servers">{data.servidores.map(s=><li key={s.id} className={s.presente?'':'gone'}>
    {s.icono?<img src={s.icono} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer"/>:<span className="nxbot-server-mark" aria-hidden="true">{(s.nombre.trim().charAt(0)||'?').toUpperCase()}</span>}
    <div><b>{s.nombre||'Servidor'}</b><small>{[s.miembros!==null?plural(s.miembros,'miembro','miembros'):null,s.jugadores?plural(s.jugadores,'jugador','jugadores'):null,s.presente?null:'el bot ya no está'].filter(Boolean).join(' · ')||' '}</small>{s.terminadas>0&&s.victoriasAzul!==undefined&&s.victoriasRojo!==undefined&&<small>Azul {s.victoriasAzul} – {s.victoriasRojo} Rojo</small>}</div>
    <div className="nxbot-server-count"><b>{s.partidas}</b><small>{s.partidas===1?'partida':'partidas'}{s.enMarcha>0?' · '+s.enMarcha+' en marcha':''}</small></div>
   </li>)}</ul></div>}

  {data&&data.recientes.length>0&&<div className="nxbot-block"><h3>Últimas partidas</h3>
   <table className="nxbot-matches"><thead><tr><th scope="col">Partida</th><th scope="col">Servidor</th><th scope="col">Formato</th>{withPlayers&&<th scope="col" className="nxbot-extra">Jugadores</th>}<th scope="col">Estado</th>{withMinutes&&<th scope="col" className="nxbot-extra">Duración</th>}<th scope="col">Cuándo</th></tr></thead>
   <tbody>{data.recientes.map((m,i)=><tr key={i}><td>{matchNumber(m.numero)}</td><td>{m.servidor}</td><td>{formatLabel(m.formato)}</td>{withPlayers&&<td className="nxbot-extra">{m.jugadores!==undefined?m.jugadores+' de '+m.formato*2:''}</td>}<td className={'nxbot-match '+(m.estado==='finished'?(m.ganador||''):m.estado)}>{matchLabel(m.estado,m.ganador)}</td>{withMinutes&&<td className="nxbot-extra">{typeof m.minutos==='number'?minutesLabel(m.minutos):''}</td>}<td>{ago(m.fecha,now)}</td></tr>)}</tbody></table></div>}

  <div className="nxbot-block"><h3>Comandos <small>{commands.length}</small></h3>
   <ul className="nxbot-commands">{commands.map(c=><li key={c.nombre}><code>/{c.nombre}</code><span>{c.descripcion}</span></li>)}</ul></div>

  <p className="nxbot-note">El bot solo pide ver canales, enviar mensajes e insertar enlaces: no lee los mensajes de tu servidor. Las victorias y derrotas son solo de partidas organizadas con el bot, aparte de las estadísticas de League of Legends. NEXUS solo lee el estado del bot; no guarda ni enseña datos de sus jugadores.</p>
 </section>;
}

export default function NexusBot({signedIn}:{signedIn:boolean}){
 const [data,setData]=useState<BotSummary|null>(null),[live,setLive]=useState(false),[loading,setLoading]=useState(false),[now,setNow]=useState(()=>new Date());
 useEffect(()=>{
  if(!signedIn)return;
  let alive=true;
  const cached=window.setTimeout(()=>{try{const saved=parseBot(JSON.parse(localStorage.getItem(BOT_CACHE)||'null'));if(alive&&saved)setData(old=>old||saved);}catch{/* sin copia */}},0);
  const load=()=>{setLoading(true);void fetchBot().then(fresh=>{if(!alive)return;setNow(new Date());setLoading(false);setLive(!!fresh);if(fresh){setData(fresh);try{localStorage.setItem(BOT_CACHE,JSON.stringify(fresh));}catch{/* sin sitio */}}});};
  load();
  const timer=window.setInterval(load,60_000),focus=()=>{if(document.visibilityState==='visible')load();};
  document.addEventListener('visibilitychange',focus);window.addEventListener('nexus-bot-reload',load);
  return()=>{alive=false;clearTimeout(cached);clearInterval(timer);document.removeEventListener('visibilitychange',focus);window.removeEventListener('nexus-bot-reload',load);};
 },[signedIn]);
 return <BotView data={signedIn?data:null} live={signedIn&&live} now={now} loading={loading} reload={signedIn?()=>window.dispatchEvent(new Event('nexus-bot-reload')):undefined}/>;
}
