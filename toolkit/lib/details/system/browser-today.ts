// The day, from the browser's clock.
import type { Today } from '../../app/shared/ports.js';

export class BrowserToday implements Today {
  today(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
