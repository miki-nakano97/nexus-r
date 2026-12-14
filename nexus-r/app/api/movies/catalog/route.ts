import {authorize,failure} from '../../../lib/server';
import {searchMovies,movieDetail} from '../../../movies/provider';

/** GET ?q=texto busca películas reales; GET ?id=Q123 devuelve la ficha completa. */
export async function GET(req:Request){
 try{
  await authorize(req);
  const p=new URL(req.url).searchParams;
  const body=p.has('id')?{movie:await movieDetail(p.get('id')!)}:{results:await searchMovies(p.get('q')||'')};
  return Response.json(body,{headers:{'Cache-Control':'private,max-age=300'}});
 }catch(e){return failure(e);}
}
