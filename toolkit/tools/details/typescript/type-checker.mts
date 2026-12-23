// The TypeChecker port (app/check/ports.mts) on TypeScript 7: the sources are put in a file system in memory, closed (the
// compiler reads nothing else but its own lib files), each at the address the server serves it (`core/check-types.mts`), so
// that an import, `/…` or relative, finds there what it finds in the page. The program, its time limit and its end are in
// session.mts.
import { realpathSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { typeCheckerMissingError, typeCheckerSilentError } from '../../app/check/errors.mjs';
import { TAKEN_FOLDER, sourceAddresses } from '../../core/check-types.mjs';
import { LAYOUT } from '../../core/layout.mjs';
import { Session, servedOptions, startProgram } from './session.mjs';
import type { TypeCheckInput, TypeChecker } from '../../app/check/ports.mjs';
import type { TypeProblem } from '../../core/check-types.mjs';
import type { Diagnostic } from 'typescript/async';

/** The most a check is waited for, the start of the program included, in milliseconds. */
export const CHECK_TIMEOUT = 30_000;

const ERRORS = { missing: typeCheckerMissingError, silent: typeCheckerSilentError };

/** A started checker. */
export interface Diagnoser {
  diagnose: (input: TypeCheckInput) => Promise<TypeProblem[]>;
  close: () => Promise<void>;
}

/** What starts a checker. */
export type StartDiagnoser = () => Promise<Diagnoser>;

type TypeScript = typeof import('typescript/async') & typeof import('typescript/fs');

/** The package, loaded at the first check so that a design without TypeScript never loads it. */
const loadTypeScript = async (): Promise<TypeScript> => ({ ...(await import('typescript/async')), ...(await import('typescript/fs')) });

// the scope of the sources: without it, NodeNext would read them as CommonJS and not refuse an import with no extension
const PACKAGE_SCOPE = ['/package.json', '{"type":"module"}'] as const;

const compilerOptions = (typescript: TypeScript) => ({
  ...servedOptions(typescript),
  // as strict as a browser: an import names its file, extension included (`./x` and a bare name are not found)
  module: typescript.ModuleKind.NodeNext,
  moduleResolution: typescript.ModuleResolutionKind.NodeNext,
  rootDirs: ['/', `/${TAKEN_FOLDER}`],
  strict: true,
  noEmit: true,
  allowJs: true,
  checkJs: false,
  // of a declaration (.d.ts), of the toolkit or of the design, only the syntax is read
  skipLibCheck: true,
  erasableSyntaxOnly: true,
  types: [],
  lib: ['lib.es2026.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
});

// the sources in memory, each at its address: `paths`, the path in the design of each address of one of its scripts
function sourcesOf({ design, toolkit }: TypeCheckInput) {
  const files: (readonly [`/${string}`, string])[] = [PACKAGE_SCOPE, ...[...toolkit].map(([path, text]) => [`/${path}`, text] as const)];
  const paths = new Map<string, string>();
  const addresses = sourceAddresses(design.keys(), toolkit.keys());
  for (const [path, text] of design) {
    // `!`: every path of the design has an address
    const address = `/${addresses.get(path)!}` as const;
    files.push([address, text]);
    paths.set(address, path);
  }
  return { files, paths };
}

// The package opens the lib files to its program at the address it started it from; the program looks for them where that
// address really leads. The two differ on Windows when a link is on the way (pnpm links every package): both are opened.
function librariesOf(executable: string) {
  // the package gives an absolute path (CR-25): a name alone would be looked for, and opened, from the current folder
  if (!isAbsolute(executable)) throw new Error('typescript: the executable of the program is not an absolute path');
  let real: string;
  try {
    real = realpathSync.native(executable);
  } catch {
    // some drives give no real path (a RAM disk): the package has opened its own address, and nothing more is opened
    return {};
  }
  const folder = dirname(real).replaceAll('\\', '/');
  return { symlinks: { [folder]: { target: folder, host: true } } };
}

// the problem of a diagnostic of the design or of no file (design.json); none for a file of the toolkit or of the compiler
const problemOf = (paths: ReadonlyMap<string, string>) => ({ fileName, startPosition, code, text }: Diagnostic): TypeProblem[] => {
  const path = fileName === undefined ? LAYOUT.designFile : paths.get(fileName);
  return path === undefined ? [] : [{ path, line: (startPosition?.line ?? 0) + 1, code, message: text }];
};

/**
 * The checker of the `typescript` package.
 * @param cwd the toolkit's folder
 */
export async function startTypeScriptChecker(cwd: string, load: () => Promise<TypeScript> = loadTypeScript): Promise<Diagnoser> {
  const { typescript, api, executable, whileRunning, close } = await startProgram(cwd, load, ERRORS);
  const options = compilerOptions(typescript);

  async function diagnose(input: TypeCheckInput) {
    const { files, paths } = sourcesOf(input);
    const fileSystem = typescript.createFileSystemWithLib(files, librariesOf(executable));
    const rootFiles = [...paths.keys()].filter((address) => address.endsWith('.ts'));
    const snapshot = await api.createSnapshot({ fileSystem, createPrograms: [{ rootFiles, compilerOptions: options }] });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const [own, global, syntactic, semantic] = await Promise.all([program.getProgramDiagnostics(), program.getGlobalDiagnostics(), program.getSyntacticDiagnostics(), program.getSemanticDiagnostics()]);
      // the types of a .js are never checked, even one that asks for it (`// @ts-check`)
      const typed = semantic.filter(({ fileName }) => !fileName?.endsWith('.js'));
      return [...own, ...global, ...syntactic, ...typed].filter(({ category }) => category === typescript.DiagnosticCategory.Error).flatMap(problemOf(paths));
    } finally {
      await snapshot.dispose();
    }
  }

  return { diagnose: (input) => whileRunning(() => diagnose(input)), close };
}

export interface TypeScriptTypeCheckerOptions {
  /** the toolkit's folder */
  cwd: string;
  start?: StartDiagnoser;
  timeout?: number;
}

export class TypeScriptTypeChecker implements TypeChecker {
  readonly #session: Session<Diagnoser>;

  constructor({ cwd, start = () => startTypeScriptChecker(cwd), timeout = CHECK_TIMEOUT }: TypeScriptTypeCheckerOptions) {
    this.#session = new Session({ start, timeout, errors: ERRORS });
  }

  check(input: TypeCheckInput) {
    return this.#session.run((diagnoser) => diagnoser.diagnose(input));
  }

  close() {
    return this.#session.close();
  }
}
