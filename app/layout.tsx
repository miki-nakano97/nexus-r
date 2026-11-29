import type { Metadata } from 'next';
import './globals.css';
import './evolution.css';
import './showcase.css';
import './play.css';
import './cosmos.css';
import './chronicle.css';
import './discipline.css';
import './movies.css';
export const metadata: Metadata={title:'NEXUS-R · El archivo de Miki',description:'Juegos conquistados. Universos por descubrir. Historias por escribir.',icons:{icon:'/favicon.svg'}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es"><body>{children}</body></html>;}
