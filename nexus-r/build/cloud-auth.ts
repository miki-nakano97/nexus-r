// NEXUS-R en internet (30/11/2026): Cloudflare Workers + D1 + R2 con Cloudflare Access delante.
// Access pide el email y manda un código de un solo uso; NEXUS nunca ve ni guarda contraseñas.
// Cada petición trae un JWT firmado por Access (`Cf-Access-Jwt-Assertion` o la cookie
// `CF_Authorization`). Aquí se verifica (RS256, emisor, audiencia, caducidad) y se convierte en las
// mismas cabeceras `oai-authenticated-*` que ya lee `app/chatgpt-auth.ts`, así que el resto de la
// aplicación no cambia: cada email es un usuario distinto y todo filtra por `user`.
//
// Modos (variable NEXUS_AUTH del Worker):
// - "google" (14/12/2026): «Entrar con Google», abierto a cualquiera; cada cuenta de Google es un
//   NEXUS nuevo y vacío. Todo en build/google-auth.ts. Sin sus tres claves responde 503.
// - "access": lo anterior. Sin ACCESS_TEAM o ACCESS_AUD responde 503 (nunca abre sin control).
// - "sites": confía en las cabeceras (solo detrás de ChatGPT Sites, que las pone él).
// - sin definir: en localhost confía (simulador local, `npm start`); en cualquier otro host quita
//   las cabeceras, así que un despliegue sin configurar no deja entrar a nadie.

import { googleAuthenticate } from "./google-auth";

export type AccessClaims = { email: string; sub: string; aud: string[]; iss: string; exp: number };
type Jwk = JsonWebKey & { kid?: string };
export type AuthEnv = {
  NEXUS_AUTH?: string; ACCESS_TEAM?: string; ACCESS_AUD?: string;
  GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; SESSION_SECRET?: string; NEXUS_MAX_ACCOUNTS?: string;
  DB?: unknown;
};

export const IDENTITY = ["oai-authenticated-user-id", "oai-authenticated-user-email", "oai-authenticated-user-full-name", "oai-authenticated-user-full-name-encoding"];
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Bunker Diario envía su resumen con su propia clave, sin sesión de navegador (Access lo deja pasar). */
export const BUNKER_SYNC_PATH = "/api/bunker/sync";

export function teamOrigin(team: string) {
  const t = team.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9-]+(\.cloudflareaccess\.com)?$/.test(t)) throw new Error("ACCESS_TEAM no válido");
  return "https://" + (t.endsWith(".cloudflareaccess.com") ? t : t + ".cloudflareaccess.com");
}

export const b64url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
const jsonPart = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s)));

// Solo valores ya resueltos entre peticiones (regla del Worker): nunca una promesa compartida.
const keyCache = new Map<string, { at: number; keys: Jwk[] }>();
export function resetKeyCache() { keyCache.clear(); }

async function signingKeys(certs: string, fetcher: typeof fetch, now: number, force = false) {
  // Un kid desconocido fuerza una recarga, pero como mucho una por minuto (no se puede usar para martillear al emisor).
  const hit = keyCache.get(certs);
  if (hit && now - hit.at < (force ? 60_000 : 3600_000)) return hit.keys;
  const r = await fetcher(certs, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("No se pudieron leer las claves de firma");
  const data = await r.json() as { keys?: Jwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  keyCache.set(certs, { at: now, keys });
  return keys;
}

/**
 * El contenido de un JWT firmado con RS256 por una de las claves publicadas en `certs`, o null.
 * Solo comprueba la firma: emisor, audiencia y caducidad los mira quien llama.
 */
export async function verifiedPayload(token: string, certs: string, opts: { now: number; fetcher: typeof fetch }): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: { alg?: string; kid?: string }, payload: Record<string, unknown>;
  try { header = jsonPart(parts[0]); payload = jsonPart(parts[1]); } catch { return null; }
  if (header.alg !== "RS256" || !header.kid || !payload || typeof payload !== "object") return null;
  let jwk = (await signingKeys(certs, opts.fetcher, opts.now)).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await signingKeys(certs, opts.fetcher, opts.now, true)).find(k => k.kid === header.kid);
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
    return ok ? payload : null;
  } catch { return null; }
}

/** Devuelve las afirmaciones del JWT de Access si es válido para este equipo y esta aplicación. */
export async function verifyAccessJwt(token: string, opts: { team: string; aud: string; now?: number; fetcher?: typeof fetch }): Promise<AccessClaims | null> {
  const now = opts.now ?? Date.now(), fetcher = opts.fetcher ?? fetch;
  const origin = teamOrigin(opts.team);
  const payload = await verifiedPayload(token, origin + "/cdn-cgi/access/certs", { now, fetcher });
  if (!payload) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const sec = Math.floor(now / 1000);
  if (payload.iss !== origin || !aud.includes(opts.aud)) return null;
  if (typeof payload.exp !== "number" || payload.exp < sec) return null;
  if (typeof payload.nbf === "number" && payload.nbf > sec + 60) return null;
  if (typeof payload.email !== "string" || !payload.email.includes("@")) return null;
  return { email: payload.email.trim().toLowerCase(), sub: String(payload.sub ?? ""), aud: aud as string[], iss: origin, exp: payload.exp };
}

/** Id de usuario estable a partir del email, sin caracteres raros (va en las claves de R2). */
export async function cloudUserId(email: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase())));
  return "cf_" + Array.from(bytes.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
}

export function readCookie(header: string | null, name: string) {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
export function safeReturn(value: string | null) {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/";
  try { const u = new URL(value, "http://x"); return u.pathname.startsWith("/signin-with-chatgpt") ? "/" : u.pathname + u.search + u.hash; }
  catch { return "/"; }
}
export const redirect = (to: string, cookies: string[] = []) => {
  const headers = new Headers({ Location: to, "Cache-Control": "private, no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
};

/**
 * Prepara la petición antes de pasarla a la aplicación: o una Request con la identidad verificada
 * (o sin ninguna), o directamente una Response (redirección o error de configuración).
 */
export async function authenticate(request: Request, env: AuthEnv, opts: { dev?: boolean; now?: number; fetcher?: typeof fetch; random?: (n: number) => Uint8Array } = {}): Promise<Request | Response> {
  if (opts.dev) return request; // `vite dev`: el portero y el simulador local ya decidieron
  const url = new URL(request.url);
  const mode = env.NEXUS_AUTH;
  if (mode === "sites") return request;
  const headers = new Headers(request.headers);
  for (const name of IDENTITY) headers.delete(name);
  if (mode === "google") return googleAuthenticate(request, env, headers, opts);
  if (mode !== "access") return LOCAL.has(url.hostname) ? request : new Request(request, { headers });

  if (!env.ACCESS_TEAM || !env.ACCESS_AUD)
    return new Response("NEXUS-R: falta configurar Cloudflare Access (ACCESS_TEAM y ACCESS_AUD).", { status: 503 });
  if (url.pathname === "/signout-with-chatgpt") return redirect("/cdn-cgi/access/logout");
  if (url.pathname === BUNKER_SYNC_PATH) return new Request(request, { headers }); // la ruta comprueba su clave

  const token = request.headers.get("cf-access-jwt-assertion") || readCookie(request.headers.get("cookie"), "CF_Authorization");
  let claims: AccessClaims | null = null;
  if (token) {
    try { claims = await verifyAccessJwt(token, { team: env.ACCESS_TEAM, aud: env.ACCESS_AUD, now: opts.now, fetcher: opts.fetcher }); }
    catch { claims = null; }
  }
  if (url.pathname === "/signin-with-chatgpt") return redirect(claims ? safeReturn(url.searchParams.get("return_to")) : "/");
  if (claims) {
    headers.set("oai-authenticated-user-id", await cloudUserId(claims.email));
    headers.set("oai-authenticated-user-email", claims.email);
  }
  return new Request(request, { headers });
}
