// Imágenes de League of Legends que el bot enseña en sus mensajes. Solo construye direcciones:
// Discord descarga la imagen por su cuenta, el bot no baja ni guarda nada.
//
//  - Data Dragon (ddragon.leagueoflegends.com): el CDN oficial y público de Riot. Arte de los
//    campeones, iconos de perfil y mapas.
//  - Community Dragon (raw.communitydragon.org): proyecto de la comunidad que publica los
//    archivos del cliente del juego. Solo se usa para los emblemas de rango, que Riot no sirve
//    sueltos (los da en un zip). Es un adorno: si deja de responder, el mensaje sale igual, sin
//    emblema. Para quitarlo basta con que `rankEmblemUrl` devuelva null.
//
// Todo es decorativo: ninguna función del bot depende de que una imagen cargue.

const DDRAGON = 'https://ddragon.leagueoflegends.com/cdn';
const CDRAGON_RANKS = 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default';

/**
 * Versión de Data Dragon para el arte que no cambia de un parche a otro (los mapas). Las
 * versiones antiguas se quedan publicadas para siempre, así que no hace falta actualizarla.
 */
export const STATIC_ART_VERSION = '16.24.1';

/** Identificador de Data Dragon de un campeón: solo letras y cifras («TahmKench», «MonkeyKing»). */
const CHAMPION_ID = /^[A-Za-z0-9]{1,40}$/;

/** Ilustración grande del campeón (su aspecto básico), o null si el identificador no es válido. */
export const championSplashUrl = (championId: string): string | null => (CHAMPION_ID.test(championId) ? `${DDRAGON}/img/champion/splash/${championId}_0.jpg` : null);

/** Retrato cuadrado del campeón. */
export const championIconUrl = (championId: string, version: string = STATIC_ART_VERSION): string | null => (CHAMPION_ID.test(championId) ? `${DDRAGON}/${version}/img/champion/${championId}.png` : null);

export type MapKind = 'rift' | 'abyss';
const MAP_FILE: Record<MapKind, string> = { rift: 'map11', abyss: 'map12' };
/** Minimapa de la Grieta del Invocador o del Abismo de los Lamentos. */
export const mapIconUrl = (map: MapKind): string => `${DDRAGON}/${STATIC_ART_VERSION}/img/map/${MAP_FILE[map]}.png`;

export const RANK_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'] as const;
export type RankTier = (typeof RANK_TIERS)[number];
export const isRankTier = (tier: string): tier is RankTier => (RANK_TIERS as readonly string[]).includes(tier);

/** Emblema del rango (o el de «sin clasificar» con `null`). Un rango desconocido no tiene emblema. */
export function rankEmblemUrl(tier: string | null): string | null {
  if (tier === null) return `${CDRAGON_RANKS}/unranked.png`;
  return isRankTier(tier) ? `${CDRAGON_RANKS}/${tier.toLowerCase()}.png` : null;
}
