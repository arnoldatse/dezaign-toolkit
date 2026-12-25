// The view of a canvas that is moved and zoomed (the board): where it is, and how much it is zoomed.

export interface View {
  x: number;
  y: number;
  zoom: number;
}

export interface ZoomLimits {
  min: number;
  max: number;
}

export interface Size {
  width: number;
  height: number;
}

export const ZOOM_LIMITS: Readonly<ZoomLimits> = Object.freeze({ min: 0.1, max: 4 });
/** The zooms the buttons go through. */
export const ZOOM_STEPS: readonly number[] = Object.freeze([0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]);
/** The factor of one notch of the wheel. */
export const WHEEL_FACTOR = 1.1;
/** The factor of the keys + and −. */
export const KEY_FACTOR = 1.2;
/** A pointer that moved less than this many pixels is a click, not a drag. */
export const DRAG_DISTANCE = 5;
/** How far an arrow key moves the view. */
export const PAN_KEYS: Readonly<Record<string, readonly [x: number, y: number]>> = Object.freeze({
  ArrowLeft: Object.freeze([40, 0] as const),
  ArrowRight: Object.freeze([-40, 0] as const),
  ArrowUp: Object.freeze([0, 40] as const),
  ArrowDown: Object.freeze([0, -40] as const),
});
/** The keys that zoom the canvas, and the one that shows the whole plane. */
export const ZOOM_KEYS = Object.freeze({ in: Object.freeze(['+', '='] as const), out: Object.freeze(['-'] as const), fit: Object.freeze(['0'] as const) });

// a step this close to the zoom counts as the zoom itself
const STEP_TOLERANCE = 0.001;
// what fit leaves around the plane, both sides together, and above it
const FIT_MARGIN = 32;
const FIT_TOP = 16;

/** The view this tab kept, when its zoom is a number; else the first view. What is kept is not checked further. */
export const restoredView = (saved: View | null): View => (saved && Number.isFinite(saved.zoom) ? saved : { x: 0, y: 0, zoom: 1 });

/** The view at the zoom asked (held within the limits), the point (cx, cy) of the canvas staying where it is. */
export function zoomAround(view: View, next: number, cx: number, cy: number, limits: Readonly<ZoomLimits>): View {
  const zoom = Math.min(limits.max, Math.max(limits.min, next));
  return { x: cx - ((cx - view.x) * zoom) / view.zoom, y: cy - ((cy - view.y) * zoom) / view.zoom, zoom };
}

/** The first step above (direction > 0) or below the zoom; the zoom itself when there is none. */
export function nextStep(steps: readonly number[], zoom: number, direction: number): number {
  const index = direction > 0 ? steps.findIndex((value) => value > zoom + STEP_TOLERANCE) : steps.findLastIndex((value) => value < zoom - STEP_TOLERANCE);
  return steps[index] ?? zoom;
}

/** The zoom after one notch of the wheel: up (deltaY < 0) zooms in. */
export const wheelZoom = (zoom: number, deltaY: number): number => zoom * (deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR);

/**
 * The view that shows the whole plane, centred, never zoomed in. The plane is centred for the zoom that would show all of
 * it, then the zoom is held at the minimum.
 */
export function fitView(canvas: Size, plane: Size, minZoom: number): View {
  const zoom = Math.min(1, (canvas.width - FIT_MARGIN) / plane.width, (canvas.height - FIT_MARGIN) / plane.height);
  return { x: (canvas.width - plane.width * zoom) / 2, y: FIT_TOP, zoom: Math.max(minZoom, zoom) };
}

/** A zoom as it is shown. */
export const zoomLabel = (zoom: number): string => `${Math.round(zoom * 100)}%`;
