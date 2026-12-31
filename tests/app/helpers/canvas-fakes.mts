// In-memory fakes of the ports of the two canvases (CR-16: no more than each port promises; the contract suite runs on the
// repository). Each shares one `log`, so that a test reads the order of what was asked.
import type { ArchitectureDocuments, DiagramAddress, DiagramQuestions, ListedShape, ShapeRepository } from '../../../dist/toolkit/lib/app/architecture/ports.js';
import type { AskedName, CanvasRepository } from '../../../dist/toolkit/lib/app/shared/canvas/ports.js';
import { RefusedError, UnreachableError } from '../../../dist/toolkit/lib/app/shared/errors.js';
import type { Today } from '../../../dist/toolkit/lib/app/shared/ports.js';
import type { Server } from './front-fakes.mts';

function unreachable(): never {
  throw new UnreachableError('fetch failed', { cause: new TypeError('fetch failed') });
}

/**
 * Keeps the drawings by id; a saved one with no title is given back with its id for title, as the server writes it. `row`
 * makes the list's row of a drawing.
 */
export class FakeCanvasRepository<Doc extends { id: string; title: string }, New extends { id: string; title: string }, Row extends { id: string }> implements CanvasRepository<Doc, Row, New> {
  server: Server = 'up';
  readonly drawings = new Map<string, Doc>();
  readonly log: unknown[][];
  /** runs while a save is on its way */
  duringSave: () => void = () => {};

  readonly #row: (drawing: Doc) => Row;

  constructor(row: (drawing: Doc) => Row, log: unknown[][] = []) {
    this.#row = row;
    this.log = log;
  }

  add(drawing: Doc) {
    this.drawings.set(drawing.id, structuredClone(drawing));
  }

  #answer() {
    if (this.server === 'down') unreachable();
    if (this.server === 'refusing') throw new RefusedError('No.');
    if (this.server === 'unreadable') throw new SyntaxError('Unexpected token');
  }

  // a write whose answer is not read
  #written() {
    if (this.server === 'down') unreachable();
    if (this.server === 'refusing') throw new RefusedError('No.');
  }

  #rows() {
    return [...this.drawings.values()].map(this.#row);
  }

  async listAtStart() {
    this.log.push(['list at start']);
    if (this.server === 'unreadable') throw new SyntaxError('Unexpected token');
    return this.server === 'up' ? this.#rows() : [];
  }

  async list() {
    this.log.push(['list']);
    if (this.server === 'down') unreachable();
    if (this.server === 'unreadable') throw new SyntaxError('Unexpected token');
    return this.#rows();
  }

  async read(id: string) {
    this.log.push(['read', id]);
    if (this.server === 'refusing') return null;
    this.#answer();
    const found = this.drawings.get(id);
    return found ? structuredClone(found) : null;
  }

  async save(drawing: Doc) {
    this.log.push(['save', drawing.id]);
    this.#answer();
    // the body is written before the server answers
    const written = { ...structuredClone(drawing), title: drawing.title || drawing.id };
    this.duringSave();
    this.drawings.set(written.id, written);
    return structuredClone(written);
  }

  async create(drawing: New) {
    this.log.push(['create', structuredClone(drawing)]);
    this.#written();
    this.drawings.set(drawing.id, structuredClone(drawing) as unknown as Doc);
  }

  async move(from: string, to: string) {
    this.log.push(['move', from, to]);
    this.#written();
    const found = this.drawings.get(from);
    if (!found || this.drawings.has(to)) throw new RefusedError('No.');
    this.drawings.delete(from);
    this.drawings.set(to, { ...found, id: to });
  }

  async remove(id: string) {
    this.log.push(['remove', id]);
    if (this.server === 'down') unreachable();
    if (this.server === 'up') this.drawings.delete(id);
  }
}

export class FakeShapes implements ShapeRepository {
  server: Server = 'up';
  shapes: ListedShape[] = [];
  readonly log: unknown[][];

  constructor(log: unknown[][] = []) {
    this.log = log;
  }

  async list() {
    this.log.push(['shapes']);
    if (this.server === 'down') unreachable();
    if (this.server === 'unreadable') throw new SyntaxError('Unexpected token');
    return this.shapes;
  }
}

/** The person, the address and the documents of a canvas. */
export class FakeCanvasQuestions implements DiagramQuestions {
  leave = true;
  leaveDocument = true;
  remove = true;
  name: AskedName | null = null;
  /** runs while the person is asked about a removal */
  duringConfirmDelete: () => unknown = () => {};
  readonly log: unknown[][];

  constructor(log: unknown[][] = []) {
    this.log = log;
  }

  async confirmLeave() {
    this.log.push(['confirm leave']);
    return this.leave;
  }

  async confirmLeaveDocument() {
    this.log.push(['confirm leave document']);
    return this.leaveDocument;
  }

  async confirmDelete(id: string) {
    this.log.push(['confirm delete', id]);
    await this.duringConfirmDelete();
    return this.remove;
  }

  async askNew(folders: readonly string[], folder: string) {
    this.log.push(['ask new', [...folders], folder]);
    return this.name;
  }
}

export class FakeAddress implements DiagramAddress {
  readonly log: unknown[][];

  constructor(log: unknown[][] = []) {
    this.log = log;
  }

  show(id: string | null) {
    this.log.push(['address', id]);
  }

  hide() {
    this.log.push(['address hidden']);
  }
}

export class FakeDocuments implements ArchitectureDocuments {
  opened = false;
  changed = false;
  readonly log: unknown[][];

  constructor(log: unknown[][] = []) {
    this.log = log;
  }

  isOpen() {
    return this.opened;
  }

  dirty() {
    return this.changed;
  }

  close() {
    this.log.push(['documents closed']);
    this.opened = false;
  }
}

export class FakeToday implements Today {
  date = '2026-12-29';

  today() {
    return this.date;
  }
}
