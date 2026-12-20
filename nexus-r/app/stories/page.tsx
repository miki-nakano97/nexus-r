import {getChatGPTUser} from '../chatgpt-auth';
import Stories from './stories';
import './stories.css';
import './forge.css';
import './moments.css';
export const dynamic='force-dynamic';
export default async function StoriesPage(){
 if(!await getChatGPTUser())return <main className="story-app"><h1>NEXUS-R · Historias</h1><a href="/signin-with-chatgpt?return_to=/stories">Entrar a mis historias</a></main>;
 return <Stories/>;
}
