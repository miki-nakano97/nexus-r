import {env} from 'cloudflare:workers';
import {authorize, failure, HttpError, readJson} from '../../lib/server';
import {emptyShelves,shelvesSchema} from '../../lib/game-shelves';
import {missingTable} from '../../lib/cloud';

const headers={'Cache-Control':'private, no-store'};
export async function GET(req:Request){
 try{
  const user=await authorize(req);
  // Without migration 0006 there is no `profiles` table yet: nothing is saved, like /api/me.
  const row=await env.DB!.prepare("SELECT json_extract(data,'$.gameShelves') AS shelves FROM profiles WHERE user=?")
   .bind(user).first<{shelves:string|null}>().catch((e:unknown)=>{if(missingTable(e))return null;throw e;});
  return Response.json(row?.shelves?shelvesSchema.parse(JSON.parse(row.shelves)):emptyShelves,{headers});
 }catch(error){return failure(error);}
}

export async function POST(req:Request){
 try{
  const user=await authorize(req);
  const parsed=shelvesSchema.safeParse(await readJson(req,95000));
  if(!parsed.success)throw new HttpError(400,'Revisa el nombre y el contenido de tus colecciones.');
  const next={...parsed.data,revision:parsed.data.revision+1};
  const data=JSON.stringify(next);
  if(new TextEncoder().encode(data).length>94000)throw new HttpError(413,'No queda espacio para más juegos en las colecciones.');
  // Compare and update in one statement. Preserve all unrelated profile fields.
  const stored=await env.DB!.prepare(`
   INSERT INTO profiles(user,data,updated)
   SELECT ?,json_object('gameShelves',json(?)),? WHERE ?=0 OR EXISTS(SELECT 1 FROM profiles WHERE user=?)
   ON CONFLICT(user) DO UPDATE SET
    data=json_set(profiles.data,'$.gameShelves',json_extract(excluded.data,'$.gameShelves')),updated=excluded.updated
   WHERE coalesce(json_extract(profiles.data,'$.gameShelves.revision'),0)=?
   RETURNING updated`).bind(user,data,new Date().toISOString(),parsed.data.revision,user,parsed.data.revision).all()
   .catch((e:unknown)=>{if(missingTable(e))throw new HttpError(503,'Reinicia NEXUS para preparar los perfiles.');throw e;});
  if(!stored.results.length)throw new HttpError(409,'Las colecciones han cambiado en otro dispositivo. Se ha recargado la última versión. Repite el cambio.');
  return Response.json(next,{headers});
 }catch(error){return failure(error);}
}
