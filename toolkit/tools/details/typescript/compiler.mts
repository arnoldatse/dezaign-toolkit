// The ScriptCompiler port (app/scripts/ports.mts) on TypeScript 7. The program, its time limit and its end are in session.mts.
import { compilerMissingError, compilerSilentError } from '../../app/scripts/errors.mjs';
import { Session, servedOptions, startProgram } from './session.mjs';
import type { CompiledScript, ScriptCompiler, ScriptSource } from '../../app/scripts/ports.mjs';

/** The most a source is waited for, the start of the program included, in milliseconds (under the 10 s `shoot` waits a page). */
export const COMPILE_TIMEOUT = 8000;

const ERRORS = { missing: compilerMissingError, silent: compilerSilentError };

/** A started compiler: `errors` are the syntax errors of the source (`line` from 1); with one, `code` is worth nothing. */
export interface Transpiler {
  transpile: (source: ScriptSource) => Promise<{ code: string; errors: { line: number; message: string }[] }>;
  close: () => Promise<void>;
}

/** What starts a compiler. */
export type StartTranspiler = () => Promise<Transpiler>;

/**
 * The compiler of the `typescript` package, loaded at the first source so that a design in JavaScript never loads it.
 * @param cwd the toolkit's folder
 */
export async function startTypeScript(cwd: string, load = () => import('typescript/async')): Promise<Transpiler> {
  const { typescript, api, whileRunning, close } = await startProgram(cwd, load, ERRORS);
  const compilerOptions = { ...servedOptions(typescript), newLine: typescript.NewLineKind.LF };
  return {
    async transpile({ path, text }) {
      const { outputText, diagnostics = [] } = await whileRunning(() => api.transpileModule(text, { fileName: path, compilerOptions, reportDiagnostics: true }));
      const errors = diagnostics
        .filter(({ category }) => category === typescript.DiagnosticCategory.Error)
        .map(({ startPosition, text: message }) => ({ line: (startPosition?.line ?? 0) + 1, message }));
      return { code: outputText, errors };
    },
    close,
  };
}

export interface TypeScriptCompilerOptions {
  /** the toolkit's folder */
  cwd: string;
  start?: StartTranspiler;
  timeout?: number;
}

export class TypeScriptCompiler implements ScriptCompiler {
  readonly #session: Session<Transpiler>;

  constructor({ cwd, start = () => startTypeScript(cwd), timeout = COMPILE_TIMEOUT }: TypeScriptCompilerOptions) {
    this.#session = new Session({ start, timeout, errors: ERRORS });
  }

  async compile(source: ScriptSource): Promise<CompiledScript> {
    const { code, errors } = await this.#session.run((transpiler) => transpiler.transpile(source));
    return errors.length ? { problems: errors.map((error) => ({ path: source.path, ...error })) } : { code };
  }

  close() {
    return this.#session.close();
  }
}
