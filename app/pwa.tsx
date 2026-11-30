'use client';
import {useEffect,useState} from 'react';
import {WifiOff} from 'lucide-react';

/**
 * NEXUS-R en internet como app: registra public/sw.js solo en https (en este PC, por http, nunca)
 * y avisa cuando no hay conexión y lo que se ve es lo último guardado en este aparato.
 */
export default function Pwa(){
 const [offline,setOffline]=useState(false);
 useEffect(()=>{
  if(location.protocol==='https:'&&'serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{});
  const update=()=>setOffline(!navigator.onLine);
  update();
  window.addEventListener('online',update);window.addEventListener('offline',update);
  return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
 },[]);
 return offline?<div className="offline-bar" role="status"><WifiOff size={14}/> Sin conexión · ves lo último guardado en este aparato</div>:null;
}
