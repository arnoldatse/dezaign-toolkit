// Where the floating toolbar goes once it is moved (lib/details/screens/toolbar/): inside the view, in pixels.
import type { Size } from './view-zoom.js';

/** The room kept between the toolbar (or its menu) and the edges of the view. */
export const PLACE_MARGIN = 8;
/** A pointer that moved less than this many pixels is a click, not a move of the toolbar. */
export const MOVE_DISTANCE = 4;
/** How far an arrow key moves the toolbar, and with Shift. */
export const KEY_STEP = 16;
export const LARGE_KEY_STEP = 64;

export interface Place {
  left: number;
  top: number;
  /** in the upper half of the view: the menu opens below the toolbar */
  upper: boolean;
}

/** The place of the toolbar's top left corner nearest to (x, y) that keeps it inside the view. */
export function placeInside(x: number, y: number, box: Readonly<Size>, view: Readonly<Size>): Place {
  const left = Math.round(Math.min(Math.max(PLACE_MARGIN, x), Math.max(PLACE_MARGIN, view.width - box.width - PLACE_MARGIN)));
  const top = Math.round(Math.min(Math.max(PLACE_MARGIN, y), Math.max(PLACE_MARGIN, view.height - box.height - PLACE_MARGIN)));
  return { left, top, upper: top + box.height / 2 < view.height / 2 };
}

/** How far to move a menu sideways so that it stays inside a view this wide. */
export const menuShift = (box: { left: number; right: number }, viewWidth: number): number =>
  Math.max(0, PLACE_MARGIN - box.left) - Math.max(0, box.right - (viewWidth - PLACE_MARGIN));

/** The move of an arrow key; undefined for another key. */
export function arrowMove(key: string, large: boolean): readonly [x: number, y: number] | undefined {
  const step = large ? LARGE_KEY_STEP : KEY_STEP;
  const moves: Record<string, readonly [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  return Object.hasOwn(moves, key) ? moves[key] : undefined;
}
