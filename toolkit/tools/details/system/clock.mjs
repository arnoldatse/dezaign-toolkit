// The Clock port (app/ports.mjs) on the system clock.
/** @implements {import('../../app/ports.mjs').Clock} */
export class SystemClock {
  /** @param {() => number} [now] the time in milliseconds since 1970 */
  constructor(now = Date.now) {
    this.now = now;
  }

  today() {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
}
