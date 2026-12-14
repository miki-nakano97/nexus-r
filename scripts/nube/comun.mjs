// Ayudas de los scripts de NEXUS en internet: ejecutar wrangler como lo hace el lanzador y leer
// la configuración guardada en .sites-runtime/nube.json (sin secretos: solo nombres e ids).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const configFile = resolve(root, '.sites-runtime', 'nube.json');
export const deployConfig = resolve(root, 'dist', 'server', 'wrangler.deploy.json');

export function wrangler(args, { input, quiet = false, allowFail = false } = {}) {
  const r = spawnSync(process.execPath, ['--import', './scripts/sites-env.mjs', './node_modules/wrangler/bin/wrangler.js', ...args], {
    cwd: root, input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false' },
  });
  if (!quiet && r.stderr?.trim()) process.stderr.write(r.stderr.split('\n').filter(l => !/^\s*$/.test(l)).slice(-6).join('\n') + '\n');
  if (r.status !== 0 && !allowFail) throw new Error('wrangler ' + args.slice(0, 3).join(' ') + ' falló:\n' + (r.stderr || r.stdout || '').slice(-1500));
  return r;
}

/** La primera lista JSON que aparezca en la salida (wrangler a veces escribe avisos delante). */
export function jsonOut(text) {
  const i = text.search(/[[{]/);
  if (i < 0) throw new Error('wrangler no devolvió JSON');
  return JSON.parse(text.slice(i));
}

export function readConfig() {
  if (!existsSync(configFile)) throw new Error('Primero despliega NEXUS: npm run nube:desplegar -- --google-id <ID de cliente de Google> --propietario <tu email>');
  return JSON.parse(readFileSync(configFile, 'utf8'));
}
export function writeConfig(data) {
  mkdirSync(dirname(configFile), { recursive: true });
  writeFileSync(configFile, JSON.stringify(data, null, 1));
}

export function arg(name, fallback = null) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : (process.argv.includes('--' + name) ? true : fallback);
}
