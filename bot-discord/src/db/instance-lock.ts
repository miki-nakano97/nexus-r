// Un solo bot por base de datos.
//
// Dos procesos con el mismo token recibirían cada interacción los dos: un `/partida crear`
// crearía dos partidas. Para impedirlo, el bot mantiene abierta una transacción exclusiva sobre
// un archivo aparte (`bot.sqlite.lock`) mientras vive. El bloqueo es del sistema operativo: si el
// proceso muere de cualquier forma se libera solo, así que nunca queda un bloqueo huérfano
// (al contrario que un archivo con el PID, que engaña cuando el sistema reutiliza ese número).

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type InstanceLock = { release(): void };

// Las conexiones que sostienen un bloqueo se guardan aquí. Sin esto, si quien pide el bloqueo no
// conserva el resultado, Node recoge la conexión como basura, la cierra y el bloqueo se suelta
// solo a los pocos segundos (visto en la prueba entre dos procesos del 14/12/2026).
const held = new Set<DatabaseSync>();

/** Devuelve el bloqueo, o null si ya hay otro bot usando esa base de datos. */
export function acquireInstanceLock(databasePath: string): InstanceLock | null {
  mkdirSync(dirname(databasePath), { recursive: true });
  const lock = new DatabaseSync(`${databasePath}.lock`);
  try {
    lock.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE');
  } catch {
    lock.close();
    return null;
  }
  held.add(lock);
  return {
    release() {
      held.delete(lock);
      try {
        lock.exec('ROLLBACK');
        lock.close();
      } catch {
        // ya estaba liberado
      }
    },
  };
}
