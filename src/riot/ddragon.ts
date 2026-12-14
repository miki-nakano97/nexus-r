// Data Dragon: los recursos públicos de Riot (las imágenes de los iconos de perfil y los
// nombres de los campeones en español).
// No necesita clave ni cuenta para el límite de peticiones.

const VERSIONS_URL = 'https://ddragon.leagueoflegends.com/api/versions.json';
const FALLBACK_VERSION = '16.24.1';
const TTL_MS = 6 * 60 * 60 * 1_000;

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
  private champions: { version: string; names: Map<number, string> } | null = null;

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
   * Nombre de cada campeón por su clave numérica (la que usa la maestría). Si Data Dragon
   * falla, devuelve lo último que se supo (o nada: quien lo pinta pone un texto de reserva).
   */
  async championNames(): Promise<Map<number, string>> {
    const version = await this.latestVersion();
    if (this.champions?.version === version) return this.champions.names;
    try {
      const body = (await this.fetchJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/es_ES/champion.json`)) as { data?: Record<string, { key?: unknown; name?: unknown }> } | null;
      const names = new Map<number, string>();
      for (const champion of Object.values(body?.data ?? {})) {
        const key = Number(champion.key);
        if (Number.isInteger(key) && typeof champion.name === 'string') names.set(key, champion.name);
      }
      if (names.size) this.champions = { version, names };
    } catch {
      // Se usan los nombres anteriores.
    }
    return this.champions?.names ?? new Map();
  }

  async profileIconUrl(iconId: number): Promise<string> {
    return `https://ddragon.leagueoflegends.com/cdn/${await this.latestVersion()}/img/profileicon/${iconId}.png`;
  }
}
