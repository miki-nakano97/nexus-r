import {ensureSeries} from './series';
import {backupSchema} from './backup';
import {env} from 'cloudflare:workers';
import {HttpError} from '../lib/server';
import {seriesSchema,mediaSchema,personalSchema,prefsSchema,saveSchema,shelfSchema,characterSchema,type Archive,type LibraryItem} from './model';
import type {Entry} from '../lib/model';
import {localFileKey} from '../lib/model';
import {z} from 'zod';
import {completionSchema} from './completion';
const db=()=>env.DB!;
async function ownedImages(user:string,values:string[]){
 for(const value of values){if(!value||value.startsWith('https://'))continue;
 const key=localFileKey(value);
 if(!key||!key.startsWith(encodeURIComponent(user)+'/'))throw new HttpError(400,'La imagen no pertenece a tu archivo.');
 const object=await env.BUCKET!.head(key);
 if(!object?.httpMetadata?.contentType?.startsWith('image/'))throw new HttpError(400,'La imagen local no está disponible.');
 }
}
export async function migrateLegacy(user:string){
 const done=await db().prepare('SELECT user FROM anime_migrations WHERE user=?').bind(user).first();
 if(done)return;
 const old=await db().prepare("SELECT data FROM records WHERE user=? AND kind='anime'").bind(user).all<{data:string}>();
 const now=new Date().toISOString(),statements=[];
 for(const row of old.results){
  const entry=JSON.parse(row.data) as Entry;
  const seasons=entry.seasons.length?entry.seasons:[{name:entry.title,watched:0,total:0,status:entry.status}];
  for(const [i,s] of seasons.entries()){
   const media=mediaSchema.parse({id:`local-${entry.id}-${i}`,title:seasons.length>1?`${entry.title} · ${s.name}`:entry.title,
    synopsis:entry.synopsis,poster:entry.cover,genres:entry.genre?[entry.genre]:[],episodes:s.total||null});
   const personal=personalSchema.parse({status:s.status==='En curso'?'Viendo':s.status,watched:s.watched,rating:entry.rating?Math.round(entry.rating*2)/2:null,group:seasons.length>1?entry.title:''});
   statements.push(db().prepare('INSERT OR IGNORE INTO anime_library(user,id,media,personal,revision,added,updated) VALUES(?,?,?,?,1,?,?)').bind(user,media.id,JSON.stringify(media),JSON.stringify(personal),now,now));
  }
 }
 // No invented historic activity. Preserve the original records as an untouched backup.
 statements.push(db().prepare('INSERT OR IGNORE INTO anime_migrations(user,imported) VALUES(?,?)').bind(user,now));
 for(let i=0;i<statements.length;i+=50)await db().batch(statements.slice(i,i+50));
}
export async function archive(user:string):Promise<Archive>{
 await migrateLegacy(user);
 const [l,s,si,c,p,a]=await db().batch([
  db().prepare('SELECT * FROM anime_library WHERE user=? ORDER BY added DESC,id').bind(user),
  db().prepare('SELECT * FROM anime_shelves WHERE user=? ORDER BY title').bind(user),
  db().prepare('SELECT shelf,data FROM anime_shelf_items WHERE user=? ORDER BY position').bind(user),
  db().prepare('SELECT data FROM anime_characters WHERE user=? ORDER BY rowid').bind(user),
  db().prepare('SELECT data FROM anime_settings WHERE user=?').bind(user),
  db().prepare('SELECT id,title,date,delta,status FROM anime_activity WHERE user=? ORDER BY date DESC,id LIMIT 2000').bind(user),
 ]);
 return ensureSeries(user,{library:l.results.map((r:any)=>({media:JSON.parse(r.media),personal:personalSchema.parse(JSON.parse(r.personal)),revision:r.revision,added:r.added,updated:r.updated})),
 shelves:s.results.map((r:any)=>({id:r.id,kind:r.kind,title:r.title,description:r.description,items:si.results.filter((x:any)=>x.shelf===r.id).map((x:any)=>JSON.parse(x.data))})),
 characters:c.results.map((r:any)=>JSON.parse(r.data)),prefs:prefsSchema.parse(p.results.length?JSON.parse((p.results[0] as {data:string}).data):{}),activity:a.results as Archive['activity']});
}
export async function saveLibrary(user:string,body:unknown){
 const parsed=saveSchema.safeParse(body);if(!parsed.success)throw new HttpError(400,parsed.error.issues[0].message);
 const {media,personal,revision}=parsed.data,now=new Date().toISOString();
 if(personal.seriesId){
  await db().prepare('CREATE TABLE IF NOT EXISTS anime_series(user TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(user,id))').run();
  if(!await db().prepare('SELECT id FROM anime_series WHERE user=? AND id=?').bind(user,personal.seriesId).first())throw new HttpError(400,'La ficha principal no existe. Recarga tu biblioteca.');
 }
 await ownedImages(user,[media.poster,media.banner]);
 const old=await db().prepare('SELECT personal FROM anime_library WHERE user=? AND id=?').bind(user,media.id).first<{personal:string}>();
 const delta=personal.watched-(old?JSON.parse(old.personal).watched:0);
 const statement=revision===0
 ?db().prepare('INSERT OR IGNORE INTO anime_library(user,id,media,personal,revision,added,updated) VALUES(?,?,?,?,1,?,?)').bind(user,media.id,JSON.stringify(media),JSON.stringify(personal),now,now)
 :db().prepare('UPDATE anime_library SET media=?,personal=?,revision=revision+1,updated=? WHERE user=? AND id=? AND revision=?').bind(JSON.stringify(media),JSON.stringify(personal),now,user,media.id,revision);
 const results=await db().batch([statement,
 db().prepare('INSERT INTO anime_activity(user,id,title,date,delta,status) SELECT ?,?,?,?,?,? WHERE changes()>0')
 .bind(user,crypto.randomUUID(),media.title,now,delta,personal.status)]);
 if(!results[0].meta.changes)throw new HttpError(409,'Esta ficha ha cambiado en otra pestaña. Recarga antes de editarla; tus cambios no se han sobrescrito.');
 const r=await db().prepare('SELECT * FROM anime_library WHERE user=? AND id=?').bind(user,media.id).first<any>();
 return {media:JSON.parse(r.media),personal:JSON.parse(r.personal),revision:r.revision,added:r.added,updated:r.updated} as LibraryItem;
}
export async function mutate(user:string,body:any){
 if(!body||typeof body!=='object')throw new HttpError(400,'Solicitud no válida.');
 if(body.action==='restore'){
  const parsed=backupSchema.safeParse(body.value);if(!parsed.success)throw new HttpError(400,'Copia no válida: '+parsed.error.issues[0].message);
  const a=parsed.data;
  await ownedImages(user,[a.prefs.avatar,a.prefs.banner,...a.series.map(x=>x.poster),...a.library.flatMap(x=>[x.media.poster,x.media.banner]),...a.characters.map(x=>x.image),...a.shelves.flatMap(x=>x.items.map(i=>i.image))]);
  await db().prepare('CREATE TABLE IF NOT EXISTS anime_series(user TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(user,id))').run();
  const queries=[
   db().prepare("DELETE FROM anime_library WHERE user=? AND id NOT IN (SELECT json_extract(value,'$.media.id') FROM json_each(?))").bind(user,JSON.stringify(a.library)),
   db().prepare("DELETE FROM anime_series WHERE user=? AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?))").bind(user,JSON.stringify(a.series)),
   ...a.series.map(s=>db().prepare("INSERT INTO anime_series VALUES(?,?,?) ON CONFLICT(user,id) DO UPDATE SET data=json_set(excluded.data,'$.revision',json_extract(anime_series.data,'$.revision')+1)").bind(user,s.id,JSON.stringify(s))),
   ...a.library.map(x=>db().prepare('INSERT INTO anime_library VALUES(?,?,?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET media=excluded.media,personal=excluded.personal,revision=anime_library.revision+1,added=excluded.added,updated=excluded.updated').bind(user,x.media.id,JSON.stringify(x.media),JSON.stringify(x.personal),x.revision+1,x.added,x.updated)),
   db().prepare('DELETE FROM anime_shelf_items WHERE user=?').bind(user),db().prepare('DELETE FROM anime_shelves WHERE user=?').bind(user),db().prepare('DELETE FROM anime_characters WHERE user=?').bind(user),db().prepare('DELETE FROM anime_activity WHERE user=?').bind(user),
   ...a.shelves.flatMap(s=>[db().prepare('INSERT INTO anime_shelves VALUES(?,?,?,?,?)').bind(user,s.id,s.kind,s.title,s.description),...s.items.map((x,i)=>db().prepare('INSERT INTO anime_shelf_items VALUES(?,?,?,?)').bind(user,s.id,i,JSON.stringify(x)))]),
   ...a.characters.map(x=>db().prepare('INSERT INTO anime_characters VALUES(?,?,?)').bind(user,x.id,JSON.stringify(x))),
   ...a.activity.map(x=>db().prepare('INSERT INTO anime_activity VALUES(?,?,?,?,?,?)').bind(user,x.id,x.title,x.date,x.delta,x.status)),
   db().prepare('INSERT INTO anime_settings VALUES(?,?) ON CONFLICT(user) DO UPDATE SET data=excluded.data').bind(user,JSON.stringify(a.prefs)),
   db().prepare('INSERT OR IGNORE INTO anime_migrations VALUES(?,?)').bind(user,new Date().toISOString()),
  ];
  await db().batch(queries);return {ok:true};
 }
 if(body.action==='series'){
  await archive(user);
  const parsed=seriesSchema.safeParse(body.value);if(!parsed.success)throw new HttpError(400,'Revisa el título, la portada y la sinopsis.');const s=parsed.data;
  await ownedImages(user,[s.poster]);
  const r=await db().prepare("UPDATE anime_series SET data=? WHERE user=? AND id=? AND json_extract(data,'$.revision')=?").bind(JSON.stringify({...s,revision:s.revision+1}),user,s.id,s.revision).run();
  if(!r.meta.changes)throw new HttpError(409,'La ficha ha cambiado. Recarga antes de guardar.');
  return {ok:true};
 }
 if(body.action==='save')return {item:await saveLibrary(user,body.item)};
 if(body.action==='add-season'){
  const parsed=z.object({parent:mediaSchema.shape.id,revision:z.number().int().positive(),media:mediaSchema}).safeParse(body);
  if(!parsed.success)throw new HttpError(400,'Revisa los datos de la temporada.');
  const {parent,revision,media}=parsed.data;
  await archive(user);
  const row=await db().prepare('SELECT media,personal,revision FROM anime_library WHERE user=? AND id=?').bind(user,parent).first<{media:string;personal:string;revision:number}>();
  if(!row||row.revision!==revision)throw new HttpError(409,'La ficha ha cambiado. Recarga antes de añadir temporadas.');
  await ownedImages(user,[media.poster,media.banner]);
  const p=personalSchema.parse(JSON.parse(row.personal));
  let name=p.group||mediaSchema.parse(JSON.parse(row.media)).title.slice(0,160);
  if(!p.group){
   const existing=await archive(user);
   if(existing.library.some(x=>x.personal.group.toLocaleLowerCase('es')===name.toLocaleLowerCase('es')))name=name.slice(0,120)+' · '+parent;
  }
  const now=new Date().toISOString(),personal=personalSchema.parse({group:name,seriesId:p.seriesId,seasonOrder:Math.max(0,...(await archive(user)).library.filter(x=>x.personal.seriesId===p.seriesId).map(x=>x.personal.seasonOrder))+1,seasonKind:media.format==='movie'?'movie':['special','OVA','ONA'].includes(media.format)?'special':'season'});
  const result=await db().batch([
   db().prepare(`INSERT OR IGNORE INTO anime_library(user,id,media,personal,revision,added,updated)
    SELECT ?,?,?,?,1,?,? FROM anime_library WHERE user=? AND id=? AND revision=?`)
    .bind(user,media.id,JSON.stringify(media),JSON.stringify(personal),now,now,user,parent,revision),
   db().prepare("UPDATE anime_library SET personal=json_set(personal,'$.group',?),revision=revision+1,updated=? WHERE user=? AND id=? AND revision=? AND changes()>0")
    .bind(name,now,user,parent,revision),
  ]);
  if(!result[0].meta.changes)throw new HttpError(409,'La temporada ya está en tu biblioteca o la ficha ha cambiado. Recarga para comprobarlo.');
  return {ok:true};
 }
 if(body.action==='complete'){
  const parsed=completionSchema.safeParse(body);if(!parsed.success)throw new HttpError(400,'Selecciona temporadas válidas, sin duplicados, y totales enteros.');
  const requested=parsed.data.items;
  const rows=await db().prepare("SELECT id,media,personal,revision FROM anime_library WHERE user=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?))").bind(user,JSON.stringify(requested)).all<{id:string;media:string;personal:string;revision:number}>();
  const selected=requested.map(i=>{
   const row=rows.results.find(r=>r.id===i.id);
   if(!row||row.revision!==i.revision)throw new HttpError(409,'Alguna temporada ha cambiado. Recarga antes de completar; no se ha modificado ninguna.');
   const m=mediaSchema.parse(JSON.parse(row.media)),p=personalSchema.parse(JSON.parse(row.personal)),total=m.episodes??i.total;
   if(total===undefined)throw new HttpError(422,'Indica el total de episodios de '+m.title+'.');
   if(total<p.watched||(m.episodes!==null&&i.total!==undefined&&i.total!==m.episodes))throw new HttpError(400,'Revisa el total de episodios de '+m.title+'.');
   return {...i,total,event:crypto.randomUUID()};
  });
  const json=JSON.stringify(selected),now=new Date().toISOString();
  const guard=`?=(SELECT count(*) FROM anime_library AS current JOIN json_each(?) AS selected ON current.id=json_extract(selected.value,'$.id') AND current.revision=json_extract(selected.value,'$.revision') WHERE current.user=?)`;
  const result=await db().batch([
   db().prepare(`INSERT INTO anime_activity(user,id,title,date,delta,status)
    SELECT ?,json_extract(s.value,'$.event'),json_extract(l.media,'$.title'),?,json_extract(s.value,'$.total')-json_extract(l.personal,'$.watched'),'Completado'
    FROM anime_library l JOIN json_each(?) s ON l.id=json_extract(s.value,'$.id')
    WHERE l.user=? AND ${guard} AND (json_extract(l.personal,'$.status')!='Completado' OR json_extract(l.personal,'$.watched')!=json_extract(s.value,'$.total'))`)
    .bind(user,now,json,user,selected.length,json,user),
   db().prepare(`UPDATE anime_library SET
    personal=json_set(personal,'$.status','Completado','$.watched',(SELECT json_extract(value,'$.total') FROM json_each(?) WHERE json_extract(value,'$.id')=anime_library.id)),
    media=json_set(media,'$.episodes',(SELECT json_extract(value,'$.total') FROM json_each(?) WHERE json_extract(value,'$.id')=anime_library.id)),
    revision=revision+1,updated=? WHERE user=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?)) AND ${guard}`)
    .bind(json,json,now,user,json,selected.length,json,user),
  ]);
  if(result[1].meta.changes!==selected.length)throw new HttpError(409,'Alguna temporada ha cambiado. No se ha completado ninguna; recarga y vuelve a intentarlo.');
 }else if(body.action==='group'){
  const parsed=z.object({name:z.string().trim().min(1).max(160),items:z.array(z.object({id:mediaSchema.shape.id,revision:z.number().int().positive()})).min(2).max(500)}).safeParse(body);
  if(!parsed.success)throw new HttpError(400,'Elige al menos dos temporadas y un nombre de anime.');
  const {items,name}=parsed.data;
  if(new Set(items.map(x=>x.id)).size!==items.length)throw new HttpError(400,'No repitas temporadas.');
  const selected=JSON.stringify(items);
  // One conditional statement: either every owned revision matches or nothing changes.
  const result=await db().prepare(`UPDATE anime_library SET personal=json_set(personal,'$.group',?,'$.seriesId',''),revision=revision+1,updated=?
   WHERE user=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?))
   AND ?=(SELECT count(*) FROM anime_library AS current JOIN json_each(?) AS selected
    ON current.id=json_extract(selected.value,'$.id') AND current.revision=json_extract(selected.value,'$.revision') WHERE current.user=?)`)
   .bind(name,new Date().toISOString(),user,selected,items.length,selected,user).run();
  if(result.meta.changes!==items.length)throw new HttpError(409,'Alguna temporada ha cambiado o no está en tu biblioteca. Recarga y vuelve a seleccionar; no se ha agrupado ninguna.');
 }else if(body.action==='import'){
  if(!Array.isArray(body.items)||body.items.length>500)throw new HttpError(400,'Importa un máximo de 500 fichas cada vez.');
  const parsed=body.items.map((x:any)=>saveSchema.safeParse({...x,revision:0}));
  if(parsed.some((p:any)=>!p.success))throw new HttpError(400,'La importación contiene una ficha no válida. No se ha importado nada.');
  const entries:ReturnType<typeof saveSchema.parse>[]=parsed.map((p:any)=>p.data),now=new Date().toISOString();
  for(const x of entries)await ownedImages(user,[x.media.poster,x.media.banner]);
  if(entries.length)await db().batch(entries.map(x=>db().prepare('INSERT OR IGNORE INTO anime_library(user,id,media,personal,revision,added,updated) VALUES(?,?,?,?,1,?,?)').bind(user,x.media.id,JSON.stringify(x.media),JSON.stringify(x.personal),now,now)));
 }else if(body.action==='prefs'){
  const p=prefsSchema.safeParse(body.value);if(!p.success)throw new HttpError(400,'Preferencias no válidas.');
  await ownedImages(user,[p.data.avatar,p.data.banner]);
  await db().prepare('INSERT INTO anime_settings(user,data) VALUES(?,?) ON CONFLICT(user) DO UPDATE SET data=excluded.data').bind(user,JSON.stringify(p.data)).run();
 }else if(body.action==='shelf'){
  const p=shelfSchema.safeParse(body.value);if(!p.success)throw new HttpError(400,'Revisa el nombre y los elementos de la colección o ranking.');
  const s=p.data;
  if(new Set(s.items.map(x=>x.id)).size!==s.items.length)throw new HttpError(400,'No repitas el mismo elemento dentro de una colección.');
  await ownedImages(user,s.items.map(x=>x.image));
  await db().batch([
   db().prepare('INSERT INTO anime_shelves(user,id,kind,title,description) VALUES(?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET title=excluded.title,description=excluded.description').bind(user,s.id,s.kind,s.title,s.description),
   db().prepare('DELETE FROM anime_shelf_items WHERE user=? AND shelf=?').bind(user,s.id),
   ...s.items.map((item,i)=>db().prepare('INSERT INTO anime_shelf_items(user,shelf,position,data) VALUES(?,?,?,?)').bind(user,s.id,i,JSON.stringify(item))),
  ]);
 }else if(body.action==='character'){
  const p=characterSchema.safeParse(body.value);if(!p.success)throw new HttpError(400,'Personaje no válido.');
  await ownedImages(user,[p.data.image]);
  await db().prepare('INSERT INTO anime_characters(user,id,data) VALUES(?,?,?) ON CONFLICT(user,id) DO UPDATE SET data=excluded.data').bind(user,p.data.id,JSON.stringify(p.data)).run();
 }else if(body.action==='delete'){
  if(typeof body.id!=='string'||body.id.length>100)throw new HttpError(400,'Identificador no válido.');
  if(body.kind==='library'){
   if(!Number.isInteger(body.revision))throw new HttpError(400,'Falta la versión de la ficha.');
   const old=await db().prepare('SELECT personal FROM anime_library WHERE user=? AND id=?').bind(user,body.id).first<{personal:string}>();
   const result=await db().prepare('DELETE FROM anime_library WHERE user=? AND id=? AND revision=?').bind(user,body.id,body.revision).run();
   if(!result.meta.changes)throw new HttpError(409,'La ficha ha cambiado. Recarga antes de eliminar.');
   const sid=old?JSON.parse(old.personal).seriesId:'';
   if(sid)await db().prepare("DELETE FROM anime_series WHERE user=? AND id=? AND NOT EXISTS(SELECT 1 FROM anime_library WHERE user=? AND json_extract(personal,'$.seriesId')=?)").bind(user,sid,user,sid).run();
  }else if(body.kind==='shelf')await db().batch([
   db().prepare('DELETE FROM anime_shelf_items WHERE user=? AND shelf=?').bind(user,body.id),
   db().prepare('DELETE FROM anime_shelves WHERE user=? AND id=?').bind(user,body.id)]);
  else if(body.kind==='character')await db().prepare('DELETE FROM anime_characters WHERE user=? AND id=?').bind(user,body.id).run();
  else throw new HttpError(400,'Tipo no válido.');
 }else throw new HttpError(400,'Operación no válida.');
 return {ok:true};
}
