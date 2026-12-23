// What compiling a design's TypeScript needs from the outside (the adapter drives the TypeScript compiler). Types only.
import type { ScriptProblem } from '../../core/scripts.mjs';

/** A source to compile; `path` (relative to the design folder) only names it: nothing is read from there. */
export interface ScriptSource {
  path: string;
  text: string;
}

/** The JavaScript of a source, or why there is none (then every problem has the path given). */
export type CompiledScript = { code: string } | { problems: ScriptProblem[] };

export interface ScriptCompiler {
  /**
   * Compiles one source, from its text alone (its imports are not read; syntax only, not types). A source that does not
   * compile gives `problems` (at least one, `line` from 1), never a rejection. Rejects with `compiler-missing` or
   * `compiler-silent` (app/scripts/errors.mts) when there is no compiler to answer.
   * Calls may overlap, each gets the answer of its own source. It always settles in a bounded time: `compiler-silent` when
   * the compiler does not answer in time. A call still in flight when `close` is called rejects with `compiler-silent`, and
   * so does every later call, which starts nothing.
   */
  compile: (source: ScriptSource) => Promise<CompiledScript>;
  /** Stops the compiler for good, and waits for its end. Also when it never started, or twice. */
  close: () => Promise<void>;
}
