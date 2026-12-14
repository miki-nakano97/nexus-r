// Pasa el archivo de este PC (usuario local_seedy) a la cuenta de NEXUS en internet de un email:
// la cuenta original. El archivo de este PC no se toca; el resto de cuentas no se ven afectadas.
// Vale igual con «Entrar con Google» y con Cloudflare Access (la cuenta sale del email en los dos).
//   npm run nube:subir-datos -- --email tu@email.com [--simular]
// Solo LEE la base de datos y los archivos locales (.wrangler/state); escribe en la de internet con
// INSERT OR REPLACE, así que repetirlo no duplica nada. No sube la clave de Steam (va cifrada con
// la clave de este PC): vuelve a guardarla en Conexiones. La caché de portadas de Steam se regenera sola.
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { wrangler, jsonOut, readConfig, arg, root, deployConfig } from './comun.mjs';
import { FROM, TABLES, cloudUserId, statements, chunks, keysIn, rewrite, sniff, sqlValue } from './migrar.mjs';

const email = arg('email');
if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Uso: npm run nube:subir-datos -- --email tu@email.com [--simular]');
const simulate = Boolean(arg('simular', false));
const cfg = simulate ? (() => { try { return readConfig(); } catch { return {}; } })() : readConfig();
const to = cloudUserId(email);
const local = ['--local', '--persist-to', '.wrangler/state', '--config', 'dist/server/wrangler.json'];
const work = resolve(root, '.sites-runtime', 'nube-subida');
rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });

console.log('Archivo local → cuenta ' + email.toLowerCase() + ' (' + to + ') en ' + (cfg.url || cfg.name));
const all = [], lines = [];
for (const table of Object.keys(TABLES)) {
  const r = wrangler(['d1', 'execute', 'DB', ...local, '--json', '--command', `SELECT * FROM ${table} WHERE user=${sqlValue(FROM)}`], { quiet: true, allowFail: true });
  if (r.status !== 0) { if (/no such table/i.test(r.stdout + r.stderr)) { console.log('  ' + table + ': no existe aquí'); continue; } throw new Error(r.stderr.slice(-800)); }
  const rows = jsonOut(r.stdout).flatMap(x => x.results || []);
  all.push(...rows);
  lines.push(...statements(table, rows, FROM, to));
  console.log('  ' + table + ': ' + rows.length);
}
const nombre = arg('nombre'), psn = arg('psn');
if (typeof nombre === 'string') lines.push(`INSERT OR REPLACE INTO profiles (user,data,updated) VALUES (${sqlValue(to)},${sqlValue(JSON.stringify({ name: nombre, psn: typeof psn === 'string' ? psn : '' }))},${sqlValue(new Date().toISOString())});`);
const files = chunks(lines);
files.forEach((sql, i) => writeFileSync(resolve(work, String(i).padStart(3, '0') + '.sql'), sql));
const keys = keysIn(all);
console.log(lines.length + ' sentencias en ' + files.length + ' archivo(s) y ' + keys.length + ' archivo(s) de R2.');
if (simulate) { console.log('Simulación: nada subido. SQL en ' + work); process.exit(0); }

files.forEach((_, i) => {
  console.log('  subiendo datos ' + (i + 1) + '/' + files.length);
  wrangler(['d1', 'execute', cfg.database, '--remote', '--config', deployConfig, '--yes', '--file', resolve(work, String(i).padStart(3, '0') + '.sql')], { quiet: true });
});
let done = 0, missing = 0;
for (const key of keys) {
  const tmp = resolve(work, 'archivo.bin');
  const got = wrangler(['r2', 'object', 'get', 'site-creator-r2/' + key, ...local, '--file', tmp], { quiet: true, allowFail: true });
  if (got.status !== 0) { missing++; continue; }
  const type = sniff(readFileSync(tmp));
  wrangler(['r2', 'object', 'put', cfg.bucket + '/' + rewrite(key, FROM, to), '--remote', '--file', tmp, '--content-type', type], { quiet: true });
  if (++done % 10 === 0) console.log('  archivos: ' + done + '/' + keys.length);
}
console.log('\nListo: ' + all.length + ' filas y ' + done + ' archivos subidos' + (missing ? ' (' + missing + ' ya no estaban en este PC)' : '') + '.');
console.log('Entra en ' + (cfg.url || 'NEXUS en internet') + ' con ' + email + ', guarda tu clave de Steam en Conexiones y vincula tu Bunker Diario.');
if (cfg.mode === 'google' && cfg.owner !== to) console.log('Aviso: esa cuenta no es la marcada como original. Para marcarla:  npm run nube:desplegar -- --propietario ' + email);
