// The zoom of a canvas: "Fit" shows the drawing whole in the board's area and follows it, until a button chooses a zoom.
import { ZOOM_LIMITS, zoomAround } from '../../../core/view-zoom.js';
import type { Size } from '../../../core/view-zoom.js';

// what "Fit" leaves around the board, both sides together
const FIT_MARGIN = 64;
const ZOOM_IN = 1.25;
const ZOOM_OUT = 0.8;

export class CanvasZoom {
  readonly #fitLimit: number;
  #value = 1;
  #fitted = true;

  /** `fitLimit`: "Fit" never zooms past it. */
  constructor(fitLimit: number) {
    this.#fitLimit = fitLimit;
  }

  get value(): number {
    return this.#value;
  }

  /** "Fit" is on. */
  get fitted(): boolean {
    return this.#fitted;
  }

  fit(): void {
    this.#fitted = true;
  }

  /**
   * While "Fit" is on, the zoom that shows `drawing` whole in the area; gives the zoom to draw with. `measure` gives the
   * area, and is called only when the zoom follows it.
   */
  fitTo(measure: () => Size, drawing: Size | null): number {
    if (this.#fitted && drawing) {
      const area = measure();
      this.#value = Math.max(ZOOM_LIMITS.min, Math.min(this.#fitLimit, (area.width - FIT_MARGIN) / drawing.width, (area.height - FIT_MARGIN) / drawing.height));
    }
    return this.#value;
  }

  /** The zoom buttons: in (> 0), out (< 0) or fit (0). */
  by(direction: number, area: Size, drawing: Size | null): void {
    this.#fitted = direction === 0;
    if (this.#fitted) this.fitTo(() => area, drawing);
    else this.#value = zoomAround({ x: 0, y: 0, zoom: this.#value }, this.#value * (direction > 0 ? ZOOM_IN : ZOOM_OUT), 0, 0, ZOOM_LIMITS).zoom;
  }
}
