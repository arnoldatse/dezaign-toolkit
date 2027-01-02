// The folders of one list, or of one section of the design tree: what the person asks of them.
import { cleanFolder, isIgnoredDrop, joinFolder, nameOf } from '../../core/folder-tree.js';
import type { FolderChange } from '../../core/folder-tree.js';
import type { Preferences } from '../preferences/ports.js';
import { withOpen } from '../shared/closed.js';
import type { Notifier } from '../shared/ports.js';
import { Signal } from '../shared/signal.js';
import type { FolderQuestions, FolderWording } from './ports.js';
import type { CreateFolderUseCase, DeleteFolderUseCase, MoveItemUseCase, RenameFolderUseCase } from './use-cases.js';

export interface FoldersContext {
  area: string;
  /** '' or absent: the shared space */
  space?: string | undefined;
  /** before an item moves (the screen saves the open one) */
  beforeMove?: ((id: string) => unknown) | undefined;
  /** makes a move when the writes of the screen allow it; what it moved is said before it ends */
  inTurn?: ((move: () => Promise<void>) => Promise<void>) | undefined;
}

export interface FoldersDependencies {
  createFolder: CreateFolderUseCase;
  renameFolder: RenameFolderUseCase;
  deleteFolder: DeleteFolderUseCase;
  moveItem: MoveItemUseCase;
  questions: FolderQuestions;
  wording: FolderWording;
  preferences: Pick<Preferences, 'closedFolders' | 'setClosedFolders'>;
  notifier: Notifier;
}

export class FoldersViewModel {
  /** what was made, moved or deleted: the list is to be drawn again */
  readonly changed = new Signal<FolderChange>();
  /** the folder a new item is asked in ('' for the root) */
  readonly newItem = new Signal<string>();
  readonly #space: string;
  readonly #closedArea: string;

  readonly #context: FoldersContext;
  readonly #dependencies: FoldersDependencies;

  constructor(context: FoldersContext, dependencies: FoldersDependencies) {
    this.#context = context;
    this.#dependencies = dependencies;
    this.#space = context.space ?? '';
    this.#closedArea = this.#space ? `${context.area}:${this.#space}` : context.area;
  }

  closedFolders(): Set<string> {
    return this.#dependencies.preferences.closedFolders(this.#closedArea);
  }

  setOpen(folder: string, open: boolean): void {
    this.#dependencies.preferences.setClosedFolders(this.#closedArea, withOpen(this.closedFolders(), folder, open));
  }

  addItem(folder: string): Promise<void> {
    return this.#run(async () => this.newItem.emit(folder));
  }

  create(parent: string): Promise<void> {
    return this.#run(async () => {
      const name = await this.#dependencies.questions.askName(parent);
      const slug = name && cleanFolder(name);
      if (!slug) return;
      const folder = await this.#dependencies.createFolder.execute(this.#context.area, this.#space, joinFolder(parent, slug));
      this.#dependencies.notifier.say({ key: 'folders.created', params: { folder } });
      this.changed.emit({});
    });
  }

  rename(from: string): Promise<void> {
    return this.#run(async () => {
      const typed = await this.#dependencies.questions.askPath(from);
      const to = typed && cleanFolder(typed);
      if (!to || to === from) return;
      await this.#moveFolder(from, to);
    });
  }

  delete(path: string): Promise<void> {
    return this.#run(async () => {
      if (!(await this.#dependencies.questions.confirmDelete(path))) return;
      await this.#dependencies.deleteFolder.execute(this.#context.area, this.#space, path);
      this.changed.emit({});
    });
  }

  /** An item dropped on the folder `into`; `from` is the folder it is drawn in. */
  dropItem(id: string, from: string, into: string): Promise<void> {
    return this.#run(async () => {
      if (from === into) return;
      await this.#context.beforeMove?.(id);
      await this.#inTurn(async () => {
        const moved = await this.#dependencies.moveItem.execute(this.#context.area, this.#space, id, into);
        this.#dependencies.notifier.say({ key: 'folders.moved', params: { folder: into || this.#dependencies.wording.rootName() }, tone: 'info' });
        this.changed.emit({ from: id, to: moved });
      });
    });
  }

  dropFolder(from: string, into: string): Promise<void> {
    return this.#run(async () => {
      const to = joinFolder(into, nameOf(from));
      if (isIgnoredDrop(to, from)) return;
      await this.#moveFolder(from, to);
    });
  }

  #moveFolder(from: string, to: string) {
    return this.#inTurn(async () => {
      await this.#dependencies.renameFolder.execute(this.#context.area, this.#space, from, to);
      this.changed.emit({ from, to, folder: true });
    });
  }

  #inTurn(move: () => Promise<void>) {
    return this.#context.inTurn ? this.#context.inTurn(move) : move();
  }

  // every failure of what the person asked is said; what a listener does later is its own (DT-132)
  async #run(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      this.#dependencies.notifier.say({ key: 'folders.failed', params: { error: (error as Error).message }, tone: 'danger' });
    }
  }
}
