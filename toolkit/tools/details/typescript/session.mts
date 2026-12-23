// What the two adapters of TypeScript 7 (compiler.mts, type-checker.mts) share: `typescript/async` drives a `tsc` program of
// its own package, started at the first request. It is the written exception to CR-25: only this folder imports it, the program
// is never named (no `tsserverPath`), it works in the toolkit's folder, every call has a time limit, and `close` stops it, by
// force if it does not end by itself. Each adapter gives the errors of its own port.
import { DesignError } from '../../core/errors.mjs';

/** How long a program asked to end is waited for before it is killed, in milliseconds. */
export const END_GRACE = 1000;

// what the package says when the program of this machine's platform is not there
const NOT_INSTALLED = /^(Unable to resolve @typescript\/|Executable not found)/;

/**
 * How a script of a design is compiled when it is served. The type check reads it the same way, but for `module`, which it
 * sets to NodeNext to refuse an import that names no file.
 * @param typescript the loaded package: its enums (strings make the compiler panic)
 */
export const servedOptions = ({ ScriptTarget, ModuleKind, ModuleDetectionKind }: Pick<typeof import('typescript/async'), 'ScriptTarget' | 'ModuleKind' | 'ModuleDetectionKind'>) => ({
  target: ScriptTarget.ES2026,
  module: ModuleKind.ESNext,
  // each file is a module, even with no import nor export
  moduleDetection: ModuleDetectionKind.Force,
  verbatimModuleSyntax: true,
  isolatedModules: true,
});

/** The errors of a port: the compiler is not there, or did not answer. */
export interface ProgramErrors {
  missing: (options?: ErrorOptions) => DesignError;
  silent: (options?: ErrorOptions) => DesignError;
}

// what is used of the program the package starts (a child process of Node)
interface Program {
  /** the executable it was started from */
  readonly spawnfile: string;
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
function watch(program: Program, silent: ProgramErrors['silent']) {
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
    // what `work` gives, or the port's silent error as soon as the program ends (the package leaves such a request pending)
    whileRunning: <T,>(work: () => Promise<T>) => new Promise<T>((done, fail) => {
      if (ended) return fail(silent());
      const giveUp = () => fail(silent());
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

/** What `startProgram` needs of the package. */
interface Package {
  API: new (options: { cwd: string; useCaseSensitiveFileNames: true }) => { close: () => Promise<void> };
}

/**
 * Loads the package and starts the program of one of its APIs.
 * @param cwd the toolkit's folder, never one of a design (the program is looked for from the package, not from there)
 * @param load imports the package; its failure is the port's missing error
 */
export async function startProgram<Loaded extends Package>(cwd: string, load: () => Promise<Loaded>, errors: ProgramErrors) {
  const typescript = await load().catch((cause: unknown) => {
    throw errors.missing({ cause });
  });
  // names keep their case on every machine, as on a server where `./X.js` is not `./x.js` (the package would follow the system).
  // `as`: the API of the package that was loaded, with its own methods
  const api = new typescript.API({ cwd, useCaseSensitiveFileNames: true }) as InstanceType<Loaded['API']>;
  const started = await programOf(api).catch((failure: unknown) => {
    // a program may have started: asked to end, not waited for
    void api.close().catch(ignore);
    throw failure;
  });
  const program = watch(started, errors.silent);
  return {
    typescript,
    api,
    executable: started.spawnfile,
    whileRunning: program.whileRunning,
    async close() {
      // not waited for: what counts is the end of the program, which the package only asks
      void api.close().catch(ignore);
      await program.end();
    },
  };
}

// `work`, given up with the silent error after `time` or when what is put in `abandons` is called
function within<T>(work: Promise<T>, time: number, silent: ProgramErrors['silent'], abandons = new Set<() => void>()) {
  return new Promise<T>((done, fail) => {
    const end = () => {
      clearTimeout(timer);
      abandons.delete(abandon);
    };
    const abandon = () => {
      end();
      fail(silent());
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

// the error of the port for what a program failed with: its own words (a stack of the program) are kept as the cause only,
// never shown
function portError(failure: unknown, errors: ProgramErrors) {
  if (failure instanceof DesignError) return failure;
  const options = { cause: failure };
  return failure instanceof Error && NOT_INSTALLED.test(failure.message) ? errors.missing(options) : errors.silent(options);
}

/** What a session starts, and closes to stop it. */
export interface Closable {
  close: () => Promise<void>;
}

export interface SessionOptions<Started extends Closable> {
  start: () => Promise<Started>;
  /** the most a call is waited for, the start included, in milliseconds */
  timeout: number;
  errors: ProgramErrors;
}

/** The program of one adapter, started at the first call, shared by the calls that overlap, and stopped for good by `close`. */
export class Session<Started extends Closable> {
  readonly #start: () => Promise<Started>;
  readonly #timeout: number;
  readonly #errors: ProgramErrors;
  #running: Promise<Started> | null = null;
  // gives up each call in flight
  readonly #inFlight = new Set<() => void>();
  // the programs being stopped: `close` waits for all of them
  readonly #stopping = new Set<Promise<void>>();
  #closed = false;

  constructor({ start, timeout, errors }: SessionOptions<Started>) {
    this.#start = start;
    this.#timeout = timeout;
    this.#errors = errors;
  }

  /** What `work` gives on the started program, within the time limit; every failure is an error of the port. */
  async run<T>(work: (started: Started) => Promise<T>): Promise<T> {
    if (this.#closed) throw this.#errors.silent();
    const running = (this.#running ??= this.#start());
    try {
      return await within(running.then(work), this.#timeout, this.#errors.silent, this.#inFlight);
    } catch (failure) {
      this.#forget(running);
      throw portError(failure, this.#errors);
    }
  }

  async close() {
    this.#closed = true;
    if (this.#running) this.#stop(this.#running);
    this.#running = null;
    for (const abandon of [...this.#inFlight]) abandon();
    // a start that never ends is not waited for longer than a call and the end of its program
    await within(Promise.all(this.#stopping), this.#timeout + END_GRACE, this.#errors.silent).catch(ignore);
  }

  // stops a program, whatever state it is in: its failure to start or to stop says nothing more
  #stop(running: Promise<Started>) {
    const stopped = running.then((started) => started.close()).catch(ignore);
    this.#stopping.add(stopped);
    void stopped.then(() => this.#stopping.delete(stopped));
  }

  // a program that failed is stopped without waiting; the next call starts another one (no retry)
  #forget(running: Promise<Started>) {
    if (this.#running !== running) return;
    this.#running = null;
    this.#stop(running);
  }
}
