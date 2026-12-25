// The board: the space shown, the filters, the view of the canvas (moved and zoomed) and a card moved into another space.
import { ALL_CARDS, ALL_SPACES, boardSections, filterCounts, inheritedSections, isFiltering, isShown, shownSpace } from '../../core/board-filter.js';
import type { FilterCounts, FilteredCard } from '../../core/board-filter.js';
import type { DesignItem, SpecItem } from '../../core/design-items.js';
import { openCount } from '../../core/review-comment.js';
import { DRAG_DISTANCE, KEY_FACTOR, PAN_KEYS, ZOOM_KEYS, ZOOM_LIMITS, ZOOM_STEPS, fitView, nextStep, restoredView, wheelZoom, zoomAround } from '../../core/view-zoom.js';
import type { Size, View } from '../../core/view-zoom.js';
import type { DesignSession, ShellSpace } from '../design/ports.js';
import type { TabMemory } from '../preferences/ports.js';
import { RefusedError } from '../shared/errors.js';
import { keepMoveNote } from '../shared/move-note.js';
import type { Notifier } from '../shared/ports.js';
import { Signal } from '../shared/signal.js';
import type { EntryMove, SpaceWording } from '../spaces/ports.js';
import type { MoveEntryUseCase } from '../spaces/use-cases.js';
import type { BoardQuestions } from './ports.js';

export interface BoardContext {
  session: Pick<DesignSession, 'items' | 'spaces' | 'specs' | 'comments'>;
  /** the space of the address, null when it names none */
  askedSpace: string | null;
}

export interface BoardDependencies {
  moveEntry: MoveEntryUseCase;
  questions: BoardQuestions;
  wording: SpaceWording;
  tab: Pick<TabMemory, 'boardView' | 'setBoardView' | 'boardSpace' | 'setBoardSpace' | 'setSpaceNote'>;
  notifier: Notifier;
}

/** What the plane shows of one space. */
export interface BoardBlock {
  space: ShellSpace;
  sections: ReturnType<typeof boardSections<DesignItem>>;
  spec: SpecItem | undefined;
  inherited: ReturnType<typeof inheritedSections<DesignItem>>;
}

export class BoardViewModel {
  /** the space shown changed: the plane is to be drawn again, then filtered */
  readonly spaceChanged = new Signal<void>();
  /** a filter or the search changed: the cards are to be shown or hidden */
  readonly filtered = new Signal<void>();
  /** the canvas was moved or zoomed */
  readonly viewChanged = new Signal<View>();
  /** the pointer that started to drag the canvas; null when a press ends */
  readonly dragging = new Signal<number | null>();
  /** a card moved: the screen is to be read and drawn again */
  readonly moved = new Signal<void>();

  readonly #context: BoardContext;
  readonly #dependencies: BoardDependencies;
  #filter: string = ALL_CARDS;
  #query = '';
  #space: string;
  #view: View = restoredView(null);
  #drag: { x: number; y: number; startX: number; startY: number; id: number } | null = null;
  #dragged = false;

  constructor(context: BoardContext, dependencies: BoardDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
    this.#space = shownSpace(context.askedSpace ?? dependencies.tab.boardSpace() ?? ALL_SPACES, context.session.spaces);
  }

  get filter(): string {
    return this.#filter;
  }

  /** ALL_SPACES, or the id of the space shown */
  get space(): string {
    return this.#space;
  }

  openCount(path: string): number {
    return openCount(this.#context.session.comments, path);
  }

  /** How many items each filter keeps, on the whole design. */
  counts(): FilterCounts {
    return filterCounts(this.#context.session.items, (path) => this.openCount(path));
  }

  /** A space beside the shared one: the board then offers to choose one and to move a card. */
  hasSeveralSpaces(): boolean {
    return this.#context.session.spaces.length > 1;
  }

  /** There is nothing to show at all: no page, no component and no space but the shared one. */
  isEmpty(): boolean {
    return !this.#context.session.items.length && this.#context.session.spaces.length === 1;
  }

  /** The blocks of the plane: the spaces shown, each with its sections, its spec and, shown alone, what it inherits. */
  blocks(): BoardBlock[] {
    const { items, spaces, specs } = this.#context.session;
    return (this.#space === ALL_SPACES ? spaces : spaces.filter((space) => space.id === this.#space)).map((space) => ({
      space,
      sections: boardSections(items, space.id),
      spec: specs.find((spec) => spec.space === space.id),
      inherited: this.#space !== ALL_SPACES && space.id ? inheritedSections(items, space.id) : [],
    }));
  }

  /** The filter and the search keep this card. */
  shows(card: FilteredCard): boolean {
    return isShown(card, this.#filter, this.#query);
  }

  /** A filter or a search is on. */
  isFiltering(): boolean {
    return isFiltering(this.#filter, this.#query);
  }

  chooseFilter(filter: string): void {
    this.#filter = filter;
    this.filtered.emit();
  }

  search(query: string): void {
    this.#query = query;
    this.filtered.emit();
  }

  resetFilters(): void {
    this.#filter = ALL_CARDS;
    this.#query = '';
    this.filtered.emit();
  }

  chooseSpace(space: string): void {
    this.#space = space;
    this.#dependencies.tab.setBoardSpace(space);
    this.spaceChanged.emit();
  }

  /** Asks where a page or a component goes and moves it there; only a refusal is said, another failure reaches the caller. */
  async moveToSpace(kind: EntryMove['kind'], id: string, from: string): Promise<void> {
    const to = await this.#dependencies.questions.askSpace(id, from);
    if (to === null || to === from) return;
    try {
      const moved = await this.#dependencies.moveEntry.execute({ kind, id, from, to });
      keepMoveNote(moved, to, this.#dependencies.tab, this.#dependencies.wording);
      this.moved.emit();
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error;
      this.#dependencies.notifier.say({ key: 'spaces.failed', params: { error: error.message }, tone: 'danger' });
    }
  }

  /** Takes back the view this tab kept; throws when what is kept cannot be read. */
  restoreView(): void {
    this.#view = restoredView(this.#dependencies.tab.boardView());
  }

  /** Says where the view is, and keeps it for this tab. */
  showView(): void {
    this.viewChanged.emit(this.#view);
    this.#dependencies.tab.setBoardView(this.#view);
  }

  /** A zoom button: the next step from the centre of the canvas; 0 shows the whole plane. */
  zoomButton(direction: number, canvas: Size, plane: Size): void {
    if (direction === 0) return this.#fit(canvas, plane);
    this.#zoomAtCentre(nextStep(ZOOM_STEPS, this.#view.zoom, direction), canvas);
  }

  /** A turn of the wheel at the point (x, y) of the canvas: it zooms there, or scrolls sideways with Shift. */
  wheel(deltaY: number, shift: boolean, x: number, y: number): void {
    if (shift) {
      // x alone: a kept view is not checked, its y stays as it is
      this.#view = { ...this.#view, x: this.#view.x - deltaY };
      return this.showView();
    }
    this.#zoomAt(wheelZoom(this.#view.zoom, deltaY), x, y);
  }

  /** A key on the focused canvas; a key of PAN_KEYS moves the view, one of ZOOM_KEYS zooms it or shows the whole plane. */
  pressKey(key: string, canvas: Size, plane: Size): void {
    const move = PAN_KEYS[key];
    const is = (keys: readonly string[]) => keys.includes(key);
    if (move) this.#moveBy(...move);
    else if (is(ZOOM_KEYS.in)) this.#zoomAtCentre(this.#view.zoom * KEY_FACTOR, canvas);
    else if (is(ZOOM_KEYS.out)) this.#zoomAtCentre(this.#view.zoom / KEY_FACTOR, canvas);
    else if (is(ZOOM_KEYS.fit)) this.#fit(canvas, plane);
  }

  startDrag(x: number, y: number, pointer: number): void {
    this.#drag = { x: x - this.#view.x, y: y - this.#view.y, startX: x, startY: y, id: pointer };
    this.#dragged = false;
  }

  /** Moves the canvas with the pointer, once it went far enough not to be a click. */
  dragTo(x: number, y: number): void {
    if (!this.#drag) return;
    if (!this.#dragged && Math.hypot(x - this.#drag.startX, y - this.#drag.startY) < DRAG_DISTANCE) return;
    if (!this.#dragged) {
      this.#dragged = true;
      this.dragging.emit(this.#drag.id);
    }
    this.#view = { ...this.#view, x: x - this.#drag.x, y: y - this.#drag.y };
    this.showView();
  }

  endDrag(): void {
    this.#drag = null;
    this.dragging.emit(null);
  }

  /** True once after a drag that moved: its click is not a click on the card under it. */
  takeDragClick(): boolean {
    const dragged = this.#dragged;
    this.#dragged = false;
    return dragged;
  }

  #moveBy(x: number, y: number) {
    this.#view = { ...this.#view, x: this.#view.x + x, y: this.#view.y + y };
    this.showView();
  }

  #zoomAt(zoom: number, x: number, y: number) {
    this.#view = zoomAround(this.#view, zoom, x, y, ZOOM_LIMITS);
    this.showView();
  }

  #zoomAtCentre(zoom: number, canvas: Size) {
    this.#zoomAt(zoom, canvas.width / 2, canvas.height / 2);
  }

  #fit(canvas: Size, plane: Size) {
    this.#view = fitView(canvas, plane, ZOOM_LIMITS.min);
    this.showView();
  }
}
