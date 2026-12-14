declare namespace Cloudflare {
  interface Env {
    NEXUS_SECRET?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** NEXUS-R en internet: "google" (Entrar con Google), "access" (Cloudflare Access), "sites" o sin definir (local). */
    NEXUS_AUTH?: string;
    ACCESS_TEAM?: string;
    ACCESS_AUD?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    SESSION_SECRET?: string;
    /** Id (`cf_…`) de la cuenta original: lleva su etiqueta y no se puede borrar desde la web. */
    NEXUS_OWNER?: string;
    /** Tope opcional de cuentas; sin definir no hay tope. */
    NEXUS_MAX_ACCOUNTS?: string;
    /** Megas de archivos subidos por cuenta (por defecto 500). */
    NEXUS_QUOTA_MB?: string;
    /** Email de contacto que enseñan las páginas de privacidad y condiciones. */
    NEXUS_CONTACT?: string;
  }
}

