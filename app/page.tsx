import {env} from 'cloudflare:workers';
import Nexus from './nexus';
import Landing,{entryReason} from './landing';
import {getChatGPTUser} from './chatgpt-auth';
import {authProvider} from './lib/cloud';
export const dynamic='force-dynamic';
type Search=Promise<Record<string,string|string[]|undefined>>;
export default async function Home({searchParams}:{searchParams:Search}){
 const user=await getChatGPTUser();
 // NEXUS en internet, sin sesión: la portada pública. En un PC, la aplicación de siempre.
 const provider=authProvider(env.NEXUS_AUTH);
 if(!user&&provider){
  const query=await searchParams;
  const section=typeof query.s==='string'&&/^[a-z]{2,12}$/.test(query.s)?'/?s='+query.s:'/';
  return <Landing provider={provider} reason={entryReason(query.entrada)} returnTo={section}/>;
 }
 return <Nexus signedIn={!!user}/>;
}
