// The states of a drawing that Undo and Redo go through, each one the drawing as a JSON text.

/** The steps a change keeps; a gesture may go past it. */
const LIMIT = 100;

export class History {
  readonly #undo: string[] = [];
  readonly #redo: string[] = [];

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  /** The state before a change: ONE oldest step is dropped when there are more than 100. */
  record(before: string): void {
    this.recordGesture(before);
    if (this.#undo.length > LIMIT) this.#undo.shift();
  }

  /** The state before a move, a resize or a text being typed: no step is dropped (as the screens always did). */
  recordGesture(before: string): void {
    this.#undo.push(before);
    this.#redo.length = 0;
  }

  /** The state to go back to, `current` being kept for Redo; null when there is none, and nothing changes. */
  undo(current: string): string | null {
    return step(this.#undo, this.#redo, current);
  }

  redo(current: string): string | null {
    return step(this.#redo, this.#undo, current);
  }

  clear(): void {
    this.#undo.length = 0;
    this.#redo.length = 0;
  }
}

function step(from: string[], to: string[], current: string): string | null {
  const state = from.pop();
  if (state === undefined) return null;
  to.push(current);
  return state;
}
