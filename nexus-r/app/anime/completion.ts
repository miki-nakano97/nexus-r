import {z} from 'zod';
import {mediaSchema,type LibraryItem} from './model';
export const completionSchema=z.object({items:z.array(z.object({
 id:mediaSchema.shape.id,revision:z.number().int().positive(),total:z.number().int().min(0).max(100000).optional(),
})).min(1).max(500)}).refine(x=>new Set(x.items.map(i=>i.id)).size===x.items.length,'No repitas temporadas.');
export type CompletionInput=z.infer<typeof completionSchema>['items'];
export function isComplete(item:LibraryItem){return item.personal.status==='Completado'&&item.media.episodes!==null&&item.personal.watched===item.media.episodes;}
