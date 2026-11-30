import {z} from 'zod';
import {validImage} from '../lib/model';

export const states=['Pendiente','Viendo','Completado','En pausa','Abandonado','Reviendo'] as const;
const image=z.string().max(2000).refine(validImage);
const date=z.string().refine(s=>!s||(/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s),'Fecha no válida.');
export const mediaSchema=z.object({
 id:z.string().regex(/^(kitsu-\d+|local-[\w-]+)$/),title:z.string().trim().min(1).max(300),
 original:z.string().max(300).default(''),english:z.string().max(300).default(''),
 synopsis:z.string().max(20000).default(''),poster:image.default(''),banner:image.default(''),
 genres:z.array(z.string().max(100)).max(40).default([]),format:z.string().max(40).default(''),
 year:z.number().int().nullable().default(null),episodes:z.number().int().min(0).max(100000).nullable().default(null),
 minutes:z.number().min(0).max(10000).nullable().default(null),score:z.number().min(0).max(10).nullable().default(null),
 airing:z.string().max(40).default(''),nextRelease:z.string().nullable().default(null),
});
export const personalSchema=z.object({
 status:z.enum(states).default('Pendiente'),watched:z.number().int().min(0).max(100000).default(0),
 rating:z.number().min(0).max(10).multipleOf(.5).nullable().default(null),
 favorite:z.boolean().default(false),review:z.string().max(12000).default(''),
 reviewTitle:z.string().max(160).default(''),spoiler:z.boolean().default(false),
 notes:z.string().max(12000).default(''),started:date.default(''),
 finished:date.default(''),rewatches:z.number().int().min(0).max(1000).default(0),
 tags:z.array(z.string().trim().min(1).max(50)).max(30).default([]),
 group:z.string().trim().max(160).default(''),
 seriesId:z.string().max(100).default(''),seasonOrder:z.number().int().min(0).max(10000).default(0),
 seasonKind:z.enum(['season','movie','special']).default('season'),
 // Zod 4: an enum-keyed z.record requires every key; ratings by aspect are optional.
 aspects:z.partialRecord(z.enum(['Historia','Personajes','Animación','Música','Emoción','Disfrute']),z.number().min(0).max(10).multipleOf(.5)).default({}),
}).superRefine((p,c)=>{if(p.started&&p.finished&&p.finished<p.started)c.addIssue({code:'custom',message:'La fecha final no puede preceder a la inicial.'});});
export function completedProgress(media:{episodes:number|null},personal:z.infer<typeof personalSchema>){
 return personal.status==='Completado'&&media.episodes!==null?{...personal,watched:media.episodes}:personal;
}
export const saveSchema=z.object({media:mediaSchema,personal:personalSchema,revision:z.number().int().nonnegative()}).transform(x=>({...x,personal:completedProgress(x.media,x.personal)})).superRefine((x,c)=>{
 if(x.media.episodes!==null&&x.personal.watched>x.media.episodes)c.addIssue({code:'custom',message:'Los episodios vistos superan el total.'});
});
export type Media=z.infer<typeof mediaSchema>;
export type Personal=z.infer<typeof personalSchema>;
export type LibraryItem={media:Media;personal:Personal;revision:number;added:string;updated:string};
export const shelfSchema=z.object({
 id:z.string().uuid(),kind:z.enum(['collection','ranking']),title:z.string().trim().min(1).max(100),
 description:z.string().max(3000).default(''),items:z.array(z.object({
 id:z.string().max(100),name:z.string().trim().min(1).max(300),image:image.default(''),description:z.string().max(1000).default(''),
 })).max(500),
});
export type Shelf=z.infer<typeof shelfSchema>;
export const prefsSchema=z.object({
 name:z.string().trim().min(1).max(80).default('Otaku'),bio:z.string().max(3000).default(''),
 avatar:image.default(''),banner:image.default(''),theme:z.enum(['dark','light']).default('dark'),
 accent:z.enum(['violet','red','blue']).default('violet'),motion:z.boolean().default(true),
 density:z.enum(['comfortable','compact']).default('comfortable'),language:z.enum(['default','english','japanese']).default('default'),
 view:z.enum(['grid','list']).default('grid'),
 groupSeasons:z.boolean().default(true),librarySort:z.enum(['added','title','rating']).default('added'),
});
export type Prefs=z.infer<typeof prefsSchema>;
export const characterSchema=z.object({id:z.string().regex(/^[\w-]{1,100}$/),name:z.string().min(1).max(300),image:image,description:z.string().max(12000).default(''),anime:z.string().max(300).default('')});
export type Character=z.infer<typeof characterSchema>;
export type Activity={id:string;title:string;date:string;delta:number;status:string};
export const seriesSchema=z.object({id:mediaSchema.shape.id,title:z.string().trim().min(1).max(300),poster:image.default(''),synopsis:z.string().max(20000).default(''),revision:z.number().int().positive()});
export type Series=z.infer<typeof seriesSchema>;
export type Archive={library:LibraryItem[];series?:Series[];shelves:Shelf[];characters:Character[];prefs:Prefs;activity:Activity[]};
export const emptyArchive:Archive={library:[],shelves:[],characters:[],prefs:prefsSchema.parse({}),activity:[]};
export function title(m:Media,language:Prefs['language']='default'){return (language==='english'?m.english:language==='japanese'?m.original:m.title)||m.title;}
export function seriesSummary(items:LibraryItem[],series:Series[]=[]){
 const summary=groupSummary(items),s=series.find(s=>s.id===items[0].personal.seriesId);
 return s?{...summary,media:{...summary.media,title:s.title,english:s.title,original:s.title,poster:s.poster,synopsis:s.synopsis}}:summary;
}
export function stats(items:LibraryItem[]){
 const rated=items.filter(x=>x.personal.rating!==null);
 return {completed:items.filter(x=>x.personal.status==='Completado').length,
 watching:items.filter(x=>['Viendo','Reviendo'].includes(x.personal.status)).length,
 episodes:items.reduce((n,x)=>n+x.personal.watched,0),
 hours:items.reduce((n,x)=>n+x.personal.watched*(x.media.minutes??24),0)/60,
 average:rated.length?rated.reduce((n,x)=>n+x.personal.rating!,0)/rated.length:null};
}
export function groups(items:LibraryItem[]){
 const map=new Map<string,LibraryItem[]>();
 for(const item of items){const key=item.personal.seriesId|| (item.personal.group?`group:${item.personal.group.toLocaleLowerCase('es')}`:item.media.id);map.set(key,[...(map.get(key)||[]),item]);}
 return [...map.values()];
}
/** One visual record; individual seasons remain the only persisted progress records. */
export function groupSummary(items:LibraryItem[]):LibraryItem{
 const ordered=[...items].sort((a,b)=>(a.media.year??9999)-(b.media.year??9999)||a.media.title.localeCompare(b.media.title,'es',{numeric:true})||a.media.id.localeCompare(b.media.id));
 const first=ordered[0];
 if(items.length===1)return first;
 const status:Personal['status']=items.every(x=>x.personal.status==='Completado')?'Completado':
 items.some(x=>x.personal.status==='Reviendo')?'Reviendo':
 items.some(x=>x.personal.status==='Viendo')?'Viendo':
 items.every(x=>x.personal.status==='Pendiente')?'Pendiente':
 items.every(x=>x.personal.status==='Abandonado')?'Abandonado':'En pausa';
 return {...first,media:{...first.media,title:first.personal.group||first.media.title,english:'',original:'',
 episodes:items.some(x=>x.media.episodes===null)?null:items.reduce((n,x)=>n+x.media.episodes!,0)},
 personal:{...first.personal,status,watched:items.reduce((n,x)=>n+x.personal.watched,0),rating:null,favorite:items.some(x=>x.personal.favorite)}};
}
