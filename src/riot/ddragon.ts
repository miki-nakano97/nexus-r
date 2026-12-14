// Data Dragon: los recursos públicos de Riot (las imágenes de los iconos de perfil y, de cada
// campeón, su nombre en español y el identificador con el que se piden sus imágenes).
// No necesita clave ni cuenta para el límite de peticiones.

const VERSIONS_URL = 'https://ddragon.leagueoflegends.com/api/versions.json';
const FALLBACK_VERSION = '16.24.1';
const TTL_MS = 6 * 60 * 60 * 1_000;

/** `id` es el identificador de Data Dragon («TahmKench»): con él se piden sus imágenes. */
export type ChampionInfo = { id: string; name: string };

type FetchJson = (url: string) => Promise<unknown>;

const defaultFetch: FetchJson = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`Data Dragon respondió ${response.status}`);
  return response.json();
};

export class DataDragon {
  private readonly fetchJson: FetchJson;
  private readonly now: () => number;
  private version = FALLBACK_VERSION;
  private checkedAt: number | null = null;
  private known: { version: string; champions: Map<number, ChampionInfo> } | null = null;

  constructor(fetchJson: FetchJson = defaultFetch, now: () => number = Date.now) {
    this.fetchJson = fetchJson;
    this.now = now;
  }

  /** Última versión conocida. Si Data Dragon falla, se queda con la anterior. */
  async latestVersion(): Promise<string> {
    if (this.checkedAt !== null && this.now() - this.checkedAt < TTL_MS) return this.version;
    this.checkedAt = this.now();
    try {
      const list = await this.fetchJson(VERSIONS_URL);
      if (Array.isArray(list) && typeof list[0] === 'string' && /^\d+\.\d+\.\d+$/.test(list[0])) this.version = list[0];
    } catch {
      // Se usa la versión anterior; las imágenes de iconos antiguos no cambian.
    }
    return this.version;
  }

  /**
   * Cada campeón por su clave numérica (la que usa la maestría). Si Data Dragon falla,
   * devuelve lo último que se supo (o nada: quien lo pinta pone un texto de reserva).
   */
  async champions(): Promise<Map<number, ChampionInfo>> {
    const version = await this.latestVersion();
    if (this.known?.version === version) return this.known.champions;
    try {
      const body = (await this.fetchJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/es_ES/champion.json`)) as { data?: Record<string, { id?: unknown; key?: unknown; name?: unknown }> } | null;
      const champions = new Map<number, ChampionInfo>();
      for (const [entry, champion] of Object.entries(body?.data ?? {})) {
        const key = Number(champion.key);
        if (Number.isInteger(key) && typeof champion.name === 'string') champions.set(key, { id: typeof champion.id === 'string' ? champion.id : entry, name: champion.name });
      }
      if (champions.size) this.known = { version, champions };
    } catch {
      // Se usa lo anterior.
    }
    return this.known?.champions ?? new Map();
  }

  /** Solo los nombres. */
  async championNames(): Promise<Map<number, string>> {
    return new Map([...(await this.champions()).entries()].map(([key, champion]) => [key, champion.name]));
  }

  async profileIconUrl(iconId: number): Promise<string> {
    return `https://ddragon.leagueoflegends.com/cdn/${await this.latestVersion()}/img/profileicon/${iconId}.png`;
  }
}
