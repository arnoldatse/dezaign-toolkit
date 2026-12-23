// What checking the types of a design needs from the outside (the adapter drives the TypeScript compiler). Types only.
import type { TypeProblem } from '../../core/check-types.mjs';

/**
 * The sources a type check reads, their text by path. Nothing else is read: an import of any other file is not found, a script
 * the server would serve from the design folder outside ui/ included. An import is looked up as the server does: toolkit/
 * first, then ui/.
 */
export interface TypeCheckInput {
  /** the .ts and .js of ui/ but a .ts its .js hides, by their path in the design folder (ui/…); its .ts are what is checked */
  design: ReadonlyMap<string, string>;
  /** the .js and .d.ts of toolkit/lib, by their path in the toolkit folder (lib/…): what a design imports as /lib/… */
  toolkit: ReadonlyMap<string, string>;
}

export interface TypeChecker {
  /**
   * The type and syntax problems of the design's sources, none when they are sound, in no particular order: the types and the
   * syntax of its .ts, the syntax only of a declaration (.d.ts) and of a .js a .ts imports (never its types, nor anything of a
   * .js no .ts imports). `path` is a key of `design` (design.json for a
   * problem of no file; a problem in a file of `toolkit` is not given), `line` from 1. Rejects with `type-checker-missing` or
   * `type-checker-silent` (app/check/errors.mts) when there is no checker to answer, never an empty list then.
   * Calls may overlap, each gets the answer of its own sources. It always settles in a bounded time: `type-checker-silent`
   * when the checker does not answer in time. A call still in flight when `close` is called rejects with
   * `type-checker-silent`, and so does every later call, which starts nothing.
   */
  check: (input: TypeCheckInput) => Promise<TypeProblem[]>;
  /** Stops the checker for good, and waits for its end. Also when it never started, or twice. */
  close: () => Promise<void>;
}
