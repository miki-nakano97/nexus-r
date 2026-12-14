declare namespace Cloudflare {
  interface Env {
    NEXUS_SECRET?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** NEXUS-R en internet: "access" (Cloudflare Access), "sites" o sin definir (local). */
    NEXUS_AUTH?: string;
    ACCESS_TEAM?: string;
    ACCESS_AUD?: string;
  }
}

