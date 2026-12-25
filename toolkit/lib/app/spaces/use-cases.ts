// What the person does with the spaces of the design.
import type { EntryMove, MovedEntry, SpaceRepository } from './ports.js';

export class CreateSpaceUseCase {
  readonly #spaces: SpaceRepository;

  constructor(spaces: SpaceRepository) {
    this.#spaces = spaces;
  }

  execute(id: string, title: string): Promise<void> {
    return this.#spaces.create(id, title);
  }
}

export interface SpaceUpdate {
  id: string;
  title: string;
  /** the title it has now */
  currentTitle: string | undefined;
  /** the path asked */
  to: string;
}

/** Gives a space its new title, then its new path: each one only when it changes. */
export class RenameSpaceUseCase {
  readonly #spaces: SpaceRepository;

  constructor(spaces: SpaceRepository) {
    this.#spaces = spaces;
  }

  async execute({ id, title, currentTitle, to }: SpaceUpdate): Promise<void> {
    if (title !== currentTitle) await this.#spaces.setTitle(id, title);
    if (to !== id) await this.#spaces.rename(id, to);
  }
}

export class DeleteSpaceUseCase {
  readonly #spaces: SpaceRepository;

  constructor(spaces: SpaceRepository) {
    this.#spaces = spaces;
  }

  execute(id: string): Promise<void> {
    return this.#spaces.remove(id);
  }
}

export class CreateSpaceSpecUseCase {
  readonly #spaces: SpaceRepository;

  constructor(spaces: SpaceRepository) {
    this.#spaces = spaces;
  }

  execute(id: string): Promise<void> {
    return this.#spaces.createSpec(id);
  }
}

export class MoveEntryUseCase {
  readonly #spaces: SpaceRepository;

  constructor(spaces: SpaceRepository) {
    this.#spaces = spaces;
  }

  execute(move: EntryMove): Promise<MovedEntry> {
    return this.#spaces.moveEntry(move);
  }
}
