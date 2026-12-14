// Sube NEXUS-R a Cloudflare (Workers + D1 + R2), en la cuenta de Cloudflare del usuario.
// Con «Entrar con Google» (abierto a cualquiera, una cuenta nueva por persona):
//   1. npx wrangler login                                  (una vez; lo hace el usuario)
//   2. npm run nube:desplegar -- --google-id <ID de cliente> --propietario <tu email de Google>
//   3. npm run nube:clave-google                           (pegas tú el secreto de cliente de Google)
//   Opcionales: --max-cuentas <n>  --cuota-mb <n>  --contacto <email que enseñan las páginas legales>
// Con Cloudflare Access (solo las personas que tú pongas en su política):
//   2. npm run nube:desplegar   3. activa Access   4. npm run nube:desplegar -- --equipo <equipo> --aud <AUD>
// Lo que pases una vez se recuerda en .sites-runtime/nube.json (sin secretos; de emails, solo el de contacto, que es público).
// Sin Google completo ni Access, NEXUS en internet responde 503 a todo: nunca queda abierto sin control.
// La clave NEXUS_SECRET de internet es nueva (no se copia la de este PC): la clave de Steam se vuelve
// a guardar en Conexiones.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { wrangler, jsonOut, writeConfig, arg, root, deployConfig, configFile } from './comun.mjs';
import { cloudUserId } from './migrar.mjs';

const name = String(arg('nombre', 'nexus-r'));
const database = name, bucket = name + '-archivos';
const team = arg('equipo'), aud = arg('aud');
if (!/^[a-z][a-z0-9-]{1,40}$/.test(name)) throw new Error('--nombre: minúsculas, cifras y guiones.');
if ((team && !aud) || (!team && aud)) throw new Error('Pasa a la vez --equipo y --aud (o ninguno, en el primer despliegue).');
const teamName = team ? String(team).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.cloudflareaccess\.com\/?$/, '') : null;
if (teamName && !/^[a-z0-9-]+$/.test(teamName)) throw new Error('--equipo: el nombre del equipo de Cloudflare Zero Trust (lo que va antes de .cloudflareaccess.com).');
if (aud && !/^[0-9a-f]{64}$/.test(String(aud))) throw new Error('--aud: la etiqueta AUD de la aplicación de Access (64 caracteres hexadecimales).');
const step = text => console.log('\n· ' + text);
const previous = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
const isEmail = v => typeof v === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

// «Entrar con Google». El ID de cliente es público (va en la dirección de Google); el secreto no pasa por aquí.
const googleArg = arg('google-id');
if (googleArg && team) throw new Error('Elige una forma de entrar: --google-id o --equipo/--aud, no las dos.');
if (googleArg && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(String(googleArg))) throw new Error('--google-id: el ID de cliente de Google (termina en .apps.googleusercontent.com).');
const googleId = googleArg ? String(googleArg) : (team ? null : previous.googleId || null);
const ownerArg = arg('propietario');
if (ownerArg && !isEmail(ownerArg)) throw new Error('--propietario: tu email de Google, el de tu cuenta original.');
const owner = ownerArg ? cloudUserId(String(ownerArg)) : previous.owner || null;
const number = (name, max) => { const v = arg(name); if (v === null) return previous[name] ?? null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('--' + name + ': un número entre 1 y ' + max + '.'); return n; };
const maxAccounts = number('max-cuentas', 1_000_000), quotaMb = number('cuota-mb', 50_000);
const contactArg = arg('contacto');
if (contactArg && !isEmail(contactArg)) throw new Error('--contacto: un email.');
const contact = contactArg ? String(contactArg).trim() : previous.contact || null; // se enseña en las páginas legales: no es un secreto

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
const access = teamName || (!googleId && previous.team) ? { ACCESS_TEAM: teamName || previous.team, ACCESS_AUD: String(aud || previous.aud) } : {};
base.vars = {
  ...(base.vars || {}),
  ...(googleId ? { NEXUS_AUTH: 'google', GOOGLE_CLIENT_ID: googleId } : { NEXUS_AUTH: 'access', ...access }),
  ...(owner ? { NEXUS_OWNER: owner } : {}),
  ...(maxAccounts ? { NEXUS_MAX_ACCOUNTS: String(maxAccounts) } : {}),
  ...(quotaMb ? { NEXUS_QUOTA_MB: String(quotaMb) } : {}),
  ...(contact ? { NEXUS_CONTACT: contact } : {}),
};
base.workers_dev = true;
writeFileSync(deployConfig, JSON.stringify(base));

step('Tablas en la base de datos de internet');
const tables = new Set(jsonOut(wrangler(['d1', 'execute', database, '--remote', '--config', deployConfig, '--json', '--command', "SELECT name FROM sqlite_master WHERE type='table'"], { quiet: true }).stdout)
  .flatMap(r => r.results || []).map(r => r.name));
const files = [];
if (!tables.has('records')) files.push('0000_chunky_mystique.sql');
if (!tables.has('steam_connections')) files.push('0001_wise_scarlet_spider.sql');
files.push('0002_anime.sql', '0003_activity.sql', '0004_achievements.sql', '0005_writing.sql', '0006_cloud.sql', '0007_accounts.sql');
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

let googleSecret = true;
if (googleId) {
  step('Claves del inicio de sesión con Google');
  if (!/SESSION_SECRET/.test(secrets.stdout)) {
    wrangler(['secret', 'put', 'SESSION_SECRET', '--config', deployConfig], { input: randomBytes(48).toString('base64url') + '\n', quiet: true });
    console.log('  SESSION_SECRET creada (firma las sesiones; si se cambia, todo el mundo vuelve a entrar)');
  } else console.log('  SESSION_SECRET ya existía');
  googleSecret = /GOOGLE_CLIENT_SECRET/.test(secrets.stdout);
  console.log('  GOOGLE_CLIENT_SECRET ' + (googleSecret ? 'ya existía' : 'FALTA'));
}

const site = url || previous.url || null;
writeConfig({
  ...previous, name, database, databaseId, bucket, url: site, deployed: new Date().toISOString(),
  mode: googleId ? 'google' : 'access', googleId, owner, 'max-cuentas': maxAccounts, 'cuota-mb': quotaMb, contact,
  team: googleId ? null : (teamName || previous.team || null), aud: googleId ? null : (aud ? String(aud) : previous.aud || null),
});

console.log('\nNEXUS-R está en ' + (site || '(mira la URL en el panel de Cloudflare)'));
if (googleId) {
  console.log('Se entra con Google: cada cuenta de Google es un NEXUS nuevo, vacío y separado.');
  console.log('En Google Cloud → Credenciales → tu cliente OAuth, el «URI de redireccionamiento autorizado» tiene que ser exactamente:');
  console.log('  ' + (site || 'https://<tu dirección>') + '/auth/google/callback');
  if (!googleSecret) console.log('\nFalta el secreto de cliente (hasta entonces responde 503 y no entra nadie):\n  npm run nube:clave-google');
  console.log(owner ? 'Cuenta original: ' + owner + ' (lleva su etiqueta y no se puede borrar desde la web).' : 'Sin cuenta original marcada: pasa --propietario <tu email de Google>.');
  if (owner) console.log('Para llevar a esa cuenta el archivo de este PC:  npm run nube:subir-datos -- --email <tu email de Google>');
  if (!contact) console.log('Sin email de contacto en las páginas de privacidad y condiciones: pasa --contacto <email>.');
} else if (!teamName && !previous.team) {
  console.log('\nFalta Cloudflare Access (hasta entonces responde 503 y no entra nadie):');
  console.log('  1. Panel de Cloudflare → Workers y Pages → ' + name + ' → Ajustes → Dominios y rutas → workers.dev → activa Cloudflare Access.');
  console.log('  2. Copia el «equipo» (xxx.cloudflareaccess.com) y la etiqueta AUD que te enseña.');
  console.log('  3. npm run nube:desplegar -- --equipo <equipo> --aud <AUD>');
} else {
  console.log('Cloudflare Access: equipo ' + (teamName || previous.team) + '. Cada persona que dejes entrar en la política de Access tiene su propio NEXUS.');
  console.log('Para que el búnker pueda enviar su resumen, Access debe dejar pasar /api/bunker/sync (README-NEXUS-R.md).');
}
