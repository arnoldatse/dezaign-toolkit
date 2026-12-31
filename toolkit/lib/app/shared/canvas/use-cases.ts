// What the person does with the drawings of a canvas, the same for the two.
import type { CanvasRepository } from './ports.js';

export class ListCanvasesAtStartUseCase<Row> {
  readonly #repository: Pick<CanvasRepository<never, Row, never>, 'listAtStart'>;

  constructor(repository: Pick<CanvasRepository<never, Row, never>, 'listAtStart'>) {
    this.#repository = repository;
  }

  execute(): Promise<Row[]> {
    return this.#repository.listAtStart();
  }
}

export class ListCanvasesUseCase<Row> {
  readonly #repository: Pick<CanvasRepository<never, Row, never>, 'list'>;

  constructor(repository: Pick<CanvasRepository<never, Row, never>, 'list'>) {
    this.#repository = repository;
  }

  execute(): Promise<Row[]> {
    return this.#repository.list();
  }
}

export class ReadCanvasUseCase<Doc> {
  readonly #repository: Pick<CanvasRepository<Doc, never, never>, 'read'>;

  constructor(repository: Pick<CanvasRepository<Doc, never, never>, 'read'>) {
    this.#repository = repository;
  }

  execute(id: string): Promise<Doc | null> {
    return this.#repository.read(id);
  }
}

export class SaveCanvasUseCase<Doc> {
  readonly #repository: Pick<CanvasRepository<Doc, never, never>, 'save'>;

  constructor(repository: Pick<CanvasRepository<Doc, never, never>, 'save'>) {
    this.#repository = repository;
  }

  execute(drawing: Doc): Promise<Doc> {
    return this.#repository.save(drawing);
  }
}

export class CreateCanvasUseCase<New> {
  readonly #repository: Pick<CanvasRepository<never, never, New>, 'create'>;

  constructor(repository: Pick<CanvasRepository<never, never, New>, 'create'>) {
    this.#repository = repository;
  }

  execute(drawing: New): Promise<void> {
    return this.#repository.create(drawing);
  }
}

export class MoveCanvasUseCase {
  readonly #repository: Pick<CanvasRepository<never, never, never>, 'move'>;

  constructor(repository: Pick<CanvasRepository<never, never, never>, 'move'>) {
    this.#repository = repository;
  }

  execute(from: string, to: string): Promise<void> {
    return this.#repository.move(from, to);
  }
}

export class DeleteCanvasUseCase {
  readonly #repository: Pick<CanvasRepository<never, never, never>, 'remove'>;

  constructor(repository: Pick<CanvasRepository<never, never, never>, 'remove'>) {
    this.#repository = repository;
  }

  execute(id: string): Promise<void> {
    return this.#repository.remove(id);
  }
}
