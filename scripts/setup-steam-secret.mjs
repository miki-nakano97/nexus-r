import {randomBytes} from 'node:crypto';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
const file = new URL('../.dev.vars',import.meta.url);
const content = existsSync(file) ? readFileSync(file,'utf8') : '';
if(!/^NEXUS_SECRET\s*=/m.test(content)) {
  appendFileSync(file,'\nNEXUS_SECRET='+randomBytes(32).toString('hex')+'\n',{mode:0o600});
}
console.log('Almacenamiento seguro local preparado.');
