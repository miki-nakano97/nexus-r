import {authorize,failure,readJson} from '../../../lib/server';
import {archive,mutate} from '../../../anime/repository';
export async function GET(req:Request){try{return Response.json(await archive(await authorize(req)),{headers:{'Cache-Control':'no-store'}});}catch(e){return failure(e);}}
export async function POST(req:Request){try{const user=await authorize(req);return Response.json(await mutate(user,await readJson(req,12000000)),{headers:{'Cache-Control':'no-store'}});}catch(e){return failure(e);}}
