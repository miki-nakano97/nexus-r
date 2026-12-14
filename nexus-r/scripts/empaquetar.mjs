// Crea el paquete para pasar NEXUS-R y Bunker Diario a otra persona, sin ningún dato tuyo.
//   npm run empaquetar [-- --salida <carpeta>] [--bunker <carpeta de Bunker Diario>]
// - NEXUS sale de `git archive HEAD`: solo lo que está en git, así que nunca lleva .wrangler/state
//   (tu base de datos y tus archivos), .dev.vars (tu clave), .sites-runtime (móviles, registros) ni
//   node_modules. Tampoco el historial de git ni la documentación interna.
// - Bunker Diario: solo el código y los .bat (sin el .exe ni nada de %LOCALAPPDATA%\BunkerDiario).
// - Al final revisa cada archivo buscando datos personales (nombres, rutas de este PC, ids) y, si
//   encuentra algo, no crea el .zip.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; };
const out = resolve(arg('salida', join(homedir(), 'Documents', 'Kit-NEXUS-Bunker')));
const bunker = resolve(arg('bunker', join(root, '..', 'Bunker Vigilant')));
const MARK = '.kit-nexus-bunker';

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ' falló:\n' + (r.stderr || r.stdout));
  return r.stdout;
};

if (run('git', ['status', '--porcelain']).trim()) throw new Error('Hay cambios sin commit en NEXUS. El paquete sale de git: haz commit primero.');
for (const f of ['BunkerDiario.cs', 'instalar.bat', 'desinstalar.bat'])
  if (!existsSync(join(bunker, f))) throw new Error('No encuentro ' + f + ' en ' + bunker + ' (usa --bunker <carpeta>).');
if (existsSync(out)) {
  if (!existsSync(join(out, MARK))) throw new Error(out + ' ya existe y no es un paquete anterior: elige otra --salida.');
  rmSync(out, { recursive: true, force: true });
}
const nexus = join(out, 'NEXUS-R'), bunkerOut = join(out, 'BunkerDiario');
mkdirSync(nexus, { recursive: true }); mkdirSync(bunkerOut, { recursive: true });
writeFileSync(join(out, MARK), 'Paquete creado por scripts/empaquetar.mjs\n');

// NEXUS: lo que está en git, sin documentación interna, pruebas, ejemplos ni ajustes de este PC.
const tarFile = join(out, 'nexus.tar');
run('git', ['archive', '--format=tar', '-o', tarFile, 'HEAD']);
run('tar', ['-xf', basename(tarFile), '-C', 'NEXUS-R'], { cwd: out });
rmSync(tarFile);
const drop = ['tests', 'examples', '.claude', 'scripts/empaquetar.mjs', 'tsconfig.tsbuildinfo'];
for (const p of drop) rmSync(join(nexus, p), { recursive: true, force: true });
for (const f of readdirSync(nexus)) if (f.toLowerCase().endsWith('.md')) rmSync(join(nexus, f));
// hosting.json lo lee vite.config.ts; sin el id del proyecto privado de este PC.
mkdirSync(join(nexus, '.openai'), { recursive: true });
writeFileSync(join(nexus, '.openai', 'hosting.json'), JSON.stringify({ d1: 'DB', r2: 'BUCKET' }, null, 2) + '\n');
// package.json: sin las pruebas, que no viajan.
const pkg = JSON.parse(readFileSync(join(nexus, 'package.json'), 'utf8'));
for (const k of Object.keys(pkg.scripts)) if (k.startsWith('test:') || k === 'empaquetar') delete pkg.scripts[k];
pkg.scripts.instalar = 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/instalar-nexus.ps1';
writeFileSync(join(nexus, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');

for (const f of ['BunkerDiario.cs', 'instalar.bat', 'desinstalar.bat']) cpSync(join(bunker, f), join(bunkerOut, f));

writeFileSync(join(out, 'LEEME.txt'), [
  'NEXUS-R y Bunker Diario',
  '=======================',
  '',
  'Dos programas para Windows que funcionan juntos. Todo lo que guardes se queda en TU PC:',
  'no hay cuentas, ni nube, ni datos de nadie más dentro.',
  '',
  '1. BUNKER DIARIO (carpeta BunkerDiario)',
  '   Bloquea el PC a la hora que elijas hasta que cumplas tus hábitos del día.',
  '   - Doble clic en instalar.bat. Lo compila con .NET Framework 4 (ya viene con Windows),',
  '     lo pone a arrancar con Windows y lo abre. Pedirá permiso de administrador una vez',
  '     (para poder bloquear el Administrador de tareas y para la regla de las fotos del móvil).',
  '   - La primera vez se abre su Guía (también en el menú de la izquierda): explica cada parte',
  '     y dónde se guardan tus datos. Lo primero: crea tu código de emergencia.',
  '   - Si Windows bloquea el programa por "Control inteligente de aplicaciones", tendrás que',
  '     desactivarlo tú en Seguridad de Windows: el programa no está firmado.',
  '   - Para quitarlo: desinstalar.bat.',
  '',
  '2. NEXUS-R (carpeta NEXUS-R)',
  '   Tu archivo personal: juegos (Steam y PlayStation), anime, películas, historias y la',
  '   disciplina de Bunker Diario, con niveles, misiones e insignias.',
  '   - Necesita Node.js 22 o superior: https://nodejs.org (versión LTS).',
  '   - Pon la carpeta NEXUS-R en un sitio corto y fuera de OneDrive, por ejemplo C:\\NEXUS-R',
  '     (con rutas muy largas Windows no puede abrir la base de datos).',
  '   - Clic derecho en NEXUS-R\\scripts\\instalar-nexus.ps1 > "Ejecutar con PowerShell".',
  '     Instala lo necesario, crea el acceso directo NEXUS-R en el escritorio y lo abre.',
  '   - La primera vez te pregunta tu nombre y abre la Guía, paso a paso: qué hay en cada mundo y',
  '     dónde poner tus datos (Steam, PlayStation, anime, películas, historias). Vuelve a ella con',
  '     el botón ? de arriba, «Guía» en la barra lateral o Ctrl+K > «Abrir la guía».',
  '   - Tu clave de Steam se guarda cifrada en tu PC.',
  '   - Tus datos están en NEXUS-R\\.wrangler\\state. NEXUS hace copias de seguridad solo (al',
  '     arrancar y cada día) en Documentos\\NEXUS-copias; en Tus datos puedes elegir otra carpeta,',
  '     mejor en un disco externo. Para volver a una: scripts\\restaurar-copia.ps1.',
  '   - Para pasarte a otro PC, copia la carpeta entera de NEXUS-R; para empezar de cero, bórrala',
  '     y vuelve a instalar.',
  '',
  '3. EN EL MÓVIL (opcional)',
  '   Con Tailscale (gratis) en el PC y en el móvil: ejecuta NEXUS-R\\scripts\\activar-movil.ps1',
  '   y en NEXUS ve a Conexiones > Móvil > Emparejar un móvil. Funciona con el PC encendido.',
  '',
].join('\r\n'));

// Revisión final: nada personal en ningún archivo de texto.
// Nombre y usuarios del dueño, rutas de este PC, ids de Steam, el proyecto privado, emails personales
// y la huella del código de emergencia que llevaba la versión 2.2 de Bunker Diario.
const forbidden = [
  /jvila/i, /janvila/i, /\bMiki\b/, /miki48v/i, /4c9d95f0008abc3c/i, /appgprj_/, /7656119\d{10}/,
  /[A-Z]:\\+Users\\+[A-Za-z]/i, /Bunker Vigilant/, /OneDrive\\+Escritorio/i,
  /[a-z0-9._%+-]+@(gmail|hotmail|outlook|yahoo|icloud|live)\.[a-z]+/i,
];
const binary = /\.(png|ico|jpg|jpeg|webp|woff2?|ttf|pdf|wasm|bcmap|pfb)$/i;
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (binary.test(name)) continue;
    const text = readFileSync(p, 'utf8');
    for (const re of forbidden) {
      const m = re.exec(text);
      if (!m) continue;
      // package-lock.json: las huellas «integrity» son base64 y pueden contener cualquier cosa.
      const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index));
      if (name === 'package-lock.json' && /"integrity":/.test(line)) continue;
      hits.push(relative(out, p) + ': ' + re + ' → ' + line.trim().slice(0, 120));
    }
  }
}
walk(out);
if (hits.length) {
  console.error('El paquete contiene datos personales. No se ha creado el .zip:\n' + hits.join('\n'));
  process.exit(1);
}

const zip = out + '.zip';
rmSync(zip, { force: true });
const winTar = join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe');
if (existsSync(winTar)) run(winTar, ['-a', '-cf', zip, '-C', dirname(out), basename(out)]);
else run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${out}' -DestinationPath '${zip}'`]);
const size = statSync(zip).size;
console.log('Paquete listo, sin datos personales: ' + zip + ' (' + Math.round(size / 1024) + ' KB)');
console.log('Carpeta: ' + out);
