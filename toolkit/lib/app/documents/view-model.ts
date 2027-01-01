// The documents panel: the list in its folders, the open document and its save, its mode and the side last written in, and
// what creates, moves, deletes or shows a canvas in one. The DOM, the two timers and the markup are the view's.
// A save, a move, a delete and an insertion act on the document open when they are asked: after an await another one may be open.
// The `!`: what acts on a document is asked while one is open.
import type { DesignEntry } from '../../core/design-config.js';
import { areaOf, followedPath, folderWithin, moveTarget, newDocumentPath } from '../../core/document-path.js';
import type { DocumentsRoot } from '../../core/document-path.js';
import { folderOf } from '../../core/folder-tree.js';
import type { FolderChange } from '../../core/folder-tree.js';
import { linkTarget } from '../../core/markdown-edit.js';
import { embedSyntax } from '../../core/markdown.js';
import type { ListFoldersUseCase } from '../folders/use-cases.js';
import { RefusedError } from '../shared/errors.js';
import type { Notifier } from '../shared/ports.js';
import { unlessRefused } from '../shared/refusal.js';
import { Signal } from '../shared/signal.js';
import type { DocumentAddress, DocumentEditor, DocumentQuestions, DocumentRow } from './ports.js';
import type { CreateDocumentUseCase, DeleteDocumentUseCase, ListCanvasChoicesUseCase, ListDocumentsUseCase, MoveDocumentUseCase, ReadDocumentUseCase, SaveDocumentUseCase } from './use-cases.js';

export type DocumentMode = 'read' | 'visual' | 'edit';
/** The Markdown field, or the rendered document. */
export type Side = 'source' | 'preview';
/** What is drawn again: `document` is the bar, the document and the inspector, with the title of the page. */
export type DocumentPart = 'list' | 'document' | 'bar' | 'inspector';

export interface DocumentsContext {
  root: DocumentsRoot;
  /** the pages of the design, which a document can show */
  pages: readonly Pick<DesignEntry, 'id' | 'space' | 'title'>[];
  /** asked before the first document is opened in the main area: false keeps what is there */
  onOpen: () => Promise<boolean>;
}

export interface DocumentsDependencies {
  list: Pick<ListDocumentsUseCase, 'execute'>;
  read: Pick<ReadDocumentUseCase, 'execute'>;
  save: Pick<SaveDocumentUseCase, 'execute'>;
  create: Pick<CreateDocumentUseCase, 'execute'>;
  move: Pick<MoveDocumentUseCase, 'execute'>;
  remove: Pick<DeleteDocumentUseCase, 'execute'>;
  canvases: Pick<ListCanvasChoicesUseCase, 'execute'>;
  listFolders: Pick<ListFoldersUseCase, 'execute'>;
  questions: DocumentQuestions;
  address: DocumentAddress;
  editor: DocumentEditor;
  notifier: Notifier;
}

/** The Markdown line of a chosen canvas, and whether it goes into the rendered document or into the Markdown field. */
export interface InsertedEmbed {
  line: string;
  rendered: boolean;
}

export class DocumentsViewModel {
  /** this part is to be drawn again */
  readonly redraw = new Signal<DocumentPart>();
  /** the document was left to the screen: the main area is no longer the panel's; the list is drawn after it */
  readonly closed = new Signal<void>();
  /** the text was read from the rendered document: the Markdown field (unless typed in), the bar and the inspector follow */
  readonly rewritten = new Signal<void>();
  /** a new document is shown in the visual editor: its title takes the selection */
  readonly created = new Signal<void>();

  readonly #context: DocumentsContext;
  readonly #dependencies: DocumentsDependencies;
  #rows: DocumentRow[] = [];
  #folders: string[] = [];
  #doc: { path: string; text: string; saved: string } | null = null;
  #mode: DocumentMode = 'read';
  #side: Side = 'source';
  /** settled once the last document asked for is shown or is not to be */
  #opening: Promise<unknown> = Promise.resolve();

  constructor(context: DocumentsContext, dependencies: DocumentsDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
  }

  get root(): DocumentsRoot {
    return this.#context.root;
  }

  get rows(): readonly DocumentRow[] {
    return this.#rows;
  }

  get folders(): readonly string[] {
    return this.#folders;
  }

  /** The open document; null when there is none. */
  get path(): string | null {
    return this.#doc?.path ?? null;
  }

  get text(): string | null {
    return this.#doc?.text ?? null;
  }

  get mode(): DocumentMode {
    return this.#mode;
  }

  get isOpen(): boolean {
    return Boolean(this.#doc);
  }

  get dirty(): boolean {
    return Boolean(this.#doc) && this.#doc!.text !== this.#doc!.saved;
  }

  /** Whether the toolbar and an insertion act on the rendered document, not on the Markdown field. */
  get writesRendered(): boolean {
    return this.#side === 'preview' || this.#mode !== 'edit';
  }

  /** The person is in this side now. */
  focused(side: Side): void {
    this.#side = side;
  }

  /** Reads the list and its folders, together, then draws the list. */
  async load(): Promise<void> {
    [this.#rows, this.#folders] = await Promise.all([
      this.#dependencies.list.execute(this.#context.root),
      this.#dependencies.listFolders.execute(areaOf(this.#context.root), ''),
    ]);
    this.redraw.emit('list');
  }

  /** Opens a document to read it; false when the person keeps what is there, or when the server refuses it. */
  async open(path: string): Promise<boolean> {
    if (this.dirty && !(await this.#dependencies.questions.confirmLeave())) return false;
    if (!this.#doc && !(await this.#context.onOpen())) return false;
    const shown = this.#show(path);
    this.#opening = shown.catch(() => false);
    return shown;
  }

  async #show(path: string): Promise<boolean> {
    let text: string;
    try {
      text = await this.#dependencies.read.execute(path);
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error;
      // the path, not the text of the server
      this.#dependencies.notifier.say({ key: 'docs.missing', params: { path }, tone: 'danger' });
      return false;
    }
    this.#doc = { path, text, saved: text };
    this.#mode = 'read';
    this.#dependencies.address.show(path);
    this.redraw.emit('list');
    this.#render();
    return true;
  }

  close(): void {
    this.#doc = null;
    this.closed.emit();
    this.redraw.emit('list');
  }

  setMode(mode: DocumentMode): void {
    if (!this.#doc) return;
    this.#dependencies.editor.flush();
    this.#mode = mode;
    this.#render();
  }

  /** The Markdown field holds another text; the preview follows later (the view's timer). */
  type(text: string): void {
    if (!this.#doc) return;
    this.#doc.text = text;
    this.redraw.emit('bar');
  }

  /** What the rendered document, edited, gives back as Markdown. */
  readVisual(text: string): void {
    if (!this.#doc) return;
    this.#doc.text = text;
    this.rewritten.emit();
  }

  /** Writes the document, then reads the list again. A refusal is said; a server out of reach is not (DT-127). */
  async save(): Promise<void> {
    if (!this.#doc) return;
    this.#dependencies.editor.flush();
    const doc = this.#doc;
    const { path, text } = doc;
    if (!(await this.#unlessRefused(() => this.#dependencies.save.execute(path, text)))) return;
    // today (DT-135): what was typed during the write is marked saved with it
    doc.saved = doc.text;
    await this.load();
    this.redraw.emit('bar');
    this.#dependencies.notifier.say({ key: 'docs.saved', params: { path: doc.path } });
  }

  /** Ctrl S: saves only what has changes. */
  async saveChanges(): Promise<void> {
    if (this.dirty) await this.save();
  }

  /** Makes a document, asked in `inFolder` or in the folder of the open one, and opens it in the visual editor. */
  async create(inFolder?: string): Promise<void> {
    const { root } = this.#context;
    const asked = await this.#dependencies.questions.askNew(this.#folders, inFolder ?? folderWithin(root, this.#doc?.path));
    if (!asked?.name) return;
    const path = newDocumentPath(root, asked.folder, asked.name);
    if (!(await this.#unlessRefused(() => this.#dependencies.create.execute(path, `# ${asked.name}\n\n`)))) return;
    await this.load();
    if (!(await this.open(path))) return;
    this.#mode = 'visual';
    this.#render();
    this.created.emit();
  }

  /** Moves or renames the open document to the place typed. */
  async move(typed: string): Promise<void> {
    if (!this.#doc) return;
    const doc = this.#doc;
    const target = moveTarget(this.#context.root, typed);
    if (target === doc.path) return;
    // today (DT-148): a refused save does not stop the move
    if (this.dirty) await this.save();
    const from = doc.path;
    if (!(await this.#unlessRefused(() => this.#dependencies.move.execute(from, target)))) return;
    // the one moved, or the same one read again meanwhile
    if (this.#doc?.path === from) this.#doc.path = target;
    await this.load();
    if (this.#doc?.path === target) {
      this.#dependencies.address.follow(target);
      this.redraw.emit('inspector');
    }
    this.#dependencies.notifier.say({ key: 'docs.moved', params: { path: target }, tone: 'info' });
  }

  /** Deletes the open document after a question, then opens the first one left, or loads the page again. */
  async delete(): Promise<void> {
    const doc = this.#doc;
    if (!doc) return;
    if (!(await this.#dependencies.questions.confirmDelete(doc.path))) return;
    // today (DT-135): a refusal is not heard
    await this.#dependencies.remove.execute(doc.path);
    doc.saved = doc.text;
    await this.load();
    this.#dependencies.notifier.say({ key: 'docs.deleted', tone: 'info' });
    // a document asked for meanwhile is waited for: it is shown, or the deleted one is left all the same
    // and one asked for during that wait too
    for (let waited; waited !== this.#opening; ) await (waited = this.#opening);
    // another document opened meanwhile, or the panel left: nothing else to open
    if (this.#doc?.path !== doc.path) return;
    const next = this.#rows[0]?.path;
    this.#doc = null;
    if (next) await this.open(next);
    else this.#dependencies.address.reload();
  }

  /** Before the folders move an item: the open document is saved first. */
  async beforeItemMove(path: string): Promise<void> {
    if (path === this.#doc?.path && this.dirty) await this.save();
  }

  /** The folders made, moved or deleted something: the list is read again, and the open document followed. */
  async followFolders(change: FolderChange): Promise<void> {
    await this.load();
    if (!this.#doc) return;
    const path = followedPath(this.#context.root, this.#doc.path, change);
    if (path === null) return;
    this.#doc.path = path;
    this.#dependencies.address.follow(path);
    this.redraw.emit('list');
    this.redraw.emit('inspector');
  }

  /**
   * A link of the document was clicked, `command` with Ctrl or ⌘; true when the view keeps the browser from following it.
   * A link to another document opens it here; while the document is written, only with `command`.
   */
  followLink(href: string, command: boolean): boolean {
    if (!this.#doc) return false;
    if (this.#mode !== 'read' && !command) return true;
    const target = linkTarget(this.#doc.path, href);
    if (target === null) return false;
    void this.open(target);
    return true;
  }

  /** The canvas or page the person chooses to show in the document; null when there is none, or when they cancel. */
  async chooseEmbed(): Promise<InsertedEmbed | null> {
    const doc = this.#doc;
    const choices = await this.#dependencies.canvases.execute(this.#context.pages);
    if (!choices.length) {
      this.#dependencies.notifier.say({ key: 'docs.insert-none', tone: 'info' });
      return null;
    }
    const asked = await this.#dependencies.questions.askCanvas(choices);
    // another document meanwhile, or the panel left: the line would go into the wrong one
    if (!asked || this.#doc !== doc) return null;
    const { kind, id, name } = asked.choice;
    const query = kind === 'page' && asked.state ? `?state=${encodeURIComponent(asked.state)}` : '';
    return { line: embedSyntax(kind, id, name, folderOf(doc!.path), query), rendered: this.writesRendered };
  }

  // the document drawn again, in the side its mode starts in
  #render() {
    this.#side = this.#mode === 'edit' ? 'source' : 'preview';
    this.redraw.emit('document');
  }

  #unlessRefused(write: () => Promise<void>) {
    return unlessRefused(write, this.#dependencies.notifier, 'docs.not-saved');
  }
}
