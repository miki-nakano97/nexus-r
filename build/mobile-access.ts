// Acceso desde el móvil (30/11/2026). NEXUS-R vive en el PC; el móvil entra por Tailscale
// (red privada cifrada entre los dispositivos del usuario) y solo después de emparejarlo con un
// código de un solo uso que el PC enseña como QR. Este PC (loopback) sigue entrando como siempre.
//
// - Peticiones de fuera de este PC: solo desde direcciones de Tailscale (100.64.0.0/10 y
//   fd7a:115c:a1e0::/48) y con la cookie `nexus_movil` de un móvil emparejado. Si no, 403 o la
//   página «Empareja este móvil»; nunca llegan a Vite ni a la aplicación.
// - Móviles emparejados en `.sites-runtime/movil.json`: solo el hash SHA-256 de su secreto.
// - `/__nexus/movil/*` (estado, código, revocar): solo desde este PC, con `Host` local, la
//   cabecera `x-nexus: 1` y, si no es GET, el mismo `Origin`.
// - `/__nexus/bunker/v1/*`: reenvía las dos lecturas de Bunker Diario (127.0.0.1:47913), que
//   el móvil no puede alcanzar. El búnker sigue escuchando solo en loopback.
// - `/__nexus/bot/v1/resumen`: lo mismo para Nexus-R, el bot de Discord (127.0.0.1:47914): su
//   estado y sus recuentos, de solo lectura y sin datos de jugadores.
// - Solo el programa (14/12/2026): con la marca `.sites-runtime/solo-programa`, este PC tampoco
//   entra «como siempre». Solo pasa quien trae la cookie `nexus_programa` con la clave de
//   `.sites-runtime/programa.clave`, que el servidor crea en cada arranque y que pone la ventana
//   del programa NEXUS-R (programa/NexusR.cs). Un navegador recibe un 403 con una explicación.
//   Sin clave solo responden `/api/health` y `/__nexus/programa/estado` (para el lanzador).
// - `/__nexus/rutina/v1/*` (15/12/2026): la Rutina, es decir, el observador que vive en el programa
//   (programa/Observador.cs): qué se ha hecho en el PC, con capturas de pantalla. Solo desde este PC
//   (un móvil emparejado recibe 403), con la clave que el programa deja en `.sites-runtime/rutina.json`
//   y que añade el servidor; escribir (ajustes, pausa, borrar, leer) exige `x-nexus: 1` y el mismo `Origin`.
import { assistant } from "./assistant";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { request as httpRequest } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, resolve } from "node:path";
import type { Plugin } from "vite";

export const COOKIE = "nexus_movil";
export const PROGRAM_COOKIE = "nexus_programa";
export const PROGRAM_MARK = "solo-programa";
export const PROGRAM_KEY_FILE = "programa.clave";
export const CODE_TTL = 5 * 60_000;
export const MAX_DEVICES = 8;
const MAX_FAILURES = 20;
const SEEN_EVERY = 10 * 60_000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 símbolos, sin 0/O ni 1/I
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

export type Device = { id: string; name: string; hash: string; created: string; lastSeen: string | null };
export type PublicDevice = Omit<Device, "hash">;
type Next = (error?: unknown) => void;
type Req = IncomingMessage & { nexusDevice?: string };

export function normalizeAddress(address?: string | null) {
  const a = (address ?? "").toLowerCase();
  return a.startsWith("::ffff:") && a.includes(".") ? a.slice(7) : a;
}
export function isLoopback(address?: string | null) {
  const a = normalizeAddress(address);
  return a === "::1" || /^127\.\d+\.\d+\.\d+$/.test(a);
}
export function isTailscale(address?: string | null) {
  const a = normalizeAddress(address);
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (v4) return Number(v4[1]) === 100 && Number(v4[2]) >= 64 && Number(v4[2]) <= 127;
  return a.startsWith("fd7a:115c:a1e0:");
}

/** IPv4 de Tailscale de este PC (prefiere la interfaz llamada Tailscale), o null. */
export function tailscaleAddress(interfaces = networkInterfaces()) {
  let any: string | null = null;
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list ?? []) {
      if (info.family !== "IPv4" || !isTailscale(info.address)) continue;
      if (/tailscale/i.test(name)) return info.address;
      any ??= info.address;
    }
  }
  return any;
}

export function normalizeCode(value: string | null | undefined) {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

export function deviceName(userAgent: string | undefined, at: Date) {
  const ua = userAgent ?? "";
  const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android" : /Mobile/.test(ua) ? "Móvil" : "Navegador";
  const day = `${at.getDate()}/${at.getMonth() + 1}/${at.getFullYear()}`;
  return `${kind} · emparejado el ${day}`;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
function sameHex(a: string, b: string) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
function validDevice(d: unknown): d is Device {
  const o = d as Device;
  return !!o && typeof o.id === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(o.id)
    && typeof o.hash === "string" && /^[0-9a-f]{64}$/.test(o.hash)
    && typeof o.name === "string" && typeof o.created === "string";
}

/** Móviles emparejados (archivo) y códigos pendientes (memoria: un reinicio los anula). */
export class DeviceStore {
  private codes = new Map<string, number>();
  private failures = 0;
  constructor(readonly file: string, private now: () => number = Date.now) {}

  read(): Device[] {
    try {
      const data = JSON.parse(readFileSync(this.file, "utf8"));
      return Array.isArray(data?.devices) ? data.devices.filter(validDevice) : [];
    } catch { return []; }
  }
  private write(devices: Device[]) {
    mkdirSync(dirname(this.file), { recursive: true });
    const temp = this.file + ".tmp";
    writeFileSync(temp, JSON.stringify({ version: 1, devices }, null, 1));
    renameSync(temp, this.file);
  }
  list(): PublicDevice[] {
    return this.read().map(({ id, name, created, lastSeen }) => ({ id, name, created, lastSeen }));
  }
  private prune() {
    const t = this.now();
    for (const [code, expires] of this.codes) if (expires <= t) this.codes.delete(code);
  }
  newCode() {
    this.prune();
    let code = "";
    for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    const expires = this.now() + CODE_TTL;
    this.codes.set(code, expires);
    return { code, expires };
  }
  pending() { this.prune(); return this.codes.size; }
  /** Un código válido se gasta al usarlo. Demasiados fallos anulan todos los pendientes. */
  redeem(raw: string, userAgent?: string): { cookie: string; device: PublicDevice } | "invalid" | "full" {
    this.prune();
    const code = normalizeCode(raw);
    if (!code || !this.codes.has(code)) {
      if (++this.failures >= MAX_FAILURES) { this.codes.clear(); this.failures = 0; }
      return "invalid";
    }
    const devices = this.read();
    if (devices.length >= MAX_DEVICES) return "full";
    this.codes.delete(code);
    this.failures = 0;
    const at = new Date(this.now());
    const id = randomBytes(9).toString("base64url"), secret = randomBytes(32).toString("base64url");
    const device: Device = { id, name: deviceName(userAgent, at), hash: sha256(secret), created: at.toISOString(), lastSeen: at.toISOString() };
    this.write([...devices, device]);
    const { hash: _hash, ...shown } = device;
    return { cookie: `${id}.${secret}`, device: shown };
  }
  check(value: string | null | undefined): Device | null {
    const match = /^([A-Za-z0-9_-]{8,40})\.([A-Za-z0-9_-]{20,100})$/.exec(value ?? "");
    if (!match) return null;
    const devices = this.read();
    const device = devices.find(d => d.id === match[1]);
    if (!device || !sameHex(device.hash, sha256(match[2]))) return null;
    const t = this.now();
    if (!device.lastSeen || t - Date.parse(device.lastSeen) > SEEN_EVERY) {
      device.lastSeen = new Date(t).toISOString();
      try { this.write(devices); } catch { /* solo es la fecha de última visita */ }
    }
    return device;
  }
  revoke(id: string) {
    const devices = this.read();
    const kept = devices.filter(d => d.id !== id);
    if (kept.length === devices.length) return false;
    this.write(kept);
    return true;
  }
}

export function readCookie(header: string | undefined, name = COOKIE) {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}
function withoutCookie(request: IncomingMessage, name = COOKIE) {
  const header = request.headers.cookie;
  if (!header) return;
  const kept = header.split(";").map(c => c.trim()).filter(c => c && !c.startsWith(name + "="));
  if (kept.length) request.headers.cookie = kept.join("; ");
  else delete request.headers.cookie;
  for (let i = request.rawHeaders.length - 2; i >= 0; i -= 2) {
    if (request.rawHeaders[i]?.toLowerCase() !== "cookie") continue;
    // Nunca se acorta rawHeaders: Node recorre sus cabeceras con la cuenta original (headersDistinct) y un
    // hueco rompe a vinext con «reading 'toLowerCase'». Sin cookies que conservar, la cabecera queda vacía.
    request.rawHeaders[i + 1] = kept.join("; ");
  }
}

/**
 * El bloqueo «solo el programa». La marca se mira como mucho cada 2 s, así que ponerla o quitarla
 * (scripts/instalar-programa.ps1) surte efecto sin reiniciar. La clave vive en memoria y en un
 * archivo que solo leen el programa y el lanzador; es nueva en cada arranque del servidor.
 */
export class ProgramLock {
  private checked = -Infinity;
  private key: string | null = null;
  private active = false;
  private problem: string | null = null;
  constructor(private readonly dir: string, private readonly now: () => number = Date.now) {}

  /** La clave que hay que traer, o null si el bloqueo está quitado. */
  current(): string | null {
    const t = this.now();
    if (t - this.checked < 2000) return this.active ? this.key : null;
    this.checked = t;
    this.active = existsSync(resolve(this.dir, PROGRAM_MARK));
    if (!this.active) return null;
    if (!this.key) this.key = randomBytes(32).toString("base64url");
    const file = resolve(this.dir, PROGRAM_KEY_FILE);
    try {
      let saved = "";
      try { saved = readFileSync(file, "utf8").trim(); } catch { /* todavía no existe */ }
      if (saved !== this.key) writeFileSync(file, this.key, { mode: 0o600 });
      this.problem = null;
    } catch (error) {
      // Sin archivo el programa no puede leer la clave: el bloqueo sigue (nadie entra) y se avisa.
      this.problem = error instanceof Error ? error.message : String(error);
    }
    return this.key;
  }
  status() {
    const key = this.current();
    return { programa: true, bloqueo: key !== null, ...(this.problem ? { error: "No se pudo guardar la clave del programa: " + this.problem } : {}) };
  }
  /** Si la petición trae la clave. Comparación en tiempo constante. */
  allows(cookieHeader: string | undefined) {
    const key = this.current();
    if (key === null) return true;
    const given = readCookie(cookieHeader, PROGRAM_COOKIE);
    return Boolean(given) && sameHex(sha256(given!), sha256(key));
  }
}

/** Lo que ve un navegador de este PC con el bloqueo puesto. */
export function programOnlyPage() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0c0c0f"><title>NEXUS-R · Solo desde su programa</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0f;color:#f2eef0;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;padding:16px;box-sizing:border-box}
main{max-width:460px;width:100%;border:1px solid #2a262b;border-top:3px solid #ff263f;background:#131216;padding:24px}
h1{font-size:28px;line-height:1.1;margin:0 0 12px}h1 b{color:#ff263f}p{color:#c9c4cc;margin:0 0 14px}code{font:13px ui-monospace,Consolas,monospace;color:#f2eef0;background:#0c0c0f;padding:2px 5px}
</style></head><body><main><h1>NEXUS<b>-R</b></h1><p><b>NEXUS-R solo se abre desde su programa.</b></p><p>Ábrelo con el icono NEXUS-R del escritorio. Desde un navegador no se puede entrar: tu archivo no se enseña a ninguna otra aplicación de este PC.</p><p>Para volver a permitir el navegador: <code>scripts\\instalar-programa.ps1 -SinBloqueo</code>.</p></main></body></html>`;
}

/** Si la petición viene de un móvil emparejado (la marca el portero, nunca una cabecera). */
export const isPairedRequest = (request: IncomingMessage) => Boolean((request as Req).nexusDevice);

function hostName(request: IncomingMessage) {
  try { return new URL(`http://${request.headers.host ?? ""}`).hostname.replace(/^\[|\]$/g, "").toLowerCase(); }
  catch { return ""; }
}

function send(response: ServerResponse, status: number, body: string, type: string) {
  response.statusCode = status;
  response.setHeader("Content-Type", type);
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(body);
}
const json = (response: ServerResponse, status: number, data: unknown) =>
  send(response, status, JSON.stringify(data), "application/json; charset=utf-8");

export function pairingPage(state: "unpaired" | "invalid" | "full") {
  const message = state === "invalid"
    ? "Ese código no vale o ha caducado (duran 5 minutos y sirven una vez). Pide otro en el PC."
    : state === "full" ? `Ya hay ${MAX_DEVICES} móviles emparejados. Quita alguno desde el PC y vuelve a intentarlo.`
    : "Este móvil todavía no está emparejado con tu NEXUS.";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0c0c0f"><title>NEXUS-R · Empareja este móvil</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0f;color:#f2eef0;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;padding:16px;box-sizing:border-box}
main{max-width:420px;width:100%;border:1px solid #2a262b;border-top:3px solid #ff263f;background:#131216;padding:24px}
h1{font-size:28px;line-height:1.1;margin:0 0 12px}h1 b{color:#ff263f}p{color:#c9c4cc;margin:0 0 14px}p.alert{color:#ff8f9c}
ol{color:#c9c4cc;padding-left:20px;margin:0 0 18px}label{display:block;font-size:12px;letter-spacing:1px;color:#9d97a0;margin-bottom:6px}
input{width:100%;box-sizing:border-box;font:600 24px ui-monospace,Consolas,monospace;letter-spacing:4px;text-transform:uppercase;background:#0c0c0f;color:#fff;border:1px solid #3a353b;padding:12px}
button{margin-top:12px;width:100%;min-height:48px;border:0;background:#ff263f;color:#fff;font:700 16px system-ui,sans-serif;letter-spacing:1px}
</style></head><body><main><h1>NEXUS<b>-R</b></h1><p${state === "unpaired" ? "" : ' class="alert" role="alert"'}>${message}</p>
<ol><li>En el PC, abre NEXUS → <b>Conexiones</b> → <b>Móvil</b>.</li><li>Pulsa «Emparejar un móvil» y escanea el QR con la cámara, o escribe aquí el código.</li></ol>
<form method="get" action="/__nexus/movil/emparejar"><label for="c">CÓDIGO DEL PC</label><input id="c" name="c" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="9" placeholder="ABCD-EFGH" required><button>EMPAREJAR</button></form></main></body></html>`;
}

const BUNKER_PATH = /^\/__nexus\/bunker(\/v1\/(?:resumen|foto\/[A-Za-z0-9%._~-]{1,200}))$/;

/** Ruta de Bunker Diario para una ruta del proxy, o null si no es una de las dos lecturas. */
export function bunkerTarget(pathname: string) {
  const match = BUNKER_PATH.exec(pathname);
  if (!match) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(match[1]); } catch { return null; }
  if (decoded.includes("..") || decoded.includes("\\") || decoded.split("/").length > 4) return null;
  return match[1];
}

/** La única lectura del bot de Discord que se reenvía. */
export function botTarget(pathname: string) {
  return pathname === "/__nexus/bot/v1/resumen" ? "/v1/resumen" : null;
}

export const proxyBot = (path: string, response: ServerResponse, port = 47914) => proxyBunker(path, response, port, "Nexus-R (el bot de Discord)");

export function proxyBunker(path: string, response: ServerResponse, port = 47913, name = "Bunker Diario") {
  const fail = () => {
    if (!response.headersSent) json(response, 503, { error: name + " no responde." });
    else response.destroy();
  };
  const upstream = httpRequest({ host: "127.0.0.1", port, path, method: "GET", timeout: 4000, headers: { host: `127.0.0.1:${port}` } }, answer => {
    response.statusCode = answer.statusCode ?? 502;
    const type = answer.headers["content-type"];
    if (type) response.setHeader("Content-Type", type);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    answer.pipe(response);
    answer.on("error", fail);
  });
  upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
  upstream.on("error", fail);
  upstream.end();
}

// ---------- la Rutina: el observador del programa NEXUS-R (programa/Observador.cs) ----------
const ROUTINE_READS = new Set(["estado", "dia", "dias", "captura", "texto", "icono"]);
const ROUTINE_WRITES = new Set(["ajustes", "pausa", "borrar", "leer"]);
export const ROUTINE_FILE = "rutina.json";
const ROUTINE_BODY = 64 * 1024;

/** Ruta del observador para una ruta del proxy y su método, o null si no es una de las suyas. */
export function routineTarget(pathname: string, method: string | undefined, search = "") {
  const match = /^\/__nexus\/rutina\/v1\/([a-z]+)$/.exec(pathname);
  if (!match) return null;
  const allowed = method === "GET" ? ROUTINE_READS : method === "POST" ? ROUTINE_WRITES : null;
  if (!allowed?.has(match[1])) return null;
  if (search.length > 300 || !/^(\?[A-Za-z0-9=&%._~+-]*)?$/.test(search)) return null;
  return `/v1/${match[1]}${method === "GET" ? search : ""}`;
}

/** Puerto y clave que el programa deja al arrancar su observador; null si no está encendido. */
export function readRoutineRuntime(dir: string): { port: number; key: string } | null {
  try {
    const saved = JSON.parse(readFileSync(resolve(dir, ROUTINE_FILE), "utf8").replace(/^﻿/, "")) as { puerto?: unknown; clave?: unknown };
    const port = Number(saved.puerto), key = typeof saved.clave === "string" ? saved.clave : "";
    return Number.isInteger(port) && port >= 1024 && port <= 65535 && /^[A-Za-z0-9_-]{20,100}$/.test(key) ? { port, key } : null;
  } catch { return null; }
}

/**
 * Reenvía una petición al observador. La clave la pone el servidor: la página nunca la ve. Solo
 * se llega aquí desde este PC (el portero lo comprueba antes); escribir exige además `x-nexus: 1`,
 * el mismo `Origin` y JSON. Las capturas no se guardan en ninguna caché.
 */
export function proxyRoutine(request: IncomingMessage, response: ServerResponse, target: string, runtime: { port: number; key: string } | null) {
  if (!runtime) return json(response, 503, { error: "El observador no está encendido: abre NEXUS-R desde su programa.", programa: false });
  const fail = () => {
    if (!response.headersSent) json(response, 503, { error: "El observador de NEXUS-R no responde.", programa: false });
    else response.destroy();
  };
  const forward = (body: Buffer | null) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${runtime.port}`, authorization: `Bearer ${runtime.key}` };
    if (body) { headers["content-type"] = "application/json"; headers["content-length"] = String(body.length); }
    const upstream = httpRequest({ host: "127.0.0.1", port: runtime.port, path: target, method: body ? "POST" : "GET", timeout: 20_000, headers }, answer => {
      response.statusCode = answer.statusCode ?? 502;
      const type = answer.headers["content-type"];
      if (type) response.setHeader("Content-Type", type);
      response.setHeader("Cache-Control", "private, no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      answer.pipe(response);
      answer.on("error", fail);
    });
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", fail);
    upstream.end(body ?? undefined);
  };
  if (request.method !== "POST") return forward(null);
  if (Number(request.headers["content-length"] ?? 0) > ROUTINE_BODY) return json(response, 413, { error: "Demasiado grande." });
  const chunks: Buffer[] = [];
  let size = 0, rejected = false;
  request.on("data", (chunk: Buffer) => {
    if (rejected) return;
    size += chunk.length;
    if (size > ROUTINE_BODY) { rejected = true; json(response, 413, { error: "Demasiado grande." }); return; }
    chunks.push(chunk);
  });
  request.on("error", fail);
  request.on("end", () => {
    if (rejected) return;
    const body = Buffer.concat(chunks);
    try { if (body.length) JSON.parse(body.toString("utf8")); }
    catch { return json(response, 400, { error: "JSON no válido." }); }
    forward(body.length ? body : Buffer.from("{}"));
  });
}

export type GateOptions = {
  store: DeviceStore;
  /** La Rutina (el observador del programa). Sin ella, esas rutas no existen. */
  routine?: (request: IncomingMessage, response: ServerResponse, target: string) => void;
  /** Dirección y puerto en los que escucha el servidor (para saber si el móvil puede llegar). */
  address: () => { host: string; port: number } | null;
  tailscale?: () => string | null;
  bunker?: (path: string, response: ServerResponse) => void;
  bot?: (path: string, response: ServerResponse) => void;
  /** El bloqueo «solo el programa». Sin él, este PC entra como siempre. */
  lock?: ProgramLock;
};

/** El portero: va antes que Vite, vinext y el simulador de inicio de sesión. */
export function createGate({ store, address, tailscale = () => tailscaleAddress(), bunker = proxyBunker, bot = proxyBot, lock, routine }: GateOptions) {
  // La Rutina son capturas de la pantalla de este PC: solo se sirve aquí, a la propia página de NEXUS.
  function watch(request: Req, response: ServerResponse, pathname: string, search: string) {
    const host = request.headers.host ?? "";
    const target = routine && localHosts.has(hostName(request)) ? routineTarget(pathname, request.method, search) : null;
    if (!routine || !target) return json(response, 404, { error: "No existe." });
    const site = request.headers["sec-fetch-site"];
    if (site !== undefined && site !== "same-origin") return json(response, 403, { error: "Solo desde NEXUS en este PC." });
    if (request.method !== "GET" && (request.headers["x-nexus"] !== "1" || request.headers.origin !== `http://${host}`
      || !(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")))
      return json(response, 403, { error: "Solo desde NEXUS en este PC." });
    return routine(request, response, target);
  }

  function reachable() {
    const a = address();
    if (!a) return false;
    return ["0.0.0.0", "::"].includes(a.host) || isTailscale(a.host);
  }

  function manage(request: Req, response: ServerResponse, pathname: string, search: URLSearchParams) {
    const host = request.headers.host ?? "";
    if (!localHosts.has(hostName(request)) || request.headers["x-nexus"] !== "1")
      return json(response, 403, { error: "Solo desde NEXUS en este PC." });
    if (request.method !== "GET" && request.headers.origin !== `http://${host}`)
      return json(response, 403, { error: "Origen no permitido." });
    const ip = tailscale(), port = address()?.port ?? 5173;
    if (pathname === "/__nexus/movil/estado" && request.method === "GET")
      return json(response, 200, { listening: reachable(), tailscale: ip, port, devices: store.list() });
    if (pathname === "/__nexus/movil/codigo" && request.method === "POST") {
      if (!ip) return json(response, 409, { error: "Tailscale no está conectado en este PC." });
      if (!reachable()) return json(response, 409, { error: "El acceso móvil está desactivado. Ejecuta scripts\\activar-movil.ps1." });
      if (store.list().length >= MAX_DEVICES) return json(response, 409, { error: `Ya hay ${MAX_DEVICES} móviles emparejados. Quita alguno.` });
      const { code, expires } = store.newCode();
      return json(response, 200, { code, expires, url: `http://${ip}:${port}/__nexus/movil/emparejar?c=${code}` });
    }
    if (pathname === "/__nexus/movil/revocar" && request.method === "POST")
      return store.revoke(search.get("id") ?? "") ? json(response, 200, { ok: true }) : json(response, 404, { error: "Ese móvil ya no está emparejado." });
    return json(response, 404, { error: "No existe." });
  }

  return function gate(request: Req, response: ServerResponse, next: Next) {
    delete request.nexusDevice;
    let url: URL;
    try { url = new URL(request.url ?? "/", "http://nexus.invalid"); }
    catch { return send(response, 400, "", "text/plain"); }
    const { pathname } = url;
    const remote = request.socket.remoteAddress;

    if (isLoopback(remote)) {
      if (lock) {
        if (pathname === "/__nexus/programa/estado")
          return request.method === "GET" && localHosts.has(hostName(request)) ? json(response, 200, lock.status()) : json(response, 404, { error: "No existe." });
        const open = pathname === "/api/health" && (request.method === "GET" || request.method === "HEAD");
        if (!open && !lock.allows(request.headers.cookie)) {
          const page = (request.headers.accept ?? "").includes("text/html");
          return page ? send(response, 403, programOnlyPage(), "text/html; charset=utf-8")
            : json(response, 403, { error: "NEXUS-R solo se abre desde su programa." });
        }
        withoutCookie(request, PROGRAM_COOKIE);
      }
      if (pathname === "/__nexus/ai") {
        const { headers } = request;
        if (request.method !== "POST" || !localHosts.has(hostName(request)) ||
            headers.origin !== "http://" + headers.host || headers["x-nexus"] !== "1" ||
            headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json" ||
            (headers["sec-fetch-site"] && headers["sec-fetch-site"] !== "same-origin"))
          return json(response, 403, { error: "Solo desde NEXUS en este PC." });
        return assistant(request, response);
      }
      if (pathname.startsWith("/__nexus/movil/")) return manage(request, response, pathname, url.searchParams);
      if (pathname.startsWith("/__nexus/bunker/")) {
        const target = request.method === "GET" && localHosts.has(hostName(request)) ? bunkerTarget(pathname) : null;
        return target ? bunker(target, response) : json(response, 404, { error: "No existe." });
      }
      if (pathname.startsWith("/__nexus/bot/")) {
        const target = request.method === "GET" && localHosts.has(hostName(request)) ? botTarget(pathname) : null;
        return target ? bot(target, response) : json(response, 404, { error: "No existe." });
      }
      if (pathname.startsWith("/__nexus/rutina/")) return watch(request, response, pathname, url.search);
      return next();
    }

    if (!isTailscale(remote))
      return send(response, 403, "NEXUS-R solo acepta este PC y los móviles emparejados por Tailscale.", "text/plain; charset=utf-8");

    if (pathname === "/__nexus/movil/emparejar") {
      if (request.method !== "GET") return send(response, 405, "", "text/plain");
      const code = url.searchParams.get("c");
      if (!code) return send(response, 200, pairingPage("unpaired"), "text/html; charset=utf-8");
      const result = store.redeem(code, request.headers["user-agent"]);
      if (typeof result === "string") return send(response, result === "full" ? 409 : 403, pairingPage(result), "text/html; charset=utf-8");
      response.statusCode = 302;
      response.setHeader("Cache-Control", "private, no-store");
      response.setHeader("Set-Cookie", `${COOKIE}=${result.cookie}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`);
      response.setHeader("Location", "/signin-with-chatgpt?return_to=/");
      return response.end();
    }

    const device = store.check(readCookie(request.headers.cookie));
    if (!device) {
      const page = (request.headers.accept ?? "").includes("text/html");
      return page ? send(response, 401, pairingPage("unpaired"), "text/html; charset=utf-8")
        : json(response, 401, { error: "Este móvil no está emparejado con NEXUS." });
    }
    withoutCookie(request);
    request.nexusDevice = device.id;
    if (pathname.startsWith("/__nexus/movil/")) return json(response, 403, { error: "Los móviles se gestionan desde el PC." });
    if (pathname.startsWith("/__nexus/bunker/")) {
      const target = request.method === "GET" ? bunkerTarget(pathname) : null;
      return target ? bunker(target, response) : json(response, 404, { error: "No existe." });
    }
    if (pathname.startsWith("/__nexus/bot/")) {
      const target = request.method === "GET" ? botTarget(pathname) : null;
      return target ? bot(target, response) : json(response, 404, { error: "No existe." });
    }
    if (pathname === "/__nexus/ai") return json(response, 403, { error: "Solo en el PC." });
    if (pathname.startsWith("/__nexus/rutina/")) return json(response, 403, { error: "La Rutina solo se ve en el PC." });
    return next();
  };
}

/** Plugin de Vite (solo `serve`): instala el portero antes que cualquier otro middleware. */
export function mobile(): Plugin {
  return {
    name: "nexus-mobile",
    apply: "serve",
    enforce: "pre",
    configureServer(server) {
      const store = new DeviceStore(resolve(server.config.root, ".sites-runtime", "movil.json"));
      const lock = new ProgramLock(resolve(server.config.root, ".sites-runtime"));
      lock.current();
      const runtimeDir = resolve(server.config.root, ".sites-runtime");
      const gate = createGate({
        store,
        lock,
        routine: (request, response, target) => proxyRoutine(request, response, target, readRoutineRuntime(runtimeDir)),
        address: () => {
          const a = server.httpServer?.address();
          return a && typeof a === "object" ? { host: a.address, port: a.port } : null;
        },
      });
      server.middlewares.use(gate as never);
    },
  };
}
