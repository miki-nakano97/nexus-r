// Regiones de Riot. Cada API se llama en un host distinto:
//  - de plataforma (euw1, na1…): summoner-v4, league-v4, spectator-v5
//  - regional (europe, americas, asia, sea): match-v5
//  - account-v1 solo existe en americas, asia y europe, y cualquiera sirve para cualquier cuenta.

export const PLATFORMS = ['euw1', 'eun1', 'na1', 'br1', 'la1', 'la2', 'kr', 'jp1', 'oc1', 'tr1', 'ru', 'me1', 'sg2', 'tw2', 'vn2'] as const;
export type Platform = (typeof PLATFORMS)[number];
export type Region = 'americas' | 'asia' | 'europe' | 'sea';
export type AccountRegion = Exclude<Region, 'sea'>;

export const PLATFORM_INFO: Record<Platform, { label: string; region: Region }> = {
  euw1: { label: 'EUW · Europa Oeste', region: 'europe' },
  eun1: { label: 'EUNE · Europa Norte y Este', region: 'europe' },
  na1: { label: 'NA · Norteamérica', region: 'americas' },
  br1: { label: 'BR · Brasil', region: 'americas' },
  la1: { label: 'LAN · Latinoamérica Norte', region: 'americas' },
  la2: { label: 'LAS · Latinoamérica Sur', region: 'americas' },
  kr: { label: 'KR · Corea', region: 'asia' },
  jp1: { label: 'JP · Japón', region: 'asia' },
  oc1: { label: 'OCE · Oceanía', region: 'sea' },
  tr1: { label: 'TR · Turquía', region: 'europe' },
  ru: { label: 'RU · Rusia', region: 'europe' },
  me1: { label: 'ME · Oriente Medio', region: 'europe' },
  sg2: { label: 'SG · Singapur', region: 'sea' },
  tw2: { label: 'TW · Taiwán', region: 'sea' },
  vn2: { label: 'VN · Vietnam', region: 'sea' },
};

export const isPlatform = (value: unknown): value is Platform => typeof value === 'string' && (PLATFORMS as readonly string[]).includes(value);

export const regionOf = (platform: Platform): Region => PLATFORM_INFO[platform].region;

export function accountRegionOf(platform: Platform): AccountRegion {
  const region = regionOf(platform);
  return region === 'sea' ? 'asia' : region;
}

/** Etiqueta corta para mostrar: «EUW», «LAN»… */
export const platformShort = (platform: Platform): string => PLATFORM_INFO[platform].label.split(' ')[0]!;

export type RiotId = { gameName: string; tagLine: string };

/**
 * Lee «Nombre#TAG». El nombre puede llevar espacios; el tag va detrás de la última almohadilla.
 * Solo descarta lo que seguro no es un Riot ID; si existe o no lo dice Riot.
 */
export function parseRiotId(text: string): RiotId | null {
  const clean = text.normalize('NFC').trim();
  const hash = clean.lastIndexOf('#');
  if (hash <= 0) return null;
  const gameName = clean.slice(0, hash).trim().replace(/\s+/g, ' ');
  const tagLine = clean.slice(hash + 1).trim();
  if ([...gameName].length < 3 || [...gameName].length > 16) return null;
  if (!/^[\p{L}\p{N}]{2,5}$/u.test(tagLine)) return null;
  return { gameName, tagLine };
}

export const formatRiotId = (id: RiotId): string => `${id.gameName}#${id.tagLine}`;
