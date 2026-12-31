// The diagram editor: shapes linked by arrows. What it shares with the wireframes is in ../shared/canvas/.
// The `!`: what acts on a node or a link is asked while a diagram is open; a gesture has its element as long as no key
// removes it during the gesture, which the code does not check; a shape of the palette is in the catalog; the element
// pressed is one of those of the open drawing.
import { drawnBox, GRID, heldBy, moveBox, nudged, offsetCopy, reordered, resizeBox, snap, spannedBox } from '../../core/canvas-geometry.js';
import type { Box, Corner, Order, Position } from '../../core/canvas-geometry.js';
import { NEW_DIAGRAM_SIZE, normalize, sizeOfShape } from '../../core/diagram.js';
import type { Color, Diagram, DiagramLink, DiagramNode } from '../../core/diagram.js';
import { nextId } from '../../core/next-id.js';
import { CanvasViewModel } from '../shared/canvas/view-model.js';
import type { CanvasDependencies, CanvasRules } from '../shared/canvas/view-model.js';
import type { ArchitectureDocuments, DiagramAddress, DiagramQuestions, DiagramRow, ListedShape, NewDiagram } from './ports.js';
import type { ListShapesUseCase } from './use-cases.js';

const RULES: CanvasRules = Object.freeze({
  area: 'diagrams',
  fitLimit: 1.25,
  duplicateOffset: GRID * 3,
  smallest: GRID * 2,
  // the list is drawn again when the field is left
  typingParts: Object.freeze(['canvas', 'bar'] as const),
  texts: Object.freeze({ notSaved: 'arch.not-saved', saved: 'arch.saved', deleted: 'arch.deleted' }),
  files: (id: string) => `architecture/diagrams/${id}.json, .svg`,
  place: (id: string) => `architecture/diagrams/${id}`,
});

/** The tools besides Select: the link, and one per shape of the palette. */
type Drawing = 'link' | `shape:${string}`;

/** What the view draws over the board while a gesture goes on. */
export type DiagramPreview = { kind: 'draft'; box: Box } | { kind: 'link'; from: Position; to: Position };

export type DiagramSelection = { kind: 'node' | 'link'; id: string };

/** Where the pointer was pressed on the board, and on what. */
export interface DiagramPress {
  point: Position;
  /** the handle pressed */
  corner: Corner | null;
  node: string | null;
  link: string | null;
}

/** What the pointer is doing on the board since it was pressed. */
type Gesture = { moved?: boolean } & (
  | { kind: 'draw'; shape: string; from: Position; to: Position }
  | { kind: 'link'; from: string }
  | { kind: 'resize'; corner: Corner; start: Position; origin: DiagramNode; before: string }
  | { kind: 'move'; start: Position; origins: { id: string; x: number; y: number }[]; before: string }
);

export interface ArchitectureDependencies extends CanvasDependencies<Diagram, DiagramRow, NewDiagram> {
  listShapes: Pick<ListShapesUseCase, 'execute'>;
  questions: DiagramQuestions;
  address: DiagramAddress;
  documents: ArchitectureDocuments;
}

export class ArchitectureViewModel extends CanvasViewModel<Diagram, DiagramSelection, DiagramRow, NewDiagram, Drawing> {
  readonly #listShapes: ArchitectureDependencies['listShapes'];
  readonly #questions: DiagramQuestions;
  readonly #address: DiagramAddress;
  readonly #documents: ArchitectureDocuments;
  #shapes: ReadonlyMap<string, ListedShape> = new Map();
  #gesture: Gesture | null = null;

  constructor(dependencies: ArchitectureDependencies) {
    super(RULES, dependencies);
    this.#listShapes = dependencies.listShapes;
    this.#questions = dependencies.questions;
    this.#address = dependencies.address;
    this.#documents = dependencies.documents;
  }

  /** the shapes of the palette, by id */
  get shapes(): ReadonlyMap<string, ListedShape> {
    return this.#shapes;
  }

  /** Reads the shapes, then the list and its folders. */
  override async load(): Promise<void> {
    this.#shapes = new Map((await this.#listShapes.execute()).map((shape): [string, ListedShape] => [shape.id, shape]));
    await super.load();
  }

  override get unsaved(): boolean {
    return this.dirty || this.#documents.dirty();
  }

  node(id: string): DiagramNode | null {
    return this.drawingOpen?.nodes.find((item) => item.id === id) ?? null;
  }

  link(id: string): DiagramLink | null {
    return this.drawingOpen?.links.find((item) => item.id === id) ?? null;
  }

  current(): DiagramNode | DiagramLink | null {
    if (!this.selected) return null;
    return this.selected.kind === 'node' ? this.node(this.selected.id) : this.link(this.selected.id);
  }

  /** A gesture goes on: the moves of the pointer are followed. */
  get gesturing(): boolean {
    return this.#gesture !== null;
  }

  /** The pointer was pressed on the board. */
  start({ point, corner, node, link }: DiagramPress): void {
    if (this.activeTool.startsWith('shape:')) {
      this.#gesture = { kind: 'draw', shape: this.activeTool.slice('shape:'.length), from: { x: snap(point.x), y: snap(point.y) }, to: point };
      return;
    }
    if (this.activeTool === 'link') {
      if (node) this.#gesture = { kind: 'link', from: node };
      return;
    }
    if (corner && this.selected?.kind === 'node') {
      this.#gesture = { kind: 'resize', corner, start: point, origin: { ...(this.current() as DiagramNode) }, before: JSON.stringify(this.drawingOpen) };
      return;
    }
    if (node) {
      this.selected = { kind: 'node', id: node };
      const moving = this.node(node)!;
      // a zone takes along what it holds
      const held = this.#shapes.get(moving.shape)?.zone ? heldBy(moving, this.drawingOpen!.nodes) : [];
      this.#gesture = { kind: 'move', start: point, origins: [moving, ...held].map((entry) => ({ id: entry.id, x: entry.x, y: entry.y })), before: JSON.stringify(this.drawingOpen) };
    } else this.selected = link ? { kind: 'link', id: link } : null;
    this.redraw.emit(['canvas', 'inspector']);
  }

  /** The pointer moved: what is to be drawn over the board, null when nothing is (a move or a resize redraws the canvas). */
  moveTo(point: Position): DiagramPreview | null {
    const gesture = this.#gesture;
    if (!gesture) return null;
    if (gesture.kind === 'draw') {
      gesture.to = point;
      return { kind: 'draft', box: spannedBox(gesture.from, point) };
    }
    if (gesture.kind === 'link') {
      const from = this.node(gesture.from)!;
      return { kind: 'link', from: { x: from.x + from.w / 2, y: from.y + from.h / 2 }, to: point };
    }
    const drawing = this.drawingOpen!;
    const delta = { x: point.x - gesture.start.x, y: point.y - gesture.start.y };
    if (gesture.kind === 'move') {
      for (const origin of gesture.origins) {
        const entry = this.node(origin.id)!;
        Object.assign(entry, moveBox({ ...origin, w: entry.w, h: entry.h }, delta, drawing));
      }
    } else Object.assign(this.current() as DiagramNode, resizeBox(gesture.origin, gesture.corner, delta, drawing));
    gesture.moved = true;
    this.redraw.emit(['canvas']);
    return null;
  }

  /** The pointer was released, `under` giving the node it is on (asked for a link only). */
  end(under: () => string | null): void {
    const done = this.#gesture;
    if (!done) return;
    this.#gesture = null;
    if (done.kind === 'draw') {
      const box = drawnBox(done.from, done.to, { minimum: this.rules.smallest, usual: sizeOfShape(this.#shapes.get(done.shape)!) });
      const id = nextId('n', this.drawingOpen!.nodes);
      this.change((drawing) => void drawing.nodes.push({ id, shape: done.shape, ...box, label: '', note: '', color: 'default' }));
      this.selected = { kind: 'node', id };
      this.activeTool = 'select';
      this.drawn.emit();
      return;
    }
    if (done.kind === 'link') {
      const to = under();
      if (!to || to === done.from) return this.redraw.emit(['canvas']);
      const id = nextId('l', this.drawingOpen!.links);
      this.change((drawing) => void drawing.links.push({ id, from: done.from, to, label: '', note: '', style: 'solid', arrow: 'end' }));
      this.selected = { kind: 'link', id };
      this.drawn.emit();
      return;
    }
    if (done.moved) this.commitGesture(done.before);
  }

  /** The link goes the other way. */
  reverse(): void {
    const item = this.current() as DiagramLink | null;
    if (item) this.change(() => void ([item.from, item.to] = [item.to, item.from]));
  }

  setColor(color: Color): void {
    this.setSelected('color', color);
  }

  /** The node goes above ('front') or under the others. */
  reorder(order: Order): void {
    const item = this.current() as DiagramNode | null;
    if (item) this.change((drawing) => void (drawing.nodes = reordered(drawing.nodes, item, order)));
  }

  /** A node goes with its links. */
  deleteSelected(): void {
    if (!this.selected) return;
    const { kind, id } = this.selected;
    this.selected = null;
    this.change((drawing) => {
      if (kind === 'link') drawing.links = drawing.links.filter((entry) => entry.id !== id);
      else {
        drawing.nodes = drawing.nodes.filter((entry) => entry.id !== id);
        drawing.links = drawing.links.filter((entry) => entry.from !== id && entry.to !== id);
      }
    });
  }

  /** The key of the copy is taken from the browser, with a selection or not. */
  takesDuplicateKey(): boolean {
    return true;
  }

  /** Only a node is copied. */
  duplicate(): void {
    if (this.selected?.kind !== 'node') return;
    const item = this.current() as DiagramNode;
    const id = nextId('n', this.drawingOpen!.nodes);
    this.change((drawing) => void drawing.nodes.push(offsetCopy(item, id, this.rules.duplicateOffset)));
    this.selected = { kind: 'node', id };
    this.redraw.emit(['canvas', 'inspector']);
  }

  /** A link does not move. */
  takesArrowKey(): boolean {
    return this.selected?.kind === 'node';
  }

  nudge(direction: readonly [number, number], big: boolean): void {
    if (!this.takesArrowKey()) return;
    const item = this.current() as DiagramNode;
    this.change(() => void Object.assign(item, nudged(item, direction, big)));
  }

  /** A document takes the board's place: false when the person keeps the diagram. */
  async leaveForDocument(): Promise<boolean> {
    // the diagram only: `this.mayLeave` would ask about the document too
    if (!(await super.mayLeave())) return false;
    this.drop();
    this.#address.hide();
    this.redraw.emit(['side']);
    return true;
  }

  // while a document is open, the board is the document's
  override areaChanged(): void {
    if (!this.#documents.isOpen()) super.areaChanged();
  }

  protected override async mayLeave(): Promise<boolean> {
    if (!(await super.mayLeave())) return false;
    return !this.#documents.dirty() || this.#questions.confirmLeaveDocument();
  }

  protected override opened(id: string | null): void {
    super.opened(id);
    this.#documents.close();
  }

  protected override afterChange(): void {
    if (this.selected && !this.current()) this.selected = null;
  }

  protected normalized(drawing: Diagram, today: string): Diagram {
    return normalize(drawing, null, today);
  }

  protected newDrawing(id: string, title: string): NewDiagram {
    return { id, title, ...NEW_DIAGRAM_SIZE, note: '', nodes: [], links: [] };
  }

  // the open diagram is taken as saved (DT-135)
  protected forgetAfterCreate(): void {
    this.keepAsSaved();
  }

}
