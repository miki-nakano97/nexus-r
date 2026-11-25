import { env } from 'cloudflare:workers';
import { HttpError } from './server';
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
async function masterKey() {
  if (!env.NEXUS_SECRET || !/^[a-f0-9]{64}$/i.test(env.NEXUS_SECRET))
    throw new HttpError(503, 'Falta configurar el almacenamiento seguro de la conexión Steam.');
  const bytes = Uint8Array.from(env.NEXUS_SECRET.match(/../g)!, x => parseInt(x,16));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt','decrypt']);
}
export async function sealKey(value: string, user: string, steamId: string) {
  const key = await masterKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(user+'|'+steamId)},key,new TextEncoder().encode(value));
  return 'v1.'+encode(iv)+'.'+encode(new Uint8Array(data));
}
export async function openKey(value: string, user: string, steamId: string) {
  const key = await masterKey();
  try {
    const [version, iv, data] = value.split('.');
    if(version!=='v1') throw new Error();
    const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:new TextEncoder().encode(user+'|'+steamId)},key,decode(data));
    return new TextDecoder().decode(bytes);
  } catch { throw new HttpError(503,'No se pudo abrir la conexión guardada. Vuelve a guardar tu clave de Steam.'); }
}

