// The spaces of the design tree: what the person asks of them.
import { cleanFolder, joinFolder, nameOf } from '../../core/folder-tree.js';
import { slug } from '../../core/slug.js';
import type { Preferences, TabMemory } from '../preferences/ports.js';
import { withOpen } from '../shared/closed.js';
import { moveNote } from '../shared/move-note.js';
import type { Notifier } from '../shared/ports.js';
import { Signal } from '../shared/signal.js';
import type { EntryMove, SpaceQuestions, SpaceWording } from './ports.js';
import type { CreateSpaceSpecUseCase, CreateSpaceUseCase, DeleteSpaceUseCase, MoveEntryUseCase, RenameSpaceUseCase } from './use-cases.js';

export interface SpacesDependencies {
  createSpace: CreateSpaceUseCase;
  renameSpace: RenameSpaceUseCase;
  deleteSpace: DeleteSpaceUseCase;
  createSpec: CreateSpaceSpecUseCase;
  moveEntry: MoveEntryUseCase;
  questions: SpaceQuestions;
  wording: SpaceWording;
  preferences: Pick<Preferences, 'closedSpaces' | 'setClosedSpaces'>;
  tab: Pick<TabMemory, 'spaceNote' | 'setSpaceNote' | 'clearSpaceNote'>;
  notifier: Notifier;
}

export class SpacesViewModel {
  /** design.json changed: the screen is to be read and drawn again */
  readonly changed = new Signal<void>();

  readonly #dependencies: SpacesDependencies;

  constructor(dependencies: SpacesDependencies) {
    this.#dependencies = dependencies;
  }

  closedSpaces(): Set<string> {
    return this.#dependencies.preferences.closedSpaces();
  }

  setOpen(space: string, open: boolean): void {
    this.#dependencies.preferences.setClosedSpaces(withOpen(this.closedSpaces(), space, open));
  }

  /** What the last move said, once: null when there is nothing to show. */
  takeNote(): string | null {
    const note = this.#dependencies.tab.spaceNote();
    if (!note) return null;
    this.#dependencies.tab.clearSpaceNote();
    return note;
  }

  /** A new space inside `parent` ('' for the root). */
  create(parent: string): Promise<void> {
    return this.#run(async () => {
      const name = await this.#dependencies.questions.askName(parent);
      const folder = name && slug(nameOf(name));
      if (!folder) return;
      await this.#dependencies.createSpace.execute(joinFolder(parent, folder), nameOf(name).trim());
      this.changed.emit();
    });
  }

  rename(id: string, currentTitle: string | undefined): Promise<void> {
    return this.#run(async () => {
      const title = await this.#dependencies.questions.askTitle(currentTitle ?? '');
      if (!title) return;
      const path = await this.#dependencies.questions.askPath(id);
      const to = path && cleanFolder(path);
      if (!to) return;
      await this.#dependencies.renameSpace.execute({ id, title, currentTitle, to });
      this.changed.emit();
    });
  }

  delete(id: string): Promise<void> {
    return this.#run(async () => {
      if (!(await this.#dependencies.questions.confirmDelete(id))) return;
      await this.#dependencies.deleteSpace.execute(id);
      this.changed.emit();
    });
  }

  createSpec(id: string): Promise<void> {
    return this.#run(async () => {
      await this.#dependencies.createSpec.execute(id);
      this.changed.emit();
    });
  }

  move(move: EntryMove): Promise<void> {
    return this.#run(async () => {
      const moved = await this.#dependencies.moveEntry.execute(move);
      const { key, n } = moveNote(moved);
      this.#dependencies.tab.setSpaceNote(this.#dependencies.wording.movedNote(key, move.to, n));
      this.changed.emit();
    });
  }

  async #run(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      this.#dependencies.notifier.say({ key: 'spaces.failed', params: { error: (error as Error).message }, tone: 'danger' });
    }
  }
}
