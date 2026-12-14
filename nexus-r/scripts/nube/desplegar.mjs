// Sube NEXUS-R a Cloudflare (Workers + D1 + R2), en la cuenta de Cloudflare del usuario.
//   1. npx wrangler login                                  (una vez; lo hace el usuario)
//   2. npm run nube:desplegar                              (crea la base de datos, el almacén y el Worker)
//   3. En Cloudflare, activa Access en el Worker y copia el equipo y el AUD (ver README-NEXUS-R.md)
//   4. npm run nube:desplegar -- --equipo <equipo> --aud <AUD>
// Sin --equipo y --aud, NEXUS en internet responde 503 a todo: nunca queda abierto sin Access.
// La clave NEXUS_SECRET de internet es nueva (no se copia la de este PC): la clave de Steam se vuelve
// a guardar en Conexiones.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { wrangler, jsonOut, writeConfig, arg, root, deployConfig, configFile } from './comun.mjs';

const name = String(arg('nombre', 'nexus-r'));
const database = name, bucket = name + '-archivos';
const team = arg('equipo'), aud = arg('aud');
if (!/^[a-z][a-z0-9-]{1,40}$/.test(name)) throw new Error('--nombre: minúsculas, cifras y guiones.');
if ((team && !aud) || (!team && aud)) throw new Error('Pasa a la vez --equipo y --aud (o ninguno, en el primer despliegue).');
const teamName = team ? String(team).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.cloudflareaccess\.com\/?$/, '') : null;
if (teamName && !/^[a-z0-9-]+$/.test(teamName)) throw new Error('--equipo: el nombre del equipo de Cloudflare Zero Trust (lo que va antes de .cloudflareaccess.com).');
if (aud && !/^[0-9a-f]{64}$/.test(String(aud))) throw new Error('--aud: la etiqueta AUD de la aplicación de Access (64 caracteres hexadecimales).');
const step = text => console.log('\n· ' + text);

step('Comprobando la sesión de Cloudflare');
const who = wrangler(['whoami'], { quiet: true, allowFail: true });
if (who.status !== 0 || /not authenticated|You are not logged in/i.test(who.stdout + who.stderr)) {
  console.log('No has iniciado sesión en Cloudflare. Ejecuta:  npx wrangler login   y vuelve a lanzar este script.');
  process.exit(1);
}

step('Base de datos D1 «' + database + '»');
let dbs = jsonOut(wrangler(['d1', 'list', '--json'], { quiet: true }).stdout);
if (!dbs.some(d => d.name === database)) {
  wrangler(['d1', 'create', database]);
  dbs = jsonOut(wrangler(['d1', 'list', '--json'], { quiet: true }).stdout);
}
const databaseId = dbs.find(d => d.name === database)?.uuid;
if (!databaseId) throw new Error('No se encuentra la base de datos recién creada.');

step('Almacén R2 «' + bucket + '»');
const buckets = wrangler(['r2', 'bucket', 'list'], { quiet: true, allowFail: true });
if (buckets.status !== 0) throw new Error('No se pudo usar R2. Actívalo en el panel de Cloudflare (R2 → Empezar). Cloudflare pide un método de pago aunque los primeros 10 GB son gratis.\n' + buckets.stderr.slice(-400));
if (!new RegExp('name:\\s*' + bucket + '\\s*$', 'm').test(buckets.stdout)) wrangler(['r2', 'bucket', 'create', bucket]);

step('Compilando NEXUS');
const built = spawnSync(process.execPath, ['scripts/run-framework.mjs', 'build'], { cwd: root, stdio: 'inherit' });
if (built.status !== 0) throw new Error('La compilación falló.');

step('Configuración del Worker «' + name + '»');
const base = JSON.parse(readFileSync(resolve(root, 'dist', 'server', 'wrangler.json'), 'utf8'));
base.name = name; base.topLevelName = name;
base.d1_databases = [{ binding: 'DB', database_name: database, database_id: databaseId }];
base.r2_buckets = [{ binding: 'BUCKET', bucket_name: bucket }];
base.vars = { ...(base.vars || {}), NEXUS_AUTH: 'access', ...(teamName ? { ACCESS_TEAM: teamName, ACCESS_AUD: String(aud) } : {}) };
base.workers_dev = true;
writeFileSync(deployConfig, JSON.stringify(base));

step('Tablas en la base de datos de internet');
const tables = new Set(jsonOut(wrangler(['d1', 'execute', database, '--remote', '--config', deployConfig, '--json', '--command', "SELECT name FROM sqlite_master WHERE type='table'"], { quiet: true }).stdout)
  .flatMap(r => r.results || []).map(r => r.name));
const files = [];
if (!tables.has('records')) files.push('0000_chunky_mystique.sql');
if (!tables.has('steam_connections')) files.push('0001_wise_scarlet_spider.sql');
files.push('0002_anime.sql', '0003_activity.sql', '0004_achievements.sql', '0005_writing.sql', '0006_cloud.sql');
for (const f of files) { console.log('  ' + f); wrangler(['d1', 'execute', database, '--remote', '--config', deployConfig, '--yes', '--file', 'drizzle/' + f], { quiet: true }); }

step('Publicando el Worker');
const deployed = wrangler(['deploy', '--config', deployConfig]);
const url = (deployed.stdout.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i) || [null])[0];

step('Clave NEXUS_SECRET del Worker');
const secrets = wrangler(['secret', 'list', '--config', deployConfig], { quiet: true, allowFail: true });
if (!/NEXUS_SECRET/.test(secrets.stdout)) {
  wrangler(['secret', 'put', 'NEXUS_SECRET', '--config', deployConfig], { input: randomBytes(32).toString('hex') + '\n', quiet: true });
  console.log('  creada (nueva, solo para internet)');
} else console.log('  ya existía');

const previous = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
writeConfig({ ...previous, name, database, databaseId, bucket, team: teamName, aud: aud ? String(aud) : null, url: url || previous.url || null, deployed: new Date().toISOString() });

console.log('\nNEXUS-R está en ' + (url || '(mira la URL en el panel de Cloudflare)'));
if (!teamName) {
  console.log('\nFalta Cloudflare Access (hasta entonces responde 503 y no entra nadie):');
  console.log('  1. Panel de Cloudflare → Workers y Pages → ' + name + ' → Ajustes → Dominios y rutas → workers.dev → activa Cloudflare Access.');
  console.log('  2. Copia el «equipo» (xxx.cloudflareaccess.com) y la etiqueta AUD que te enseña.');
  console.log('  3. npm run nube:desplegar -- --equipo <equipo> --aud <AUD>');
} else {
  console.log('Cloudflare Access: equipo ' + teamName + '. Cada persona que dejes entrar en la política de Access tiene su propio NEXUS.');
  console.log('Para que el búnker pueda enviar su resumen, Access debe dejar pasar /api/bunker/sync (README-NEXUS-R.md).');
}
