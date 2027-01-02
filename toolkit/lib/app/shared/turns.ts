// Writes made one at a time, in the order asked. One that fails does not hold the next.

export class Turns {
  #last: Promise<unknown> = Promise.resolve();
  #asked = 0;

  /** How many writes have been asked: a read that sees it change may hold what was there before one of them. */
  get asked(): number {
    return this.#asked;
  }

  run<Result>(write: () => Promise<Result>): Promise<Result> {
    this.#asked += 1;
    const turn = this.#last.then(write);
    this.#last = turn.catch(() => {});
    return turn;
  }
}
