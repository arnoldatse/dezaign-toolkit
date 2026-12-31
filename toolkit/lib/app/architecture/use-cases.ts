// What the person does with the diagrams only.
import type { ListedShape, ShapeRepository } from './ports.js';

export class ListShapesUseCase {
  readonly #shapes: ShapeRepository;

  constructor(shapes: ShapeRepository) {
    this.#shapes = shapes;
  }

  execute(): Promise<ListedShape[]> {
    return this.#shapes.list();
  }
}
