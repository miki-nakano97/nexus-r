// NEXUS-R en internet con «Entrar con Google» (14/12/2026). Modo NEXUS_AUTH=google.
// Cualquiera con una cuenta de Google entra, y cada cuenta es un NEXUS nuevo, vacío y separado de
// los demás: la identidad acaba en las mismas cabeceras `oai-authenticated-*` que lee la aplicación,
// con el mismo id de usuario que el modo Access (`cf_` + hash del email), así que el archivo que se
// sube con `npm run nube:subir-datos -- --email …` es la cuenta de ese email y de nadie más.
//
// Es OpenID Connect con código de autorización, tal como lo documenta Google:
//   1. /signin-with-chatgpt  → a Google, con `state`, `nonce` y PKCE (guardados en una cookie firmada
//      de 10 minutos; sin ella la vuelta no vale).
//   2. /auth/google/callback → se cambia el código por el `id_token` en el servidor (con la clave de
//      cliente), se comprueba su firma (RS256, claves públicas de Google), emisor, audiencia,
//      caducidad, `nonce` y que el email esté verificado.
//   3. Sesión: una cookie `__Host-` firmada con HMAC-SHA256 (SESSION_SECRET), HttpOnly, Secure,
//      SameSite=Lax, 30 días. NEXUS no ve ni guarda contraseñas, y no guarda nada de Google salvo
//      el email y el nombre dentro de esa cookie.
// Claves del Worker: GOOGLE_CLIENT_ID (variable), GOOGLE_CLIENT_SECRET y SESSION_SECRET (secretos).
// Sin las tres responde 503: un despliegue a medias no deja entrar a nadie.
import { b64url as fromB64url, cloudUserId, readCookie, redirect, safeReturn, verifiedPayload, type AuthEnv } from "./cloud-auth";

export const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
export const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";
export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
export const CALLBACK_PATH = "/auth/google/callback";
export const SESSION_COOKIE = "__Host-nexus_sesion";
export const STATE_COOKIE = "__Host-nexus_entrada";
export const SESSION_SECONDS = 30 * 24 * 3600;
const STATE_SECONDS = 600;

export type Session = { t: "s"; u: string; e: string; n: string; exp: number };
type Entry = { t: "e"; s: string; n: string; v: string; r: string; exp: number };
type Opts = { now?: number; fetcher?: typeof fetch; random?: (n: number) => Uint8Array };

const enc = (s: string) => new TextEncoder().encode(s);
export function toB64url(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const hmacKey = (secret: string) => crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

/** `<datos en base64url>.<firma HMAC>`: nadie sin la clave puede fabricarlo ni cambiarlo. */
export async function seal(data: Session | Entry, secret: string) {
  const body = toB64url(enc(JSON.stringify(data)));
  return body + "." + toB64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc(body))));
}
/** Lo contrario: los datos si la firma es buena, es del tipo pedido y no ha caducado; si no, null. */
export async function unseal<T extends Session | Entry>(token: string | null, secret: string, kind: T["t"], now: number): Promise<T | null> {
  const parts = (token ?? "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    // `verify` compara en tiempo constante.
    if (!await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(parts[1]), enc(parts[0]))) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(parts[0]))) as T;
    if (!data || data.t !== kind || typeof data.exp !== "number" || data.exp * 1000 <= now) return null;
    return data;
  } catch { return null; }
}

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export const clearCookie = (name: string) => cookie(name, "", 0);

export async function sessionCookie(who: { email: string; name: string }, secret: string, now: number) {
  const data: Session = { t: "s", u: await cloudUserId(who.email), e: who.email.trim().toLowerCase(), n: who.name.slice(0, 80), exp: Math.floor(now / 1000) + SESSION_SECONDS };
  return cookie(SESSION_COOKIE, await seal(data, secret), SESSION_SECONDS);
}
export async function readSession(cookieHeader: string | null, secret: string, now: number) {
  const s = await unseal<Session>(readCookie(cookieHeader, SESSION_COOKIE), secret, "s", now);
  return s && typeof s.u === "string" && /^cf_[0-9a-f]{32}$/.test(s.u) && typeof s.e === "string" && s.e.includes("@") ? s : null;
}

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const landing = (reason: string, cookies: string[] = []) => redirect("/?entrada=" + reason, cookies);
const returnPath = (value: string | null) => { const p = safeReturn(value); return p.startsWith("/auth/") ? "/" : p; };

/** Paso 1: a Google. Lo que hace falta para comprobar la vuelta viaja en una cookie firmada. */
export async function startSignIn(url: URL, env: AuthEnv, opts: Opts = {}) {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n)));
  const state = toB64url(random(24)), nonce = toB64url(random(24)), verifier = toB64url(random(48));
  const challenge = toB64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc(verifier))));
  const entry: Entry = { t: "e", s: state, n: nonce, v: verifier, r: returnPath(url.searchParams.get("return_to")), exp: Math.floor(now / 1000) + STATE_SECONDS };
  const to = new URL(GOOGLE_AUTH);
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: url.origin + CALLBACK_PATH, response_type: "code",
    scope: "openid email profile", state, nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
  }).toString();
  return redirect(to.toString(), [cookie(STATE_COOKIE, await seal(entry, env.SESSION_SECRET!), STATE_SECONDS)]);
}

export type GoogleClaims = { email: string; name: string; sub: string };
/** Comprueba el `id_token` de Google: firma, emisor, audiencia, caducidad, `nonce` y email verificado. */
export async function verifyGoogleIdToken(token: string, opts: { clientId: string; nonce: string; now: number; fetcher: typeof fetch }): Promise<GoogleClaims | "unverified" | null> {
  const p = await verifiedPayload(token, GOOGLE_CERTS, { now: opts.now, fetcher: opts.fetcher });
  if (!p) return null;
  const sec = Math.floor(opts.now / 1000);
  const aud = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (typeof p.iss !== "string" || !GOOGLE_ISSUERS.includes(p.iss) || !aud.includes(opts.clientId)) return null;
  if (aud.length > 1 && p.azp !== opts.clientId) return null;
  if (typeof p.exp !== "number" || p.exp < sec) return null;
  if (typeof p.iat === "number" && p.iat > sec + 300) return null;
  if (typeof p.nonce !== "string" || !sameText(p.nonce, opts.nonce)) return null;
  if (typeof p.email !== "string" || !/^[^@\s]+@[^@\s]+$/.test(p.email) || typeof p.sub !== "string" || !p.sub) return null;
  if (p.email_verified !== true && p.email_verified !== "true") return "unverified";
  const email = p.email.trim().toLowerCase();
  const name = typeof p.name === "string" && p.name.trim() ? p.name.trim() : typeof p.given_name === "string" ? p.given_name.trim() : "";
  return { email, name, sub: p.sub };
}

type Statement = { bind(...values: unknown[]): Statement; first<T = unknown>(): Promise<T | null>; run(): Promise<unknown> };
type Database = { prepare(sql: string): Statement };
/**
 * Apunta la cuenta (solo su id, cuándo se creó y la última entrada: ni email ni nombre).
 * «full» si es nueva y ya se llegó al tope de cuentas; la cuenta original nunca se queda fuera.
 * Sin la tabla (antes de la migración 0007) entra igual.
 */
export async function registerAccount(db: Database | undefined, user: string, now: number, opts: { max?: number; owner?: string } = {}): Promise<"new" | "known" | "full"> {
  if (!db) return "known";
  const iso = new Date(now).toISOString();
  try {
    const existing = await db.prepare("SELECT user FROM accounts WHERE user=?").bind(user).first();
    if (!existing && opts.max && opts.max > 0 && user !== opts.owner) {
      const count = await db.prepare("SELECT COUNT(*) AS n FROM accounts").first<{ n: number }>();
      if ((count?.n ?? 0) >= opts.max) return "full";
    }
    await db.prepare("INSERT INTO accounts(user,created,last_seen) VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET last_seen=excluded.last_seen").bind(user, iso, iso).run();
    return existing ? "known" : "new";
  } catch (e) {
    if (/no such table/i.test(String((e as Error)?.message || e))) return "known";
    throw e;
  }
}

/** Paso 2: la vuelta de Google. Cualquier cosa rara acaba en la portada con un aviso, sin sesión. */
export async function finishSignIn(request: Request, url: URL, env: AuthEnv & { NEXUS_OWNER?: string }, opts: Opts = {}) {
  const now = opts.now ?? Date.now(), fetcher = opts.fetcher ?? fetch;
  const clear = [clearCookie(STATE_COOKIE)];
  const entry = await unseal<Entry>(readCookie(request.headers.get("cookie"), STATE_COOKIE), env.SESSION_SECRET!, "e", now);
  if (url.searchParams.get("error")) return landing("cancelada", clear);
  const state = url.searchParams.get("state"), code = url.searchParams.get("code");
  if (!entry || !state || !code || !sameText(state, entry.s)) return landing("caducada", clear);

  let idToken: unknown;
  try {
    const r = await fetcher(GOOGLE_TOKEN, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: url.origin + CALLBACK_PATH, grant_type: "authorization_code", code_verifier: entry.v }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return landing("error", clear);
    idToken = (await r.json() as { id_token?: unknown }).id_token;
  } catch { return landing("error", clear); }
  if (typeof idToken !== "string") return landing("error", clear);

  let claims: Awaited<ReturnType<typeof verifyGoogleIdToken>>;
  try { claims = await verifyGoogleIdToken(idToken, { clientId: env.GOOGLE_CLIENT_ID!, nonce: entry.n, now, fetcher }); }
  catch { return landing("error", clear); }
  if (claims === "unverified") return landing("verificar", clear);
  if (!claims) return landing("error", clear);

  try {
    const max = Number(env.NEXUS_MAX_ACCOUNTS || 0);
    const result = await registerAccount(env.DB as Database | undefined, await cloudUserId(claims.email), now, { max: Number.isFinite(max) ? max : 0, owner: env.NEXUS_OWNER });
    if (result === "full") return landing("completo", clear);
  } catch { return landing("error", clear); }
  return redirect(returnPath(entry.r), [await sessionCookie(claims, env.SESSION_SECRET!, now), ...clear]);
}

/** La cabecera Cookie sin las cookies de NEXUS: la aplicación no las necesita ni las ve. */
function withoutOurCookies(header: string | null) {
  return (header ?? "").split(";").map(p => p.trim()).filter(p => p && !p.startsWith(SESSION_COOKIE + "=") && !p.startsWith(STATE_COOKIE + "=")).join("; ");
}

/** `headers` llega ya sin cabeceras de identidad: aquí solo se añaden las de una sesión comprobada. */
export async function googleAuthenticate(request: Request, env: AuthEnv & { NEXUS_OWNER?: string }, headers: Headers, opts: Opts = {}): Promise<Request | Response> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
    return new Response("NEXUS-R: falta configurar el inicio de sesión con Google (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y SESSION_SECRET).", { status: 503 });
  const url = new URL(request.url), now = opts.now ?? Date.now();
  if (url.pathname === "/signout-with-chatgpt") return redirect("/", [clearCookie(SESSION_COOKIE)]);
  const session = await readSession(request.headers.get("cookie"), env.SESSION_SECRET, now);
  if (url.pathname === "/signin-with-chatgpt")
    return session ? redirect(returnPath(url.searchParams.get("return_to"))) : startSignIn(url, env, opts);
  if (url.pathname === CALLBACK_PATH)
    return request.method === "GET" ? finishSignIn(request, url, env, opts) : new Response(null, { status: 405, headers: { Allow: "GET" } });

  const rest = withoutOurCookies(request.headers.get("cookie"));
  if (rest) headers.set("cookie", rest); else headers.delete("cookie");
  if (session) {
    headers.set("oai-authenticated-user-id", session.u);
    headers.set("oai-authenticated-user-email", session.e);
    if (session.n) {
      headers.set("oai-authenticated-user-full-name", encodeURIComponent(session.n));
      headers.set("oai-authenticated-user-full-name-encoding", "percent-encoded-utf-8");
    }
  }
  return new Request(request, { headers });
}
