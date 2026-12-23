// The in-memory fake of the ScriptCompiler port (toolkit/tools/app/scripts/ports.mts). It compiles nothing: the code is the text
// behind a mark, and a line holding "= ;" is a syntax error. `failure`: what `compile` rejects with; `silent`: a compiler that
// does not answer (its time is up at once). It records what it receives.
import { compilerSilentError } from '../../../dist/toolkit/tools/app/scripts/errors.mjs';
import type { ScriptCompiler, ScriptSource } from '../../../dist/toolkit/tools/app/scripts/ports.mjs';

export class FakeCompiler implements ScriptCompiler {
  failure: Error | null;
  silent: boolean;
  closes: number;
  compiled: ScriptSource[];

  constructor({ failure = null, silent = false }: { failure?: Error | null; silent?: boolean } = {}) {
    this.failure = failure;
    this.silent = silent;
    this.closes = 0;
    this.compiled = [];
  }

  async compile(source: ScriptSource) {
    // closed for good: nothing is received
    if (this.closes) throw compilerSilentError();
    this.compiled.push(source);
    if (this.failure) throw this.failure;
    // the answer comes later: a close in between loses it
    await null;
    if (this.silent || this.closes) throw compilerSilentError();
    const problems = source.text.split('\n').flatMap((line, at) => (line.includes('= ;') ? [{ path: source.path, line: at + 1, message: 'Expression expected.' }] : []));
    return problems.length ? { problems } : { code: `// compiled\n${source.text}` };
  }

  async close() {
    this.closes += 1;
  }
}
