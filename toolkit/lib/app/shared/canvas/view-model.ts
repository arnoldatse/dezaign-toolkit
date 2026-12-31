// What a canvas does with its drawings, the same for the wireframes and the architecture diagrams: the list, the open
// drawing and its save, what is selected, the tool, the zoom, Undo and Redo. Where the two screens differ, the difference is
// a rule given to the constructor or a method a canvas overrides. The gestures of the pointer are those of each canvas.
// The `!`: what acts on a drawing is asked only while one is open.
import { cleanId, followedId, folderOf, freeId, joinFolder } from '../../../core/folder-tree.js';
import type { FolderChange } from '../../../core/folder-tree.js';
import type { Size } from '../../../core/view-zoom.js';
import type { ListFoldersUseCase } from '../../folders/use-cases.js';
import { RefusedError } from '../errors.js';
import type { Notifier, Today } from '../ports.js';
import { Signal } from '../signal.js';
import { History } from './history.js';
import type { CanvasAddress, CanvasQuestions } from './ports.js';
import type { CreateCanvasUseCase, DeleteCanvasUseCase, ListCanvasesAtStartUseCase, ListCanvasesUseCase, MoveCanvasUseCase, ReadCanvasUseCase, SaveCanvasUseCase } from './use-cases.js';
import { CanvasZoom } from './zoom.js';

/** The parts of the screen that are drawn apart. */
export type Part = 'side' | 'bar' | 'canvas' | 'inspector';
/** The four of them: the title of the page follows too. */
export const ALL_PARTS: readonly Part[] = Object.freeze(['side', 'bar', 'canvas', 'inspector'] as const);
const CHANGED: readonly Part[] = Object.freeze(['canvas', 'inspector', 'bar'] as const);
const SETTLED: readonly Part[] = Object.freeze(['side', 'bar', 'canvas'] as const);

export interface CanvasRules {
  /** the part whose folders are listed */
  area: string;
  /** "Fit" never zooms past this */
  fitLimit: number;
  /** how far a copy is put, both ways, in board units */
  duplicateOffset: number;
  /** the smallest side of what is drawn by a drag, in board units */
  smallest: number;
  /** what is drawn again while a text is typed */
  typingParts: readonly Part[];
  /** the keys of the notices */
  texts: { notSaved: string; saved: string; deleted: string };
  /** how the person reads the files of a saved drawing */
  files(id: string): string;
  /** how the person reads where a drawing moved */
  place(id: string): string;
}

export interface CanvasDependencies<Doc, Row, New> {
  listAtStart: Pick<ListCanvasesAtStartUseCase<Row>, 'execute'>;
  list: Pick<ListCanvasesUseCase<Row>, 'execute'>;
  read: Pick<ReadCanvasUseCase<Doc>, 'execute'>;
  save: Pick<SaveCanvasUseCase<Doc>, 'execute'>;
  create: Pick<CreateCanvasUseCase<New>, 'execute'>;
  move: Pick<MoveCanvasUseCase, 'execute'>;
  remove: Pick<DeleteCanvasUseCase, 'execute'>;
  listFolders: Pick<ListFoldersUseCase, 'execute'>;
  questions: CanvasQuestions;
  address: CanvasAddress;
  today: Today;
  notifier: Notifier;
}

/** `Tool`: the tools of one canvas, besides Select, which both have. */
export abstract class CanvasViewModel<Doc extends { id: string; width: number; height: number }, Selection, Row extends { id: string }, New, Tool extends string> {
  /** these parts are to be drawn again */
  readonly redraw = new Signal<readonly Part[]>();
  /** the drawing was saved: every part is to be drawn again, the field being typed in keeping the focus and the caret */
  readonly written = new Signal<void>();
  /** an element was just drawn: every part is to be drawn again, then its text field takes the focus */
  readonly drawn = new Signal<void>();

  protected drawingOpen: Doc | null = null;
  protected selected: Selection | null = null;
  protected activeTool: Tool | 'select' = 'select';
  protected readonly history = new History();
  protected readonly rules: CanvasRules;
  readonly #dependencies: CanvasDependencies<Doc, Row, New>;
  #rows: Row[] = [];
  #folders: string[] = [];
  #saved = '';
  readonly #zoom: CanvasZoom;

  constructor(rules: CanvasRules, dependencies: CanvasDependencies<Doc, Row, New>) {
    this.rules = rules;
    this.#zoom = new CanvasZoom(rules.fitLimit);
    this.#dependencies = dependencies;
  }

  /** What the selection names; null when it names nothing. */
  abstract current(): object | null;
  /** Removes what is selected. */
  abstract deleteSelected(): void;
  /** Copies what is selected, and selects the copy. */
  abstract duplicate(): void;
  /** Whether the key of the copy is kept from the browser. */
  abstract takesDuplicateKey(): boolean;
  /** Whether an arrow key moves what is selected, and is kept from the browser. */
  abstract takesArrowKey(): boolean;
  /** An arrow key moves what is selected by one unit, or by a grid step with `big`. */
  abstract nudge(direction: readonly [number, number], big: boolean): void;
  /** A drawing as it is saved, dated when it has no date. */
  protected abstract normalized(drawing: Doc, today: string): Doc;
  /** What is written to make a drawing. */
  protected abstract newDrawing(id: string, title: string, slug: string): New;
  /** A drawing was made: what becomes of the open one before the new one is opened. */
  protected abstract forgetAfterCreate(): void;

  get drawing(): Doc | null {
    return this.drawingOpen;
  }

  get selection(): Selection | null {
    return this.selected;
  }

  get tool(): Tool | 'select' {
    return this.activeTool;
  }

  get rows(): readonly Row[] {
    return this.#rows;
  }

  get folders(): readonly string[] {
    return this.#folders;
  }

  get zoom(): number {
    return this.#zoom.value;
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get dirty(): boolean {
    return Boolean(this.drawingOpen) && JSON.stringify(this.drawingOpen) !== this.#saved;
  }

  /** Leaving the page would lose something. */
  get unsaved(): boolean {
    return this.dirty;
  }

  /** Reads the list, then its folders. */
  async load(): Promise<void> {
    this.#rows = await this.#dependencies.listAtStart.execute();
    this.#folders = await this.#listFolders();
  }

  /** The folders made elsewhere (a new drawing in a new folder, an agent): the list is drawn again when they changed. */
  async refreshFolders(): Promise<void> {
    const fresh = await this.#listFolders();
    if (JSON.stringify(fresh) === JSON.stringify(this.#folders)) return;
    this.#folders = fresh;
    this.redraw.emit(['side']);
  }

  /** Opens a drawing, or none; false when the person keeps what is open. */
  async open(id: string | null): Promise<boolean> {
    if (!(await this.mayLeave())) return false;
    this.drawingOpen = id ? await this.#dependencies.read.execute(id) : null;
    this.#saved = JSON.stringify(this.drawingOpen);
    this.selected = null;
    this.history.clear();
    this.#zoom.fit();
    this.opened(this.drawingOpen?.id ?? null);
    this.redraw.emit(ALL_PARTS);
    return true;
  }

  async save(): Promise<void> {
    const drawing = this.drawingOpen;
    if (!drawing) return;
    const written = await this.#said(() => this.#dependencies.save.execute(drawing));
    if (!written) return;
    this.drawingOpen = written.value;
    this.#saved = JSON.stringify(this.drawingOpen);
    this.#rows = await this.#dependencies.list.execute();
    this.written.emit();
    this.#dependencies.notifier.say({ key: this.rules.texts.saved, params: { files: this.rules.files(this.drawingOpen.id) } });
  }

  /** Makes a drawing, asked in `inFolder` or in the folder of the open one, and opens it. */
  async create(inFolder?: string): Promise<void> {
    const asked = await this.#dependencies.questions.askNew(this.#folders, inFolder ?? (this.drawingOpen ? folderOf(this.drawingOpen.id) : ''));
    if (!asked) return;
    const id = freeId(joinFolder(asked.folder, asked.slug), this.#rows.map((row) => row.id));
    if (!(await this.#said(() => this.#dependencies.create.execute(this.newDrawing(id, asked.title, asked.slug))))) return;
    this.#rows = await this.#dependencies.list.execute();
    this.forgetAfterCreate();
    await this.open(id);
  }

  /** Moves or renames the open drawing to what was typed; its id holds its folders. */
  async move(typed: string): Promise<void> {
    const to = cleanId(typed);
    if (!to || to === this.drawingOpen!.id) return;
    if (this.dirty) await this.save();
    if (!(await this.#said(() => this.#dependencies.move.execute(this.drawingOpen!.id, to)))) return;
    this.#rows = await this.#dependencies.list.execute();
    this.keepAsSaved();
    await this.open(to);
    this.#dependencies.notifier.say({ key: 'docs.moved', params: { path: this.rules.place(to) }, tone: 'info' });
  }

  async remove(): Promise<void> {
    const { id } = this.drawingOpen!;
    if (!(await this.#dependencies.questions.confirmDelete(id))) return;
    await this.#dependencies.remove.execute(id);
    this.#rows = await this.#dependencies.list.execute();
    this.keepAsSaved();
    await this.open(this.#rows[0]?.id ?? null);
    this.#dependencies.notifier.say({ key: this.rules.texts.deleted, tone: 'info' });
  }

  /** Before a drawing moves with its folder: the open one is saved. */
  async beforeMove(id: string): Promise<void> {
    if (id === this.drawingOpen?.id && this.dirty) await this.save();
  }

  /** A folder or a drawing was made, moved or deleted: the lists are read again, a moved open drawing is followed. */
  async foldersChanged(change: FolderChange): Promise<void> {
    this.#rows = await this.#dependencies.list.execute();
    this.#folders = await this.#listFolders();
    const followed = followedId(this.drawingOpen?.id, change);
    if (!followed) return this.redraw.emit(['side']);
    this.keepAsSaved();
    await this.open(followed);
  }

  /** Every change goes through here: the state before it can be taken back. */
  change(apply: (drawing: Doc) => void): void {
    this.history.record(JSON.stringify(this.drawingOpen));
    apply(this.drawingOpen!);
    this.#normalize();
    this.afterChange();
    this.redraw.emit(CHANGED);
  }

  /**
   * A text being typed in what is selected or in the drawing; `first` for the first key of the field. With nothing to type
   * in, nothing happens: the view marks its field only when there is.
   */
  type(owner: 'selection' | 'drawing', key: string, value: string, first: boolean): void {
    const target: object | null = owner === 'selection' ? this.current() : this.drawingOpen;
    if (!target) return;
    if (first) this.history.recordGesture(JSON.stringify(this.drawingOpen));
    Object.assign(target, { [key]: this.typedValue(key, value) });
    this.redraw.emit(this.rules.typingParts);
  }

  /** A field of a typed text was left: the drawing is cleaned, the inspector is not drawn again. */
  settle(): void {
    this.#normalize();
    this.redraw.emit(SETTLED);
  }

  /** A field of what is selected was set. */
  setSelected(key: string, value: unknown): void {
    const item = this.current();
    if (item) this.change(() => void Object.assign(item, { [key]: value }));
  }

  /** A field of the drawing was set. */
  setDrawing(key: string, value: unknown): void {
    this.change((drawing) => void Object.assign(drawing, { [key]: value }));
  }

  undo(): void {
    this.#restore(this.history.undo(JSON.stringify(this.drawingOpen)));
  }

  redo(): void {
    this.#restore(this.history.redo(JSON.stringify(this.drawingOpen)));
  }

  pickTool(tool: Tool | 'select'): void {
    this.activeTool = tool;
    this.redraw.emit(['bar', 'canvas']);
  }

  /** Back to the Select tool, nothing selected. */
  escape(): void {
    this.activeTool = 'select';
    this.selected = null;
    this.redraw.emit(ALL_PARTS);
  }

  /**
   * Before the board is drawn: the zoom that shows it whole in the area while "Fit" is on; gives the zoom to draw with.
   * `measure` gives the area, and is called only when the zoom follows it.
   */
  fitTo(measure: () => Size): number {
    return this.#zoom.fitTo(measure, this.drawingOpen);
  }

  /** The zoom buttons: in (> 0), out (< 0) or fit (0). */
  zoomBy(direction: number, area: Size): void {
    this.#zoom.by(direction, area, this.drawingOpen);
    this.redraw.emit(['bar', 'canvas']);
  }

  /** The area of the board changed: "Fit" follows it. */
  areaChanged(): void {
    if (this.drawingOpen && this.#zoom.fitted) this.redraw.emit(['canvas', 'bar']);
  }

  /** What is open may be left: asked only when it has changes not saved. */
  protected async mayLeave(): Promise<boolean> {
    return !this.dirty || this.#dependencies.questions.confirmLeave();
  }

  /** A drawing, or none, was opened. */
  protected opened(id: string | null): void {
    this.#dependencies.address.show(id);
  }

  /** A move or a resize ended: the state before it can be taken back. */
  protected commitGesture(before: string): void {
    this.history.recordGesture(before);
    this.redraw.emit(['bar', 'inspector']);
  }

  /** After a change, before it is drawn. */
  protected afterChange(): void {}

  /** What a typed text puts in its field. */
  protected typedValue(_key: string, value: string): unknown {
    return value;
  }

  /** The open drawing is taken as saved: leaving it asks nothing. */
  protected keepAsSaved(): void {
    this.#saved = JSON.stringify(this.drawingOpen);
  }

  /** The open drawing is dropped, nothing being left to ask. */
  protected drop(): void {
    this.drawingOpen = null;
    this.#saved = '';
  }

  #normalize() {
    this.drawingOpen = this.normalized(this.drawingOpen!, this.#dependencies.today.today());
  }

  #restore(state: string | null) {
    if (state === null) return;
    this.drawingOpen = JSON.parse(state) as Doc;
    if (!this.current()) this.selected = null;
    this.redraw.emit(ALL_PARTS);
  }

  #listFolders() {
    return this.#dependencies.listFolders.execute(this.rules.area, '');
  }

  // what the write gives, or null once its refusal is said; a server that cannot be reached is not said (DT-127)
  async #said<Value>(write: () => Promise<Value>): Promise<{ value: Value } | null> {
    try {
      return { value: await write() };
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error;
      this.#dependencies.notifier.say({ key: this.rules.texts.notSaved, params: { error: error.message }, tone: 'danger' });
      return null;
    }
  }
}
