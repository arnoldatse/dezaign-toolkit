// The Clock port (app/ports.mts) on the system clock.
import type { Clock } from '../../app/ports.mjs';

export class SystemClock implements Clock {
  readonly now: () => number;

  /** @param now the time in milliseconds since 1970 */
  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  today(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
}
