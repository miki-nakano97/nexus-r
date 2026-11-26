import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { authorize, failure, HttpError, readJson } from '../../lib/server';
import { entrySchema } from '../../lib/model';
import {syncAchievements} from '../../lib/steam-achievements';
import {sealKey,openKey} from '../../lib/steam-secret';
import {activityStatement,playtimeGain} from '../../lib/activity-store';

const credentials = z.object({
 key:z.string().trim().regex(/^[A-Fa-f0-9]{32}$/).optional(),
 steamId:z.string().trim().regex(/^\d{17}$/).optional(),
 auto:z.boolean().optional(),
 achievements:z.boolean().optional(),
 force:z.boolean().optional(),
 retryFailed:z.boolean().optional(),
});
const syncing=new Set<string>();
type Connection={steam_id:string;encrypted_key:string;last_sync:string|null;last_attempt:string|null};
async function connection(user:string) {
 const rows=await env.DB!.prepare('SELECT steam_id,encrypted_key,last_sync,last_attempt FROM steam_connections WHERE user=?').bind(user).all<Connection>();
 return rows.results[0];
}
export async function GET(req:Request) {
 try {const user=await authorize(req);const saved=await connection(user);return Response.json({configured:!!saved,storageReady:!!env.NEXUS_SECRET&&/^[a-f0-9]{64}$/i.test(env.NEXUS_SECRET),steamId:saved?.steam_id||null,lastSync:saved?.last_sync||null},{headers:{'Cache-Control':'no-store'}});}
 catch(error){return failure(error);}
}
export async function DELETE(req:Request) {
 try {const user=await authorize(req);if(syncing.has(user))throw new HttpError(409,'Espera a que termine la sincronización.');
 await env.DB!.prepare('DELETE FROM steam_connections WHERE user=?').bind(user).run();
 return Response.json({configured:false},{headers:{'Cache-Control':'no-store'}});}
 catch(error){return failure(error);}
}
const librarySchema = z.object({
  response: z.object({
    game_count: z.number().int().nonnegative().optional(),
    games: z.array(z.object({
      appid: z.number().int().positive(),
      name: z.string().max(160).optional(),
      playtime_forever: z.number().finite().nonnegative().max(600000000).default(0),
    })).max(50000).optional(),
  }),
});

export async function POST(req: Request) {
  let imported = 0;
  let lockUser:string|undefined;
  try {
    const user = await authorize(req);
    const parsed = credentials.safeParse(await readJson(req, 2048));
    if (!parsed.success) throw new HttpError(400, 'Revisa la clave API y el SteamID de 17 cifras.');
    if(syncing.has(user)) throw new HttpError(409,'Ya hay una sincronización de Steam en curso.');
    syncing.add(user);lockUser=user;
    const saved=await connection(user);
    const steamId=parsed.data.steamId||saved?.steam_id;
    if(!steamId||(!parsed.data.key&&!saved))throw new HttpError(428,'Introduce tu clave de Steam una vez para guardar la conexión.');
    if(!parsed.data.key&&saved?.steam_id!==steamId)throw new HttpError(400,'Para cambiar de cuenta, introduce la clave y guarda la nueva conexión.');
    if(parsed.data.achievements){
      if(!saved||parsed.data.key)throw new HttpError(400,'Guarda primero la conexión de Steam.');
      const result=await syncAchievements(user,await openKey(saved.encrypted_key,user,steamId),steamId,parsed.data.force,parsed.data.retryFailed);
      return Response.json(result,{headers:{'Cache-Control':'no-store'}});
    }
    if(parsed.data.auto&&saved?.last_attempt&&Date.now()-Date.parse(saved.last_attempt)<15*60*1000)
      return Response.json({count:0,skipped:true,configured:true,lastSync:saved.last_sync},{headers:{'Cache-Control':'no-store'}});
    const key=parsed.data.key||await openKey(saved!.encrypted_key,user,steamId);
    const encryptedKey=parsed.data.key?await sealKey(key,user,steamId):saved!.encrypted_key;
    if(saved&&!parsed.data.key)await env.DB!.prepare('UPDATE steam_connections SET last_attempt=? WHERE user=?').bind(new Date().toISOString(),user).run();
    const url = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/');
    url.search = new URLSearchParams({ key, steamid: steamId, include_appinfo: '1', include_played_free_games: '1' }).toString();
    let payload: unknown;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (response.status === 429) throw new HttpError(429, 'Steam ha limitado las consultas. Espera unos minutos antes de importar otra vez.');
      if (!response.ok) throw new HttpError(502, 'Steam ha rechazado la consulta. Revisa la clave y vuelve a intentarlo.');
      payload = await response.json();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, 'No se ha podido contactar con Steam. Inténtalo de nuevo en unos minutos.');
    }
    const library = librarySchema.safeParse(payload);
    if (!library.success) throw new HttpError(502, 'Steam ha devuelto una respuesta inesperada. No se ha modificado tu biblioteca.');
    const data = library.data.response;
    if (!data.games && data.game_count !== 0)
      throw new HttpError(422, 'Steam no ha devuelto una biblioteca visible. Comprueba la privacidad de los detalles de juegos.');
    const games = data.games || [];
    if (data.game_count !== undefined && games.length !== data.game_count)
      throw new HttpError(502, 'La biblioteca recibida de Steam está incompleta. Vuelve a intentarlo.');
    if(parsed.data.key)await env.DB!.prepare('INSERT INTO steam_connections (user,steam_id,encrypted_key,last_sync,last_attempt) VALUES (?,?,?,NULL,?) ON CONFLICT(user) DO UPDATE SET steam_id=excluded.steam_id,encrypted_key=excluded.encrypted_key,last_sync=NULL,last_attempt=excluded.last_attempt').bind(user,steamId,encryptedKey,new Date().toISOString()).run();
    if(saved && saved.steam_id!==steamId)await env.DB!.prepare("UPDATE records SET data=json_remove(data,'$.achievements') WHERE user=? AND kind='game' AND json_extract(data,'$.platform')='Steam'").bind(user).run();
    const existing = await env.DB!.prepare('SELECT id,data FROM records WHERE user=? AND kind=?')
      .bind(user, 'game').all<{id:string,data:string}>();
    const savedEntries = new Map(existing.results.map(x => [x.id, entrySchema.parse(JSON.parse(x.data))]));
    const uniqueGames = [...new Map(games.map(game => [game.appid, game])).values()];
    // Validate every entry before the first write.
    const entries = uniqueGames.map(game => {
      const id = 'steam-' + game.appid;
      return entrySchema.parse({
        ...savedEntries.get(id), id, kind: 'game', title: game.name?.trim() || 'Juego ' + game.appid,
        platform: 'Steam', hours: game.playtime_forever / 60, appid: game.appid,
        cover: savedEntries.get(id)?.cover || 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + game.appid + '/library_600x900.jpg',
      });
    });
    // History: only for the same Steam account that produced the previous totals.
    const sameAccount = !!saved && saved.steam_id === steamId;
    const seenAt = new Date().toISOString();
    const playtimeEvents = (entry: typeof entries[number]) => {
      const gain = sameAccount ? playtimeGain(savedEntries.get(entry.id)?.hours, entry.hours) : null;
      return gain === null ? [] : [activityStatement(user, { game: entry.id, title: entry.title, kind: 'playtime', at: seenAt, since: saved?.last_sync || null, delta: gain, total: entry.hours, source: 'steam' })];
    };
    // Only real changes (title, playtime, appid) move a game up in "Últimos registros".
    // Each chunk writes the games and their history together, so a failure cannot lose a playtime gain.
    for (let i = 0; i < entries.length; i += 50) {
      const chunk = entries.slice(i, i + 50);
      await env.DB!.batch([...chunk.flatMap(playtimeEvents), ...chunk.map(entry => env.DB!.prepare("INSERT INTO records (id,user,kind,data,updated) VALUES (?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET data=json_set(records.data,'$.title',json_extract(excluded.data,'$.title'),'$.hours',json_extract(excluded.data,'$.hours'),'$.platform','Steam','$.appid',json_extract(excluded.data,'$.appid'),'$.cover',CASE WHEN COALESCE(json_extract(records.data,'$.cover'),'')='' THEN json_extract(excluded.data,'$.cover') ELSE json_extract(records.data,'$.cover') END),updated=CASE WHEN json_extract(records.data,'$.title') IS NOT json_extract(excluded.data,'$.title') OR json_extract(records.data,'$.hours') IS NOT json_extract(excluded.data,'$.hours') OR json_extract(records.data,'$.appid') IS NOT json_extract(excluded.data,'$.appid') OR json_extract(records.data,'$.platform') IS NOT 'Steam' THEN excluded.updated ELSE records.updated END")
        .bind(entry.id, user, 'game', JSON.stringify(entry), new Date().toISOString()))]);
      imported += chunk.length;
    }
    const lastSync=new Date().toISOString();
    await env.DB!.prepare('UPDATE steam_connections SET last_sync=? WHERE user=?').bind(lastSync,user).run();
    return Response.json({ count: imported, configured:true,lastSync }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (imported) return failure(new HttpError(503, 'Se han importado ' + imported + ' juegos, pero la importación quedó incompleta. Vuelve a importar para continuar sin duplicados.'));
    return failure(error);
  } finally { if(lockUser)syncing.delete(lockUser); }
}

