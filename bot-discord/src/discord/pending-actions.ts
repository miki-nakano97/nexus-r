// Acciones de administración a la espera del «Sí» de quien las pidió.
//
// El botón de confirmar solo lleva una ficha corta; los datos (partida, ganador, motivo) se
// quedan aquí unos minutos. Vive en memoria a propósito: si el bot se reinicia entre la
// pregunta y la respuesta, la confirmación caduca y hay que repetir el comando. Nada se pierde,
// porque hasta que no se confirma no se ha cambiado nada.

import { randomBytes } from 'node:crypto';
import type { TeamSide } from '../domain/teams/strategy.ts';

export type PendingAction = { actorId: string; matchId: number; reason: string } & ({ kind: 'set_result'; winner: TeamSide } | { kind: 'annul' });

export const PENDING_MINUTES = 5;

export class PendingActions {
  private readonly items = new Map<string, { action: PendingAction; expiresAt: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  put(action: PendingAction): string {
    this.sweep();
    const token = randomBytes(8).toString('hex');
    this.items.set(token, { action, expiresAt: this.now() + PENDING_MINUTES * 60_000 });
    return token;
  }

  /** Devuelve la acción y la olvida: una confirmación solo vale una vez. */
  take(token: string): PendingAction | null {
    const item = this.items.get(token);
    this.items.delete(token);
    return item && item.expiresAt > this.now() ? item.action : null;
  }

  private sweep(): void {
    const now = this.now();
    for (const [token, item] of this.items) if (item.expiresAt <= now) this.items.delete(token);
  }
}
