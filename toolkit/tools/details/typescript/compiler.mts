// The ScriptCompiler port (app/scripts/ports.mts) on TypeScript 7: `typescript/async` drives a `tsc` program of its own package,
// started at the first source. It is the written exception to CR-25: only this folder imports it, the program is never named
// (no `tsserverPath`), it works in the toolkit's folder, every call has a time limit, and `close` stops it, by force if it
// does not end by itself.
import { compilerMissingError, compilerSilentError } from '../../app/scripts/errors.mjs';
import { DesignError } from '../../core/errors.mjs';
import type { CompiledScript, ScriptCompiler, ScriptSource } from '../../app/scripts/ports.mjs';

/** The most a source is waited for, the start of the program included, in milliseconds (under the 10 s `shoot` waits a page). */
export const COMPILE_TIMEOUT = 8000;

/** How long a program asked to end is waited for before it is killed, in milliseconds. */
export const END_GRACE = 1000;

// what the package says when the program of this machine's platform is not there
const NOT_INSTALLED = /^(Unable to resolve @typescript\/|Executable not found)/;

/** A started compiler: `errors` are the syntax errors of the source (`line` from 1); with one, `code` is worth nothing. */
export interface Transpiler {
  transpile: (source: ScriptSource) => Promise<{ code: string; errors: { line: number; message: string }[] }>;
  close: () => Promise<void>;
}

/** What starts a compiler. */
export type StartTranspiler = () => Promise<Transpiler>;

// what is used of the program the package starts (a child process of Node)
interface Program {
  readonly exitCode: number | null;
  readonly signalCode: string | null;
  readonly stdin: { on: (event: 'error', listener: () => void) => unknown } | null;
  on: (event: 'error', listener: () => void) => unknown;
  once: (event: 'exit', listener: () => void) => unknown;
  kill: (signal: 'SIGKILL') => unknown;
}

// The program of an API, started here. The package gives no public way to it, and its `close` only asks it to end: this reads
// its internal `client`, accepted because its version is exact (7.1.2).
async function programOf(api: unknown): Promise<Program> {
  const { client } = api as { client?: { connect?: () => Promise<void>; process?: Program } };
  await client?.connect?.();
  if (!client?.process) throw new Error('typescript: the program of the API is not where it was (client.process)');
  return client.process;
}

const ignore = () => {};

// follows a program until it ends
function watch(program: Program) {
  const waiting = new Set<() => void>();
  let ended = false;
  const exited = new Promise<void>((done) => {
    const end = () => {
      ended = true;
      for (const giveUp of waiting) giveUp();
      done();
    };
    if (program.exitCode !== null || program.signalCode !== null) end();
    else program.once('exit', end);
  });
  // the package takes its listeners away when it closes: a late error of the program must not stop Node
  program.on('error', ignore);
  program.stdin?.on('error', ignore);
  return {
    // what `work` gives, or compiler-silent as soon as the program ends (the package leaves such a request pending)
    whileRunning: <T,>(work: () => Promise<T>) => new Promise<T>((done, fail) => {
      if (ended) return fail(compilerSilentError());
      const giveUp = () => fail(compilerSilentError());
      waiting.add(giveUp);
      work().then(done, fail).finally(() => waiting.delete(giveUp));
    }),
    // waits for the end of the program, and kills one that does not end by itself (SIGKILL: it catches the other signals)
    async end() {
      const timer = setTimeout(() => program.kill('SIGKILL'), END_GRACE);
      await exited;
      clearTimeout(timer);
    },
  };
}

/**
 * The compiler of the `typescript` package, loaded only here so that a design in JavaScript never loads it.
 * @param cwd the toolkit's folder, never one of a design (the program is looked for from the package, not from there)
 */
export async function startTypeScript(cwd: string, load = () => import('typescript/async')): Promise<Transpiler> {
  const typescript = await load().catch((cause: unknown) => {
    throw compilerMissingError({ cause });
  });
  const api = new typescript.API({ cwd });
  const program = watch(await programOf(api));
  const compilerOptions = {
    target: typescript.ScriptTarget.ES2026,
    module: typescript.ModuleKind.ESNext,
    moduleDetection: typescript.ModuleDetectionKind.Force,
    verbatimModuleSyntax: true,
    isolatedModules: true,
    newLine: typescript.NewLineKind.LF,
  };
  return {
    async transpile({ path, text }) {
      const { outputText, diagnostics = [] } = await program.whileRunning(() => api.transpileModule(text, { fileName: path, compilerOptions, reportDiagnostics: true }));
      const errors = diagnostics
        .filter(({ category }) => category === typescript.DiagnosticCategory.Error)
        .map(({ startPosition, text: message }) => ({ line: (startPosition?.line ?? 0) + 1, message }));
      return { code: outputText, errors };
    },
    async close() {
      // not waited for: what counts is the end of the program, which the package only asks
      void api.close().catch(ignore);
      await program.end();
    },
  };
}

// `work`, given up with compiler-silent after `time` or when what is put in `abandons` is called
function within<T>(work: Promise<T>, time: number, abandons = new Set<() => void>()) {
  return new Promise<T>((done, fail) => {
    const end = () => {
      clearTimeout(timer);
      abandons.delete(abandon);
    };
    const abandon = () => {
      end();
      fail(compilerSilentError());
    };
    const timer = setTimeout(abandon, time);
    abandons.add(abandon);
    work.then(
      (value) => {
        end();
        done(value);
      },
      (error: unknown) => {
        end();
        fail(error);
      },
    );
  });
}

// the error of the port for what a compiler failed with: its own words (a stack of the program) are kept as the cause only,
// never shown
function portError(failure: unknown) {
  if (failure instanceof DesignError) return failure;
  const options = { cause: failure };
  return failure instanceof Error && NOT_INSTALLED.test(failure.message) ? compilerMissingError(options) : compilerSilentError(options);
}

// stops a compiler, whatever state it is in: its failure to start or to stop says nothing more
const stop = (running: Promise<Transpiler>) => running.then((transpiler) => transpiler.close()).catch(ignore);

export interface TypeScriptCompilerOptions {
  /** the toolkit's folder */
  cwd: string;
  start?: StartTranspiler;
  timeout?: number;
}

export class TypeScriptCompiler implements ScriptCompiler {
  readonly #start: StartTranspiler;
  readonly #timeout: number;
  // shared by the calls that overlap: one program for all of them
  #running: Promise<Transpiler> | null = null;
  // gives up each call in flight
  readonly #inFlight = new Set<() => void>();
  // the compilers being stopped: `close` waits for all of them
  readonly #stopping = new Set<Promise<void>>();
  #closed = false;

  constructor({ cwd, start = () => startTypeScript(cwd), timeout = COMPILE_TIMEOUT }: TypeScriptCompilerOptions) {
    this.#start = start;
    this.#timeout = timeout;
  }

  async compile(source: ScriptSource): Promise<CompiledScript> {
    if (this.#closed) throw compilerSilentError();
    const running = (this.#running ??= this.#start());
    try {
      const { code, errors } = await within(running.then((transpiler) => transpiler.transpile(source)), this.#timeout, this.#inFlight);
      return errors.length ? { problems: errors.map((error) => ({ path: source.path, ...error })) } : { code };
    } catch (failure) {
      this.#forget(running);
      throw portError(failure);
    }
  }

  async close() {
    this.#closed = true;
    if (this.#running) this.#stop(this.#running);
    this.#running = null;
    for (const abandon of [...this.#inFlight]) abandon();
    // a start that never ends is not waited for longer than a call and the end of its program
    await within(Promise.all(this.#stopping), this.#timeout + END_GRACE).catch(ignore);
  }

  #stop(running: Promise<Transpiler>) {
    const stopped = stop(running);
    this.#stopping.add(stopped);
    void stopped.then(() => this.#stopping.delete(stopped));
  }

  // a compiler that failed is stopped without waiting; the next call starts another one (no retry)
  #forget(running: Promise<Transpiler>) {
    if (this.#running !== running) return;
    this.#running = null;
    this.#stop(running);
  }
}
