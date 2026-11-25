declare namespace Cloudflare {
  interface Env {
    NEXUS_SECRET?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}

