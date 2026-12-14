import {getChatGPTUser} from '../chatgpt-auth';
import AnimeApp from './ui/app';
import './anime.css';
import './simple.css';
export const dynamic='force-dynamic';
export default async function AnimePage(){
 const user=await getChatGPTUser();
 if(!user)return <main className="anime-login"><h1>NEXUS-R · Anime</h1><p>Tu universo personal te espera.</p><a href="/signin-with-chatgpt?return_to=/anime">Entrar a mi biblioteca</a></main>;
 return <AnimeApp/>;
}
