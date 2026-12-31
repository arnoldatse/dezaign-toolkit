// The wireframe editor: a screen drawn as simple blocks, by the tools of the bar or freehand with the pen. What it shares
// with the diagrams is in ../shared/canvas/.
// The `!`: what acts on an element is asked while a drawing is open; a gesture has its element as long as no key removes it
// or changes the tool during the gesture, which the code does not check; the element pressed is one of those of the open
// drawing.
import { drawnBox, GRID, moveBox, nudged, offsetCopy, reordered, resizeBox, snap, spannedBox } from '../../core/canvas-geometry.js';
import type { Box, Corner, Order, Position } from '../../core/canvas-geometry.js';
import type { DesignConfig } from '../../core/design-config.js';
import { nextId } from '../../core/next-id.js';
import { DEFAULT_SIZE, isStroke, normalize, SIZES, strokeToElement } from '../../core/wireframe.js';
import type { ElementType, Point, Wireframe, WireframeElement } from '../../core/wireframe.js';
import type { Preferences } from '../preferences/ports.js';
import { ALL_PARTS, CanvasViewModel } from '../shared/canvas/view-model.js';
import type { CanvasDependencies, CanvasRules } from '../shared/canvas/view-model.js';
import type { NewWireframe, WireframeRow } from './ports.js';

const RULES: CanvasRules = Object.freeze({
  area: 'wireframes',
  fitLimit: 1.5,
  duplicateOffset: GRID * 2,
  smallest: GRID,
  typingParts: Object.freeze(['canvas', 'bar', 'side'] as const),
  texts: Object.freeze({ notSaved: 'wireframes.not-saved', saved: 'wireframes.saved', deleted: 'wireframes.deleted' }),
  files: (id: string) => `wireframes/${id}.json, wireframes/${id}.svg`,
  place: (id: string) => `ui/wireframes/${id}`,
});

// a point of the pen closer than this many pixels to the last one is left out
const PEN_STEP = 1.5;

/** The tools besides Select: the pen, and one per type of element. */
type Drawing = 'pen' | ElementType;

/** What the view draws over the board while a gesture goes on. */
export type WireframePreview = { kind: 'ink'; points: readonly Point[] } | { kind: 'draft'; box: Box };

/** Where the pointer was pressed on the board, and on what. */
export interface WireframePress {
  point: Position;
  /** the handle pressed */
  corner: Corner | null;
  /** the element pressed */
  id: string | null;
}

/** What the pointer is doing on the board since it was pressed. */
type Gesture = { moved?: boolean } & (
  | { kind: 'pen'; points: Point[] }
  | { kind: 'draw'; from: Position; to: Position }
  | { kind: 'resize'; corner: Corner; start: Position; origin: WireframeElement; before: string }
  | { kind: 'move'; start: Position; origin: WireframeElement; before: string }
);

export interface WireframesDependencies extends CanvasDependencies<Wireframe, WireframeRow, NewWireframe> {
  /** the design: its platform gives the size of a new screen, its pages the page a new one is for */
  config: Pick<DesignConfig, 'platform' | 'pages'>;
  preferences: Pick<Preferences, 'wireframeRecognise' | 'setWireframeRecognise'>;
}

export class WireframesViewModel extends CanvasViewModel<Wireframe, string, WireframeRow, NewWireframe, Drawing> {
  readonly #config: WireframesDependencies['config'];
  readonly #preferences: WireframesDependencies['preferences'];
  #recognise: boolean;
  #gesture: Gesture | null = null;

  constructor(dependencies: WireframesDependencies) {
    super(RULES, dependencies);
    this.#config = dependencies.config;
    this.#preferences = dependencies.preferences;
    this.#recognise = dependencies.preferences.wireframeRecognise();
  }

  /** A stroke of the pen is taken for a shape when it looks like one. */
  get recognise(): boolean {
    return this.#recognise;
  }

  setRecognise(on: boolean): void {
    this.#recognise = on;
    this.#preferences.setWireframeRecognise(on);
  }

  current(): WireframeElement | null {
    return this.drawingOpen?.elements.find((element) => element.id === this.selected) ?? null;
  }

  /** A gesture goes on: the moves of the pointer are followed. */
  get gesturing(): boolean {
    return this.#gesture !== null;
  }

  /** The pointer was pressed on the board. */
  start({ point, corner, id }: WireframePress): void {
    if (this.activeTool === 'pen') {
      this.#gesture = { kind: 'pen', points: [[point.x, point.y]] };
      return;
    }
    if (this.activeTool !== 'select') {
      this.#gesture = { kind: 'draw', from: { x: snap(point.x), y: snap(point.y) }, to: point };
      return;
    }
    const element = this.current();
    if (corner && element) {
      this.#gesture = { kind: 'resize', corner, start: point, origin: { ...element }, before: JSON.stringify(this.drawingOpen) };
      return;
    }
    this.selected = id;
    if (id) this.#gesture = { kind: 'move', start: point, origin: { ...this.current()! }, before: JSON.stringify(this.drawingOpen) };
    this.redraw.emit(['canvas', 'inspector']);
  }

  /** The pointer moved: what is to be drawn over the board, null when nothing is (a move or a resize redraws the canvas). */
  moveTo(point: Position): WireframePreview | null {
    const gesture = this.#gesture;
    if (!gesture) return null;
    const drawing = this.drawingOpen!;
    if (gesture.kind === 'pen') {
      // a stroke starts with its first point
      const last = gesture.points.at(-1)!;
      if (Math.hypot(point.x - last[0], point.y - last[1]) < PEN_STEP / this.zoom) return null;
      gesture.points.push([Math.min(drawing.width, Math.max(0, point.x)), Math.min(drawing.height, Math.max(0, point.y))]);
      return { kind: 'ink', points: gesture.points };
    }
    if (gesture.kind === 'draw') {
      gesture.to = point;
      return { kind: 'draft', box: spannedBox(gesture.from, point) };
    }
    const element = this.current()!;
    const delta = { x: point.x - gesture.start.x, y: point.y - gesture.start.y };
    if (gesture.kind === 'move') Object.assign(element, moveBox({ ...gesture.origin, w: element.w, h: element.h }, delta, drawing));
    else Object.assign(element, resizeBox(gesture.origin, gesture.corner, delta, drawing));
    gesture.moved = true;
    this.redraw.emit(['canvas']);
    return null;
  }

  /** The pointer was released. */
  end(): void {
    const done = this.#gesture;
    if (!done) return;
    this.#gesture = null;
    if (done.kind === 'pen') this.#addStroke(done.points);
    else if (done.kind === 'draw') {
      // the tool of a drawing is an element type, as long as no key changed it during the gesture
      const type = this.activeTool as ElementType;
      const box = drawnBox(done.from, done.to, { minimum: this.rules.smallest, usual: DEFAULT_SIZE[type] });
      const id = nextId('e', this.drawingOpen!.elements);
      this.change((drawing) => void drawing.elements.push({ id, type, ...box, text: '', note: '' }));
      this.selected = id;
      this.activeTool = 'select';
      this.drawn.emit();
    } else if (done.moved) this.commitGesture(done.before);
  }

  /** The element chosen becomes another type. */
  setType(type: ElementType): void {
    this.setSelected('type', type);
  }

  /** The size of the screen becomes a known one; 'custom' changes nothing. */
  setSize(preset: string): void {
    if (!Object.hasOwn(SIZES, preset)) return;
    const [width, height] = SIZES[preset as keyof typeof SIZES];
    this.change((drawing) => void Object.assign(drawing, { width, height }));
  }

  /** The element goes above ('front') or under the others. */
  reorder(order: Order): void {
    const element = this.current();
    if (element) this.change((drawing) => void (drawing.elements = reordered(drawing.elements, element, order)));
  }

  deleteSelected(): void {
    const id = this.selected;
    if (!this.current()) return;
    this.selected = null;
    this.change((drawing) => void (drawing.elements = drawing.elements.filter((item) => item.id !== id)));
  }

  /** The key of the copy is taken from the browser: only with a selection. */
  takesDuplicateKey(): boolean {
    return this.current() !== null;
  }

  duplicate(): void {
    const element = this.current();
    if (!element) return;
    const id = nextId('e', this.drawingOpen!.elements);
    this.change((drawing) => void drawing.elements.push(offsetCopy(element, id, this.rules.duplicateOffset)));
    this.selected = id;
    this.redraw.emit(['canvas', 'inspector']);
  }

  takesArrowKey(): boolean {
    return this.current() !== null;
  }

  nudge(direction: readonly [number, number], big: boolean): void {
    const element = this.current();
    if (element) this.change(() => void Object.assign(element, nudged(element, direction, big)));
  }

  protected normalized(drawing: Wireframe, today: string): Wireframe {
    return normalize(drawing, today);
  }

  protected override typedValue(key: string, value: string): unknown {
    return key === 'page' ? value.trim() || null : value;
  }

  protected newDrawing(id: string, title: string, slug: string): NewWireframe {
    const [width, height] = SIZES[this.#config.platform === 'mobile' ? 'phone' : 'desktop'];
    const page = this.#config.pages.find((item) => item.id === slug)?.id ?? null;
    return { id, title, page, width, height, note: '', elements: [] };
  }

  // the changes not saved of the open drawing are dropped (DT-135)
  protected forgetAfterCreate(): void {
    this.drop();
  }

  #addStroke(points: readonly Point[]) {
    if (!isStroke(points)) return this.redraw.emit(['canvas']);
    const id = nextId('e', this.drawingOpen!.elements);
    this.change((drawing) => void drawing.elements.push({ id, text: '', note: '', ...strokeToElement(points, { recognise: this.#recognise, grid: GRID }) }));
    this.selected = id;
    // the pen stays: the next stroke follows
    this.redraw.emit(ALL_PARTS);
  }
}
