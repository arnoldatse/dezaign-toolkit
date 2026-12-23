// The use case of a design's TypeScript scripts, which the server serves as .js: finds the source of an address, compiles it,
// and answers a script that cannot be compiled with a module that shows why (core/scripts.mts). Nothing is written.
import { MAX_SOURCE_LENGTH, errorModule, exportedNames, scriptSourcesOf } from '../../core/scripts.mjs';
import { DesignError } from '../../core/errors.mjs';
import { isNotUtf8 } from '../shared/files.mjs';
import { sourceTooLargeError } from './errors.mjs';
import type { DesignFiles } from '../ports.mjs';
import type { ScriptCompiler } from './ports.mjs';

// the line shown for a problem of the whole file (not UTF-8, no compiler): a problem always has one
const WHOLE_FILE_LINE = 1;

export interface CompileScriptPorts {
  files: DesignFiles;
  compiler: ScriptCompiler;
}

export interface CompileScriptInput {
  /** the URL path asked (`/components/button/button.js`), decoded */
  pathname: string;
}

export class CompileScriptUseCase {
  readonly files: DesignFiles;
  readonly compiler: ScriptCompiler;

  constructor({ files, compiler }: CompileScriptPorts) {
    this.files = files;
    this.compiler = compiler;
  }

  /**
   * The module to serve at a .js address that no file answers: the compiled .ts source, or the module that shows why it does
   * not compile; null when there is no source. An error that is not a DesignError is thrown.
   */
  async execute({ pathname }: CompileScriptInput): Promise<string | null> {
    for (const path of scriptSourcesOf(pathname)) {
      const module = await this.#moduleOf(path);
      if (module !== null) return module;
    }
    return null;
  }

  // null when there is no file at the path
  async #moduleOf(path: string) {
    let text: string | null;
    try {
      text = await this.files.readToEdit(path);
    } catch (error) {
      if (!isNotUtf8(error)) throw error;
      // read again for the names only: a module that imports them must still link
      return problemModule(path, error, (await this.files.read(path)) ?? '');
    }
    return text === null ? null : this.#compiled(path, text);
  }

  async #compiled(path: string, text: string) {
    if (text.length > MAX_SOURCE_LENGTH) return problemModule(path, sourceTooLargeError(), text);
    try {
      const compiled = await this.compiler.compile({ path, text });
      return 'code' in compiled ? compiled.code : errorModule(compiled.problems, exportedNames(text));
    } catch (error) {
      if (!(error instanceof DesignError)) throw error;
      return problemModule(path, error, text);
    }
  }
}

// the module of a source that was not compiled at all
const problemModule = (path: string, { message }: DesignError, text: string) => errorModule([{ path, line: WHOLE_FILE_LINE, message }], exportedNames(text));
