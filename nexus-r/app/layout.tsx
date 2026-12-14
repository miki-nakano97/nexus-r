import type { Metadata, Viewport } from 'next';
import './globals.css';
import './evolution.css';
import './showcase.css';
import './play.css';
import './cosmos.css';
import './chronicle.css';
import './discipline.css';
import './movies.css';
import './mobile.css';
import './lol.css';
import './cloud.css';
import Pwa from './pwa';
export const metadata: Metadata={title:'NEXUS-R · Tu archivo',description:'Juegos conquistados. Universos por descubrir. Historias por escribir.',icons:{icon:'/favicon.svg',apple:'/icon-192.png'},manifest:'/manifest.webmanifest',appleWebApp:{capable:true,title:'NEXUS-R',statusBarStyle:'black-translucent'}};
export const viewport: Viewport={themeColor:'#0c0c0f',width:'device-width',initialScale:1,viewportFit:'cover'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es"><body>{children}<Pwa/></body></html>;}
