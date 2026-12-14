// Límite de ritmo propio, para no llegar nunca al 429 de Riot.
// Ventanas deslizantes: una petición solo sale si cabe en todas a la vez.
// Las peticiones esperan su turno en orden de llegada.

export type Clock = { now(): number; sleep(ms: number): Promise<void> };

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export type RateWindow = { limit: number; ms: number };

/** Clave personal y de desarrollo: 20 peticiones por segundo y 100 cada 2 minutos, por región. */
export const PERSONAL_KEY_WINDOWS: readonly RateWindow[] = [
  { limit: 20, ms: 1_000 },
  { limit: 100, ms: 120_000 },
];

/** Margen que se añade a cada ventana: las de Riot no empiezan a la vez que las nuestras. */
const MARGIN_MS = 50;

export class RateLimiter {
  private readonly windows: readonly RateWindow[];
  private readonly clock: Clock;
  private stamps: number[] = [];
  private blockedUntil = 0;
  private tail: Promise<void> = Promise.resolve();

  constructor(windows: readonly RateWindow[] = PERSONAL_KEY_WINDOWS, clock: Clock = systemClock) {
    this.windows = windows.map((w) => ({ limit: w.limit, ms: w.ms + MARGIN_MS }));
    this.clock = clock;
  }

  /** Se resuelve cuando la petición puede salir. */
  acquire(): Promise<void> {
    const turn = this.tail.then(() => this.waitTurn());
    this.tail = turn.catch(() => {});
    return turn;
  }

  /** Tras un 429: nadie sale hasta que pase el tiempo que pide Riot. */
  penalize(ms: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.clock.now() + ms);
  }

  private async waitTurn(): Promise<void> {
    for (;;) {
      const now = this.clock.now();
      const wait = this.waitNeeded(now);
      if (wait <= 0) {
        this.stamps.push(now);
        return;
      }
      await this.clock.sleep(wait);
    }
  }

  private waitNeeded(now: number): number {
    const longest = Math.max(...this.windows.map((w) => w.ms));
    this.stamps = this.stamps.filter((t) => now - t < longest);
    let wait = this.blockedUntil - now;
    for (const w of this.windows) {
      const inside = this.stamps.filter((t) => now - t < w.ms);
      if (inside.length >= w.limit) {
        const freesAt = inside[inside.length - w.limit]! + w.ms;
        wait = Math.max(wait, freesAt - now);
      }
    }
    return wait;
  }
}
