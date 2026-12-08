// Copias de seguridad automáticas de NEXUS-R (30/11/2026). Cada PC guarda las de su dueño.
//   node scripts/copias.mjs --auto    (la hace si la última tiene más de 20 h: lo usa el lanzador)
//   node scripts/copias.mjs --ahora   (la hace siempre)
// Qué copia: .wrangler/state (base de datos y archivos subidos; sin la caché de portadas), .dev.vars
// (la clave que cifra tu clave de Steam) y, si existe, la carpeta de Bunker Diario de este usuario.
// Las bases de datos SQLite se copian con VACUUM INTO: una foto coherente aunque NEXUS esté abierto y
// escribiendo. Cada copia se comprueba (PRAGMA quick_check) y se escribe primero como «.parcial»,
// así que una copia a medias nunca pasa por buena.
// Dónde: Documentos\NEXUS-copias\automaticas (o la carpeta elegida en Tus datos, p. ej. un disco
// externo). Se conservan las 8 más recientes; solo se borran carpetas con copia.json hechas aquí.
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const KEEP = 8;
export const MARKER = 'copia.json';
const settingsPath = root => join(root, '.sites-runtime', 'copias.json');
const statusPath = root => join(root, '.sites-runtime', 'copias-estado.json');

export const defaultFolder = () => join(homedir(), 'Documents', 'NEXUS-copias', 'automaticas');
export function readJson(path, fallback) { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; } }
export function settings(root = ROOT) {
  const s = readJson(settingsPath(root), {});
  return { carpeta: typeof s.carpeta === 'string' && s.carpeta ? s.carpeta : null };
}
export const folderFor = (root = ROOT) => settings(root).carpeta || defaultFolder();
export const readStatus = (root = ROOT) => readJson(statusPath(root), {});
function writeStatus(root, data) {
  mkdirSync(join(root, '.sites-runtime'), { recursive: true });
  writeFileSync(statusPath(root), JSON.stringify({ ...readStatus(root), ...data }, null, 1));
}

/** Cambia la carpeta (vacía = la de siempre). Comprueba que se puede escribir en ella. */
export function setFolder(root, carpeta) {
  const value = (carpeta || '').trim();
  if (value) {
    if (!isAbsolute(value) || !/^[A-Za-z]:\\|^\\\\/.test(value)) throw new Error('Escribe la ruta completa, por ejemplo D:\\Copias\\NEXUS.');
    const inside = relative(resolve(root), resolve(value));
    if (!inside.startsWith('..') && !isAbsolute(inside)) throw new Error('Las copias no pueden ir dentro de la carpeta de NEXUS: si se borra, se irían con ella.');
    mkdirSync(value, { recursive: true });
    const probe = join(value, '.prueba-nexus');
    writeFileSync(probe, 'ok'); rmSync(probe);
  }
  mkdirSync(join(root, '.sites-runtime'), { recursive: true });
  writeFileSync(settingsPath(root), JSON.stringify({ carpeta: value || null }, null, 1));
  return folderFor(root);
}

export function listBackups(folder) {
  if (!existsSync(folder)) return [];
  const out = [];
  for (const name of readdirSync(folder)) {
    const meta = readJson(join(folder, name, MARKER), null);
    if (meta && meta.app === 'NEXUS-R') out.push({ name, path: join(folder, name), ...meta });
  }
  return out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

export function needsBackup(folder, hours = 20, now = Date.now()) {
  const last = listBackups(folder)[0];
  return !last || now - Date.parse(last.created) > hours * 3600_000;
}

const sqlQuote = s => "'" + s.replace(/'/g, "''") + "'";
function vacuumInto(src, dst) {
  const db = new DatabaseSync(src);
  try { db.exec('PRAGMA busy_timeout=10000'); db.exec('VACUUM INTO ' + sqlQuote(dst)); }
  finally { db.close(); }
  const check = new DatabaseSync(dst, { readOnly: true });
  try { const r = check.prepare('PRAGMA quick_check').get(); if (Object.values(r)[0] !== 'ok') throw new Error('La copia de ' + src + ' no pasa la comprobación.'); }
  finally { check.close(); }
}

function copyTree(src, dst, stats, skip = () => false) {
  for (const name of readdirSync(src)) {
    const from = join(src, name), to = join(dst, name);
    if (skip(from, name)) continue;
    // VACUUM INTO ya incluye lo que estuviera ahí. Se descartan antes de mirarlos: SQLite los borra al cerrar la base,
    // y un servidor recién parado los quitaba entre readdir y stat (ENOENT: copia fallida el 8/12/2026).
    if (/\.sqlite-(wal|shm|journal)$/.test(name)) continue;
    let st;
    try { st = statSync(from); } catch (error) { if (error?.code === 'ENOENT') continue; throw error; } // desapareció mientras se copiaba
    if (st.isDirectory()) { mkdirSync(to, { recursive: true }); copyTree(from, to, stats, skip); continue; }
    if (name.endsWith('.sqlite')) { vacuumInto(from, to); stats.sqlite++; }
    else copyFileSync(from, to);
    stats.files++; stats.bytes += statSync(to).size;
  }
}

const stamp = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '_' +
  String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0');

export function makeBackup({ root = ROOT, folder = folderFor(root), reason = 'automatica', now = new Date(), bunkerDir = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'BunkerDiario') : null, keep = KEEP } = {}) {
  const state = join(root, '.wrangler', 'state');
  if (!existsSync(state)) {
    const error = 'Todavía no hay datos que copiar.';
    writeStatus(root, { lastAttempt: now.toISOString(), error, folder });
    throw new Error(error);
  }
  mkdirSync(folder, { recursive: true });
  let name = stamp(now), n = 1;
  while (existsSync(join(folder, name))) name = stamp(now) + '-' + (++n);
  const final = join(folder, name), tmp = final + '.parcial';
  rmSync(tmp, { recursive: true, force: true });
  const stats = { files: 0, bytes: 0, sqlite: 0 };
  try {
    mkdirSync(join(tmp, 'state'), { recursive: true });
    copyTree(state, join(tmp, 'state'), stats, from => relative(state, from).replace(/\\/g, '/') === 'v3/cache');
    const vars = join(root, '.dev.vars');
    if (existsSync(vars)) { copyFileSync(vars, join(tmp, '.dev.vars')); stats.files++; }
    let bunker = false;
    if (bunkerDir && existsSync(bunkerDir)) {
      cpSync(bunkerDir, join(tmp, 'bunker'), { recursive: true, filter: src => !src.endsWith('errores.log') });
      bunker = true;
    }
    const meta = { app: 'NEXUS-R', formato: 1, created: now.toISOString(), reason, files: stats.files, bytes: stats.bytes, sqlite: stats.sqlite, bunker };
    writeFileSync(join(tmp, MARKER), JSON.stringify(meta, null, 1));
    writeFileSync(join(tmp, 'LEEME.txt'), 'Copia de seguridad de NEXUS-R del ' + now.toLocaleString('es-ES') + '.\r\n' +
      'Para volver a ella: cierra NEXUS y ejecuta scripts\\restaurar-copia.ps1 en la carpeta de NEXUS.\r\n' +
      'state = tu base de datos y tus archivos; .dev.vars = la clave de tu Steam; bunker = los datos de Bunker Diario.\r\n');
    renameSync(tmp, final);
    const removed = prune(folder, keep);
    writeStatus(root, { lastOk: now.toISOString(), lastAttempt: now.toISOString(), error: null, folder });
    return { ...meta, name, path: final, removed };
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    writeStatus(root, { lastAttempt: now.toISOString(), error: String(error?.message || error), folder });
    throw error;
  }
}

/** Deja las `keep` más recientes. Solo toca carpetas con copia.json (y «.parcial» de más de un día). */
export function prune(folder, keep = KEEP, now = Date.now()) {
  const removed = [];
  for (const b of listBackups(folder).slice(keep)) { rmSync(b.path, { recursive: true, force: true }); removed.push(b.name); }
  if (existsSync(folder)) for (const name of readdirSync(folder))
    if (name.endsWith('.parcial') && now - statSync(join(folder, name)).mtimeMs > 86400_000) rmSync(join(folder, name), { recursive: true, force: true });
  return removed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const auto = process.argv.includes('--auto');
  const folder = folderFor(ROOT);
  try {
    if (auto && !needsBackup(folder)) { console.log('Copia de seguridad: la última es reciente, no hace falta otra.'); process.exit(0); }
    const b = makeBackup({ reason: auto ? 'automatica' : 'manual' });
    console.log('Copia de seguridad hecha: ' + b.path + ' (' + Math.round(b.bytes / 1048576) + ' MB, ' + b.files + ' archivos).');
  } catch (error) {
    console.error('No se pudo hacer la copia de seguridad: ' + (error?.message || error));
    process.exit(auto ? 0 : 1); // al arrancar, un fallo de la copia nunca impide abrir NEXUS
  }
}
