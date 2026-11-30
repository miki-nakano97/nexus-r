// Copias de seguridad desde el servidor local (30/11/2026); el motor está en scripts/copias.mjs.
// - Cada hora mira si la última copia tiene más de 20 h y, si es así, hace una (en un proceso
//   aparte, para no frenar NEXUS). El lanzador además hace una al arrancar.
// - /__nexus/copias/estado|ahora|carpeta|abrir: solo desde este PC (Host local, `x-nexus: 1` y el
//   mismo Origin si no es GET). A un móvil emparejado le responde 403; en internet no existe.
import { spawn } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { isLoopback } from "./mobile-access";
import { KEEP, defaultFolder, folderFor, listBackups, needsBackup, readStatus, setFolder } from "../scripts/copias.mjs";

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
type Next = (error?: unknown) => void;
type Runner = (root: string, mode: "--auto" | "--ahora") => Promise<{ ok: boolean; output: string }>;

function hostName(request: IncomingMessage) {
  try { return new URL(`http://${request.headers.host ?? ""}`).hostname.replace(/^\[|\]$/g, "").toLowerCase(); }
  catch { return ""; }
}
function json(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  response.end(JSON.stringify(data));
}
function body(request: IncomingMessage, limit = 4000): Promise<string> {
  return new Promise((done, fail) => {
    let text = "";
    request.on("data", chunk => { text += chunk; if (text.length > limit) { fail(new Error("Demasiado largo.")); request.destroy(); } });
    request.on("end", () => done(text));
    request.on("error", fail);
  });
}

// Una sola copia a la vez: un valor resuelto o la promesa en curso de este proceso Node (no del Worker).
let running: Promise<{ ok: boolean; output: string }> | null = null;
export const runBackup: Runner = (root, mode) => {
  if (running) return running;
  running = new Promise(done => {
    const child = spawn(process.execPath, ["scripts/copias.mjs", mode], { cwd: root, windowsHide: true });
    let output = "";
    child.stdout.on("data", d => { output += d; });
    child.stderr.on("data", d => { output += d; });
    child.on("error", e => done({ ok: false, output: String(e) }));
    child.on("close", code => done({ ok: code === 0, output: output.trim() }));
  }).finally(() => { running = null; }) as Promise<{ ok: boolean; output: string }>;
  return running;
};

export function backupState(root: string) {
  const folder = folderFor(root), status = readStatus(root) as { error?: string | null; lastAttempt?: string; lastOk?: string };
  return {
    carpeta: folder, porDefecto: folder === defaultFolder(), conservar: KEEP, enCurso: running !== null,
    copias: listBackups(folder).slice(0, KEEP).map(b => ({ name: b.name, created: b.created, bytes: b.bytes, files: b.files, reason: b.reason, bunker: b.bunker })),
    ultimoError: status.error ?? null, ultimoIntento: status.lastAttempt ?? null,
  };
}

export function createBackupHandler({ root, run = runBackup, open = (folder: string) => { spawn("explorer.exe", [folder], { detached: true, stdio: "ignore", windowsHide: false }).unref(); } }:
  { root: string; run?: Runner; open?: (folder: string) => void }) {
  return async function handler(request: IncomingMessage, response: ServerResponse, next: Next) {
    const path = (request.url ?? "/").split("?")[0];
    if (!path.startsWith("/__nexus/copias/")) return next();
    if (!isLoopback(request.socket.remoteAddress)) return json(response, 403, { error: "Las copias de seguridad se gestionan desde el PC." });
    if (!localHosts.has(hostName(request)) || request.headers["x-nexus"] !== "1") return json(response, 403, { error: "Solo desde NEXUS en este PC." });
    if (request.method !== "GET" && request.headers.origin !== `http://${request.headers.host}`) return json(response, 403, { error: "Origen no permitido." });
    try {
      if (path === "/__nexus/copias/estado" && request.method === "GET") return json(response, 200, backupState(root));
      if (path === "/__nexus/copias/ahora" && request.method === "POST") {
        const r = await run(root, "--ahora");
        if (!r.ok) return json(response, 500, { error: r.output.split("\n").pop() || "No se pudo hacer la copia.", ...backupState(root) });
        return json(response, 200, backupState(root));
      }
      if (path === "/__nexus/copias/carpeta" && request.method === "POST") {
        let carpeta = "";
        try { carpeta = String((JSON.parse(await body(request)) as { carpeta?: unknown }).carpeta ?? ""); } catch { return json(response, 400, { error: "Datos no válidos." }); }
        try { setFolder(root, carpeta); } catch (e) { return json(response, 400, { error: (e as Error).message }); }
        return json(response, 200, backupState(root));
      }
      if (path === "/__nexus/copias/abrir" && request.method === "POST") { open(folderFor(root)); return json(response, 200, { ok: true }); }
      return json(response, 404, { error: "No existe." });
    } catch (e) { return json(response, 500, { error: (e as Error).message }); }
  };
}

export function backups(): Plugin {
  return {
    name: "nexus-backups",
    apply: "serve",
    enforce: "pre",
    configureServer(server) {
      const root = server.config.root;
      const handler = createBackupHandler({ root });
      server.middlewares.use((req, res, next) => { void handler(req, res, next); });
      const check = () => { try { if (needsBackup(folderFor(root))) void runBackup(root, "--auto"); } catch { /* lo intenta la hora siguiente */ } };
      setTimeout(check, 10 * 60_000).unref();
      setInterval(check, 3600_000).unref();
    },
  };
}
