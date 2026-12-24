// What the person does with the folders of a list.
import type { FolderRepository } from './ports.js';

export class ListFoldersUseCase {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(area: string, space: string): Promise<string[]> {
    return this.#folders.list(area, space);
  }
}

export class CreateFolderUseCase {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(area: string, space: string, path: string): Promise<string> {
    return this.#folders.create(area, space, path);
  }
}

export class RenameFolderUseCase {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(area: string, space: string, path: string, to: string): Promise<void> {
    return this.#folders.rename(area, space, path, to);
  }
}

export class DeleteFolderUseCase {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(area: string, space: string, path: string): Promise<void> {
    return this.#folders.remove(area, space, path);
  }
}

export class MoveItemUseCase {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(area: string, space: string, id: string, to: string): Promise<string> {
    return this.#folders.moveItem(area, space, id, to);
  }
}
