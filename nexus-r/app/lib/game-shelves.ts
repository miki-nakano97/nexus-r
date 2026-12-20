import {z} from 'zod';

const ids=z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)).transform(items=>[...new Set(items)]);
export const shelvesSchema=z.object({
 revision:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER-1),
 favorites:ids,
 lists:z.array(z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(48),games:ids})),
}).refine(data=>new Set(data.lists.map(l=>l.id)).size===data.lists.length&&
 new Set(data.lists.map(l=>l.name.toLocaleLowerCase('es'))).size===data.lists.length,'Hay colecciones repetidas.');
export type Shelves=z.infer<typeof shelvesSchema>;
export const emptyShelves:Shelves={revision:0,favorites:[],lists:[]};
export function toggle(ids:string[],id:string){return ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];}
