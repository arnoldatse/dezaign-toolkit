// The size of the frame's screen: the devices, the breakpoints, the limits and the zoom that makes a device fit.
import type { Platform } from './design-config.js';
import type { Size } from './view-zoom.js';

export type Axis = 'w' | 'h';

export interface Device {
  readonly w: number;
  readonly h: number;
  readonly icon: string;
}

export type Breakpoint = [name: string, min: number];

export const DEVICES: Readonly<Record<string, Device>> = Object.freeze({
  phone: Object.freeze({ w: 390, h: 844, icon: 'phone' }),
  tablet: Object.freeze({ w: 820, h: 1180, icon: 'tablet' }),
  // quoted: the layer check reads a bare `window` as the browser's object
  'window': Object.freeze({ w: 1280, h: 800, icon: 'window' }),
  browser: Object.freeze({ w: 1440, h: 900, icon: 'browser' }),
});

const PLATFORM_DEVICES: Readonly<Record<Platform, string>> = Object.freeze({ mobile: 'phone', desktop: 'window', web: 'browser' });

/** The usual breakpoints, when design.json gives none (fhd 1920, qhd 2560, uhd 3840 for very large screens). */
export const BREAKPOINTS: Readonly<Record<string, number>> = Object.freeze({ xs: 375, sm: 576, md: 768, lg: 1024, xl: 1280, xxl: 1536, fhd: 1920, qhd: 2560, uhd: 3840 });

const FRAME_ZOOM_FACTOR = 1.2;
// what surrounds the screen: the bezel of a phone or a tablet, else a title bar
const BEZEL_CHROME = 64;
const TITLE_BAR_CHROME = 56;
// the room left around the device in the area
const FIT_MARGIN_WIDTH = 96;
const FIT_MARGIN_HEIGHT = 128;
// a step of one pixel with Shift
const SHIFT_MULTIPLIER = 10;

export const SIZE_LIMITS: Readonly<Record<Axis, readonly [min: number, max: number]>> = Object.freeze({ w: Object.freeze([240, 3840] as const), h: Object.freeze([240, 2160] as const) });

/** The limits of the zoom buttons. Fitting is only held at 100 %, above: it may go below the minimum. */
export const FRAME_ZOOM_LIMITS = Object.freeze({ min: 0.1, max: 2 });

/** The keys that step a size field, in pixels. */
export const FIELD_KEYS: Readonly<Record<string, number>> = Object.freeze({ ArrowUp: 1, ArrowDown: -1, PageUp: 100, PageDown: -100 });

/** The keys that resize the screen from its handle. */
export const HANDLE_KEYS: Readonly<Record<string, readonly [w: number, h: number]>> = Object.freeze({
  ArrowRight: Object.freeze([10, 0] as const),
  ArrowLeft: Object.freeze([-10, 0] as const),
  ArrowDown: Object.freeze([0, 10] as const),
  ArrowUp: Object.freeze([0, -10] as const),
});

/** The device asked, else the platform's ('web' when design.json gives none); 'browser' when there is no such device. */
export function deviceOf(asked: string | null, platform: Platform | undefined): string {
  const device = asked ?? PLATFORM_DEVICES[platform ?? 'web'];
  return Object.hasOwn(DEVICES, device) ? device : 'browser';
}

/** The breakpoints given, else the usual ones, the narrowest first. */
export const breakpointsOf = (given: Readonly<Record<string, number>> | undefined): Breakpoint[] => Object.entries(given ?? BREAKPOINTS).sort((a, b) => a[1] - b[1]);

/** The widest breakpoint the width reaches; the narrowest below all of them. */
export function breakpointOf(breakpoints: readonly Breakpoint[], width: number): string {
  // `!`: not proven, design.json is not checked: "breakpoints": {} gives an empty list
  return breakpoints.filter(([, min]) => width >= min).at(-1)?.[0] ?? breakpoints[0]![0];
}

/** A width or a height held within its limits. */
export function clampSize(axis: Axis, value: number): number {
  const [min, max] = SIZE_LIMITS[axis];
  return Math.min(max, Math.max(min, value));
}

/** The size after a key on a size field: from what is typed when it is a positive number; Shift makes one pixel ten. */
export function steppedSize(typed: number, current: number, step: number, shift: boolean): number {
  return (Number.isFinite(typed) && typed > 0 ? typed : current) + (shift && Math.abs(step) === 1 ? step * SHIFT_MULTIPLIER : step);
}

/** The zoom after a zoom button. */
export const buttonZoom = (zoom: number, direction: number): number => Math.min(FRAME_ZOOM_LIMITS.max, Math.max(FRAME_ZOOM_LIMITS.min, zoom * (direction > 0 ? FRAME_ZOOM_FACTOR : 1 / FRAME_ZOOM_FACTOR)));

/** The zoom that makes the screen and what surrounds it (bezel or title bar) fit in the area, never above 100 %. */
export function fitScale(device: string, screen: Size, area: Size): number {
  const chrome = device === 'phone' || device === 'tablet' ? BEZEL_CHROME : TITLE_BAR_CHROME;
  return Math.min(1, (area.width - FIT_MARGIN_WIDTH) / (screen.width + chrome), (area.height - FIT_MARGIN_HEIGHT) / (screen.height + chrome));
}

/** What the device's address bar says of a loaded page: in a window its title without its kind, else its address. */
export const addressLabel = (device: string, designName: string, { host, path, title }: { host: string; path: string; title: string }): string =>
  (device === 'window' ? `${designName} · ${title.replace(/^(Page|Component): /, '')}` : `${host}${path}`);
