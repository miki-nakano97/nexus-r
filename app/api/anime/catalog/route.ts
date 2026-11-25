import {authorize,failure} from '../../../lib/server';
import {catalog,characters} from '../../../anime/provider';
export async function GET(req:Request){
 try{await authorize(req);const p=new URL(req.url).searchParams;
 return Response.json(p.has('characters')?{characters:await characters(p.get('characters')!)}:await catalog(p),{headers:{'Cache-Control':'private,max-age=300'}});
 }catch(e){return failure(e);}
}
