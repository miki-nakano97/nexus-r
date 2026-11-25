import {env} from 'cloudflare:workers';
import {groups,seriesSchema,type Archive} from './model';

export async function ensureSeries(user:string,a:Archive){
 const db=env.DB!;
 await db.prepare('CREATE TABLE IF NOT EXISTS anime_series(user TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(user,id))').run();
 for(const members of groups(a.library.filter(x=>!x.personal.seriesId))){
  const sorted=[...members].sort((a,b)=>(a.media.year??9999)-(b.media.year??9999)||a.media.title.localeCompare(b.media.title,'es',{numeric:true})||a.media.id.localeCompare(b.media.id));
  const first=sorted[0],s=seriesSchema.parse({id:first.media.id,title:first.personal.group||first.media.title,poster:first.media.poster,synopsis:first.media.synopsis,revision:1});
  await db.batch([db.prepare('INSERT OR IGNORE INTO anime_series VALUES(?,?,?)').bind(user,s.id,JSON.stringify(s)),...sorted.map((x,i)=>db.prepare("UPDATE anime_library SET personal=json_set(personal,'$.seriesId',?,'$.seasonOrder',?,'$.seasonKind',?) WHERE user=? AND id=? AND revision=? AND coalesce(json_extract(personal,'$.seriesId'),'')=''").bind(s.id,i,x.media.format==='movie'?'movie':['special','OVA','ONA'].includes(x.media.format)?'special':'season',user,x.media.id,x.revision))]);
  for(const [i,x] of sorted.entries()){x.personal.seriesId=s.id;x.personal.seasonOrder=i;x.personal.seasonKind=x.media.format==='movie'?'movie':['special','OVA','ONA'].includes(x.media.format)?'special':'season';}
 }
 const rows=await db.prepare('SELECT data FROM anime_series WHERE user=?').bind(user).all<{data:string}>();
 a.series=rows.results.map(x=>seriesSchema.parse(JSON.parse(x.data)));
 return a;
}
