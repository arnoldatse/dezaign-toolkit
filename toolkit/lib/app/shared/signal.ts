// What a ViewModel tells its view (plan DT-19b, D6): which part to draw again, or what happened.

export class Signal<Value> {
  readonly #listeners = new Set<(value: Value) => void>();

  /** Gives the function that removes the listener. */
  on(listener: (value: Value) => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }

  /** Calls the listeners at once, in the order they came; what one throws reaches the caller. */
  emit(value: Value): void {
    for (const listener of this.#listeners) listener(value);
  }
}
