// The frame: a page of the design in a device, at a size and a zoom.
import { DEVICES, FIELD_KEYS, HANDLE_KEYS, addressLabel, breakpointOf, breakpointsOf, buttonZoom, clampSize, deviceOf, fitScale, steppedSize } from '../../core/frame-size.js';
import type { Axis, Breakpoint } from '../../core/frame-size.js';
import { specPath } from '../../core/spaces.js';
import type { Size } from '../../core/view-zoom.js';
import type { DesignSession } from '../design/ports.js';
import { Signal } from '../shared/signal.js';

/** What the address asks, each null when it does not. */
export interface FrameParams {
  page: string | null;
  device: string | null;
  w: string | null;
  h: string | null;
}

export interface FrameContext {
  session: Pick<DesignSession, 'config' | 'items' | 'specs'>;
  params: FrameParams;
}

export interface FrameState {
  readonly path: string;
  readonly device: string;
  readonly w: number;
  readonly h: number;
  readonly zoom: number;
  /** what the device's address bar says, '' until a page has loaded */
  readonly address: string;
}

export class FrameViewModel {
  /** the state changed: the screen is to be drawn again */
  readonly changed = new Signal<void>();
  /** the page to load in the device */
  readonly opened = new Signal<string>();

  readonly breakpoints: Breakpoint[];
  readonly #name: string;
  #state: FrameState;
  #resize: { x: number; y: number; w: number; h: number } | null = null;

  constructor({ session, params }: FrameContext) {
    const { config, items, specs } = session;
    this.breakpoints = breakpointsOf(config.breakpoints);
    this.#name = config.name;
    const targets = [...items.map((item) => item.path), ...specs.map((spec) => spec.path)];
    const device = deviceOf(params.device, config.platform);
    // `!`: deviceOf gives a device of DEVICES
    this.#state = { path: params.page ?? targets[0] ?? specPath(), device, w: Number(params.w) || DEVICES[device]!.w, h: Number(params.h) || DEVICES[device]!.h, zoom: 1, address: '' };
  }

  get state(): FrameState {
    return this.#state;
  }

  breakpoint(): string {
    return breakpointOf(this.breakpoints, this.#state.w);
  }

  load(path: string): void {
    this.#state = { ...this.#state, path };
    this.opened.emit(path);
    this.changed.emit();
  }

  /** The device's page has loaded, perhaps another one than asked (a link was followed inside it). */
  frameLoaded(page: { host: string; path: string; title: string }): void {
    this.#change({ path: page.path, address: addressLabel(this.#state.device, this.#name, page) });
  }

  /** The zoom that makes the device fit in the area. */
  fit(area: Size): void {
    this.#change({ zoom: fitScale(this.#state.device, { width: this.#state.w, height: this.#state.h }, area) });
  }

  /** `device` is one of DEVICES (an option of the bar). */
  chooseDevice(device: string, area: Size): void {
    const { w, h } = DEVICES[device]!;
    this.#state = { ...this.#state, device, w, h };
    this.fit(area);
  }

  chooseWidth(width: number, area: Size): void {
    this.#state = { ...this.#state, w: width };
    this.fit(area);
  }

  rotate(area: Size): void {
    this.#state = { ...this.#state, w: this.#state.h, h: this.#state.w };
    this.fit(area);
  }

  /** A zoom button; 0 fits. */
  zoomButton(direction: number, area: Size): void {
    if (direction === 0) return this.fit(area);
    this.#change({ zoom: buttonZoom(this.#state.zoom, direction) });
  }

  /** What was typed in a size field; what is not a number, or 0, leaves the size. */
  typeSize(axis: Axis, typed: number): void {
    this.#setSize(axis, typed || this.#state[axis]);
  }

  /** A key on a size field; a key of FIELD_KEYS steps the size. */
  stepKey(axis: Axis, key: string, typed: number, shift: boolean): void {
    const step = FIELD_KEYS[key];
    if (step) this.#setSize(axis, steppedSize(typed, this.#state[axis], step, shift));
  }

  /** An arrow button held by the pointer. */
  pressArrow(axis: Axis, direction: number, shift: boolean): void {
    this.#setSize(axis, steppedSize(this.#state[axis], this.#state[axis], direction, shift));
  }

  /** An arrow button clicked by the keyboard or an assistive tool. */
  clickArrow(axis: Axis, direction: number): void {
    this.#setSize(axis, this.#state[axis] + direction);
  }

  /** A key on the handle; a key of HANDLE_KEYS resizes the screen. */
  handleKey(key: string): void {
    const delta = HANDLE_KEYS[key];
    if (!delta) return;
    this.#state = { ...this.#state, w: clampSize('w', this.#state.w + delta[0]) };
    this.#setSize('h', this.#state.h + delta[1]);
  }

  startResize(x: number, y: number): void {
    this.#resize = { x, y, w: this.#state.w, h: this.#state.h };
  }

  /** Follows the pointer on the handle: its distance counts at the size of the page, not of the zoomed device. */
  resizeTo(x: number, y: number): void {
    if (!this.#resize) return;
    this.#state = { ...this.#state, w: clampSize('w', Math.round(this.#resize.w + (x - this.#resize.x) / this.#state.zoom)) };
    this.#setSize('h', this.#resize.h + (y - this.#resize.y) / this.#state.zoom);
  }

  endResize(): void {
    this.#resize = null;
  }

  #setSize(axis: Axis, value: number) {
    this.#change({ [axis]: clampSize(axis, Math.round(value)) });
  }

  #change(next: Partial<FrameState>) {
    this.#state = { ...this.#state, ...next };
    this.changed.emit();
  }
}
