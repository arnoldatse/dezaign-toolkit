// What the Edit mode does with the design.
import type { StyleDeclaration, StyleRepository, TextReading, TextRepository, TextWrite } from './ports.js';

export class SetStyleUseCase {
  readonly #styles: StyleRepository;

  constructor(styles: StyleRepository) {
    this.#styles = styles;
  }

  execute(declaration: StyleDeclaration): Promise<void> {
    return this.#styles.write(declaration);
  }
}

export class ReadTextUseCase {
  readonly #texts: TextRepository;

  constructor(texts: TextRepository) {
    this.#texts = texts;
  }

  execute(key: string, space: string): Promise<TextReading> {
    return this.#texts.read(key, space);
  }
}

export class SetTextUseCase {
  readonly #texts: TextRepository;

  constructor(texts: TextRepository) {
    this.#texts = texts;
  }

  execute(text: TextWrite): Promise<void> {
    return this.#texts.write(text);
  }
}
