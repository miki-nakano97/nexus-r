// Guarda en el Worker el «secreto de cliente» de Google (GOOGLE_CLIENT_SECRET).
//   npm run nube:clave-google
// Lo pegas tú cuando wrangler lo pida: no se escribe en ningún archivo de este PC ni pasa por
// ningún otro programa. Hace falta haber desplegado antes con --google-id.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { root, deployConfig, readConfig } from './comun.mjs';

const cfg = readConfig();
if (cfg.mode !== 'google') throw new Error('NEXUS en internet no está desplegado con «Entrar con Google». Primero:  npm run nube:desplegar -- --google-id <ID de cliente>');
if (!existsSync(deployConfig)) throw new Error('Falta la configuración del despliegue. Vuelve a lanzar:  npm run nube:desplegar');
console.log('Pega el secreto de cliente de Google (Google Cloud → Credenciales → tu cliente OAuth) y pulsa Intro.');
const r = spawnSync(process.execPath, ['--import', './scripts/sites-env.mjs', './node_modules/wrangler/bin/wrangler.js', 'secret', 'put', 'GOOGLE_CLIENT_SECRET', '--config', deployConfig], {
  cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log('\nListo. Ya se puede entrar con Google en ' + (cfg.url || 'NEXUS en internet') + '.');
