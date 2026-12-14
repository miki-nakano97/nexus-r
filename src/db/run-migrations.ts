// `npm run migrar`: aplica las migraciones pendientes sin arrancar el bot.

import { loadDatabasePath } from '../config/env.ts';
import { openDatabase } from './database.ts';
import { migrate } from './migrate.ts';

const path = loadDatabasePath();
const db = openDatabase(path);
try {
  const { applied } = migrate(db);
  console.log(applied.length ? `Migraciones aplicadas en ${path}: ${applied.join(', ')}` : `La base de datos ${path} ya estaba al día.`);
} finally {
  db.close();
}
