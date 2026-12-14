import {env} from 'cloudflare:workers';
import {Brand} from './landing';

/** Marco común de las páginas de privacidad y condiciones (NEXUS en internet). */
export const LEGAL_DATE='14 de diciembre de 2026';
/** El email de contacto lo pone quien despliega (variable NEXUS_CONTACT); el código no lleva el de nadie. */
export function contact(){
 const value=(env.NEXUS_CONTACT||'').trim();
 return /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(value)?value:null;
}
export function Contact(){
 const email=contact();
 return email?<a href={'mailto:'+email}>{email}</a>:<>la persona que te dio la dirección de este sitio</>;
}
export function Legal({title,children}:{title:string;children:React.ReactNode}){
 return <main className="legal"><Brand/><h1>{title}<span className="red">.</span></h1><p className="legal-date">ÚLTIMA ACTUALIZACIÓN: {LEGAL_DATE.toUpperCase()}</p>{children}<a className="legal-back" href="/">← VOLVER A NEXUS-R</a></main>;
}
