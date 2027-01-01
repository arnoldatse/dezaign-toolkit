// Pure rules of the layer check (development tool, not shipped; plan DT-19, decision D3, docs/adr/0001): which layer a file is
// in, what it imports, and what a layer may import. No I/O: scripts/dev/check-layers.mts reads the files, tests/tooling/
// layers.test.mts tests the rules.
//
// A layer is a folder `core`, `app` or `details` directly under toolkit/tools/ (the Node side) or toolkit/lib/ (the browser
// side and the core shared with Node). Every other file is in no layer. Outside toolkit/tools/ and toolkit/lib/i18n/, a file in
// no layer is an entry point of the front-end on a closed list (FRONT_ENTRY_POINTS below); it imports no file of toolkit/tools/
// and no `/lib/…` address. The rules of the layers judge the files that are in one, except for the import of the typescript
// package (below).
//   tools/core     imports tools/core, lib/core
//   tools/app      imports tools/app, tools/core, lib/core
//   tools/details  imports tools/details, tools/app, tools/core, lib/core, and files in no layer of toolkit/
//   lib/core       imports lib/core, by relative paths only; uses no document, window, globalThis, self nor fetch(
//   lib/app        imports lib/app, lib/core; uses no document, window, globalThis, self, localStorage, sessionStorage nor fetch(
//   lib/details    imports lib/details, lib/app, lib/core, and files in no layer of toolkit/
// lib/core and lib/app import nothing of toolkit/tools/; in lib/details only lib/details/http/ does, for the types only of
// tools/app and tools/core (the contract of the local API; never tools/details).
// lib/app and lib/details import by relative paths, never from the server's root (`/lib/…`): Node loads them for the tests.
// And in every core and app: no `node:` module, no package, no import whose specifier is computed, and no read of the clock or
// of randomness (`new Date()` without argument, `Date.now(`, `Math.random(`).
// And in tools/app and lib/app, a feature (a folder <side>/app/<feature>/) imports no other feature: only its own folder,
// app/shared/ and the files at the top of app/; app/shared/ imports no feature (CR-13; a use case of another feature is injected).
// The `typescript` package (which drives a program of its own, the written exception to CR-25) is imported by
// toolkit/tools/details/typescript/ only, in any file the check reads, in a layer or not.
// A type-only import (`import type`, `export type … from`, `import('…').Name` in a type) is erased by the compiler: it may
// cross two app features, and follows every other rule. `import { type X }` stays an import at runtime.

import { DECLARATION } from './rules.mts';

/** The layers of a side, lowest first. */
export const LAYERS = ['core', 'app', 'details'];

type Layer = 'tools/core' | 'tools/app' | 'tools/details' | 'lib/core' | 'lib/app' | 'lib/details';
type Mode = 'code' | 'line' | 'block' | "'" | '"' | '`';
type ScanState = { source: string; index: number; mode: Mode; last: string; depth: number; templates: number[]; code: string; blank: string };
/** Reads the character at state.index, in one mode of the scanner. */
type Reader = (state: ScanState, char: string, next: string) => void;
/** An import of a source, and whether the compiler erases it. */
type FoundImport = { specifier: string; typeOnly: boolean };

const ALLOWED: Record<Layer, readonly Layer[]> = {
  'tools/core': ['tools/core', 'lib/core'],
  'tools/app': ['tools/app', 'tools/core', 'lib/core'],
  'tools/details': ['tools/details', 'tools/app', 'tools/core', 'lib/core'],
  'lib/core': ['lib/core'],
  'lib/app': ['lib/app', 'lib/core'],
  'lib/details': ['lib/details', 'lib/app', 'lib/core'],
};
/**
 * The files of the front-end that are in no layer: the public addresses (ADR-0001 D4: the entry points and the façades), then
 * the scripts of the screens.
 */
export const FRONT_ENTRY_POINTS: readonly string[] = Object.freeze([
  ...['runtime', 'component', 'interact', 'dom', 'spaces', 'wireframe', 'diagram', 'markdown', 'anchor', 'ui', 'toolkit-i18n', 'board', 'tokens'].map((name) => `toolkit/lib/${name}.ts`),
  ...['architecture', 'comments', 'documents', 'frame', 'preferences', 'spec', 'themes', 'wireframes'].map((name) => `toolkit/${name}/${name}.ts`),
]);
/** Whether a file in no layer must be one of them: the front-end, the typed texts of the toolkit apart. */
const isFrontEnd = (path: string) => path.startsWith('toolkit/') && !path.startsWith('toolkit/tools/') && !path.startsWith('toolkit/lib/i18n/');
/** The one folder that reads the types of the server's contract, and the layers it reads them from. */
const CONTRACT_FOLDER = 'toolkit/lib/details/http/';
const CONTRACT_LAYERS = new Set<Layer>(['tools/app', 'tools/core']);
/** The layers whose files import by relative paths. */
const RELATIVE_ONLY = new Set<Layer>(['lib/app', 'lib/details']);
/** The one folder that imports the typescript package. */
const TYPESCRIPT_FOLDER = 'toolkit/tools/details/typescript/';
const TYPESCRIPT = /^typescript(\/|$)/;
/** The layers that may also import the files of toolkit/ that are in no layer. */
const MAY_IMPORT_UNLAYERED = new Set(['tools/details', 'lib/details']);
/** The clock and randomness, which a core or an app never reads (ADR-0001 D6: the clock is a port; the date comes in as a parameter). */
const CLOCK = /(?<![.\w$])(new\s+Date(?:\s*\(\s*\)|(?![\w$])(?!\s*[(.]))|Date\s*\.\s*now\s*\(|Math\s*\.\s*random\s*\()/g;
const CLOCK_NAMES = { n: 'new Date()', D: 'Date.now(', M: 'Math.random(' };
/** The browser globals that lib/core never touches (it also runs in Node). */
const BROWSER_ONLY = /(?<![.\w$])(document|window|globalThis|self)\b|(?<![.\w$])fetch\s*\(/g;
/** What lib/app never touches: it is tested in Node, and reaches the browser through its ports. */
const APP_BROWSER_ONLY = /(?<![.\w$])(document|window|globalThis|self|localStorage|sessionStorage)\b|(?<![.\w$])fetch\s*\(/g;

/** Whether a file is code the layer rules read: JavaScript or TypeScript, not a declaration file. */
export const isLayerSource = (path: string): boolean => /\.m?[jt]s$/.test(path) && !DECLARATION.test(path);

/**
 * The layer of a file, from its path relative to the repository root (with `/`).
 * @param path for example toolkit/tools/core/layout.mts
 * @returns `tools/core`, `lib/app`... or null when the file is in no layer
 */
export function layerOf(path: string): Layer | null {
  const match = /^toolkit\/(tools|lib)\/(core|app|details)\//.exec(path);
  return match ? `${match[1]}/${match[2]}` as Layer : null;
}

/**
 * The code of a source file in two forms of the same length: without its comments, and further with the content of its
 * strings, template texts and regular expressions blanked (so that a word in a string is not taken for code).
 * Known limit of this small scanner: a slash after `)` is read as a division, so a regular expression right after a
 * condition (`if (a) /re/.test(b)`) is misread; after `}` and after an operator or a keyword it starts a regular expression.
 */
export function scan(source: string): { code: string; blank: string } {
  const state: ScanState = { source, index: 0, mode: 'code', last: '', depth: 0, templates: [], code: '', blank: '' };
  while (state.index < source.length) {
    // the loop keeps the index inside the source
    MODES[state.mode](state, source[state.index]!, source[state.index + 1] ?? '');
    state.index += 1;
  }
  return { code: state.code, blank: state.blank };
}

// the scanner's modes: each one reads the character at state.index (and moves state.index on when it takes more than one)
const MODES: Record<Mode, Reader> = { code: inCode, line: inLine, block: inBlock, "'": inString, '"': inString, '`': inString };

function emit(state: ScanState, kept: string, shown = kept) {
  state.code += kept;
  state.blank += shown;
}

function inLine(state: ScanState, char: string) {
  if (char !== '\n') return;
  state.mode = 'code';
  emit(state, char);
}

function inBlock(state: ScanState, char: string, next: string) {
  if (char === '*' && next === '/') {
    state.mode = 'code';
    state.index += 1;
    emit(state, '  ');
  } else emit(state, char === '\n' ? '\n' : ' ');
}

// a string or a template text (the mode is its quote)
function inString(state: ScanState, char: string, next: string) {
  if (char === '\\') {
    emit(state, char + next, '  ');
    state.index += 1;
  } else if (char === state.mode) {
    state.mode = 'code';
    state.last = char;
    emit(state, char);
  } else if (state.mode === '`' && char === '$' && next === '{') {
    state.templates.push(state.depth);
    state.depth = 0;
    state.mode = 'code';
    emit(state, '${', '  ');
    state.index += 1;
  } else emit(state, char, char === '\n' ? '\n' : ' ');
}

// whether a slash here starts a regular expression: at the start, after an operator, a bracket or a keyword (not after `)`
// nor after the non-null `!` of TypeScript)
function startsRegex(state: ScanState) {
  if (state.last === '!' && /[\w$)\]]!$/.test(state.blank.trimEnd())) return false;
  return state.last === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(state.last) || /\b(return|typeof|case|in|of)$/.test(state.blank.trimEnd());
}

function inRegex(state: ScanState) {
  const end = regexEnd(state.source, state.index);
  emit(state, state.source.slice(state.index, end), ' '.repeat(end - state.index));
  state.index = end - 1;
  state.last = '/';
}

function inCode(state: ScanState, char: string, next: string) {
  if (char === '/' && next === '/') {
    state.mode = 'line';
    state.index += 1;
    emit(state, '  ');
  } else if (char === '/' && next === '*') {
    state.mode = 'block';
    state.index += 1;
    emit(state, '  ');
  } else if (char === '"' || char === "'" || char === '`') {
    state.mode = char;
    emit(state, char);
  } else if (char === '/' && startsRegex(state)) inRegex(state);
  else if (char === '}' && state.depth === 0 && state.templates.length) {
    // the branch is taken only while templates is not empty
    state.depth = state.templates.pop()!;
    state.mode = '`';
    emit(state, '}', ' ');
  } else {
    if (char === '{') state.depth += 1;
    if (char === '}') state.depth -= 1;
    if (!/\s/.test(char)) state.last = char;
    emit(state, char);
  }
}

// the index after the regular expression literal that starts at `start` (a class [...] may hold a slash)
function regexEnd(source: string, start: number) {
  let inClass = false;
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index];
    if (char === '\n') return start + 1;
    if (char === '\\') index += 1;
    else if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) {
      let end = index + 1;
      while (/[a-z]/.test(source[end] ?? '')) end += 1;
      return end;
    }
  }
  return start + 1;
}

/**
 * Every module specifier a source file imports: the static imports and re-exports in order, then the dynamic ones. An
 * `import()` counts only when its argument is one string literal (alone, or followed by import attributes); any other
 * argument, or none, makes `computed` true.
 */
export function importsOf(source: string): { specifiers: string[]; computed: boolean } {
  const { imports, computed } = readImports(source);
  return { specifiers: imports.map((found) => found.specifier), computed };
}

/** The end of a statement that imports types only, just before the quote of its specifier. */
const TYPE_ONLY_CLAUSE = /\b(?:import|export)\s+type(?:\s+[\w$]+|\s*\*(?:\s*as\s+[\w$]+)?|\s*\{[^{}]*\})\s*\bfrom\s*$/;

// every import of a source, each one with whether the compiler erases it
function readImports(source: string) {
  const { code, blank } = scan(source);
  const imports: FoundImport[] = [];
  const add = (closing: number, length: number, typeOnly: boolean) => imports.push({ specifier: literalAt(code, closing, length), typeOnly });
  // between the keyword and `from`, a quoted string is only a string-named binding: after `{`, `,` or `as`
  const fixed = /\b(?:import|export)\b(?:[^;'"`()]|(?<=(?:[{,]|\bas)\s*)(?:' *'|" *"))*?\bfrom\s*(['"])( *)\1|\bimport\s*(['"])( *)\3/g;
  for (const match of blank.matchAll(fixed)) {
    const closing = match.index + match[0].length - 1;
    // one of the two alternatives matched, so one of the two groups is there
    const length = (match[2] ?? match[4])!.length;
    add(closing, length, TYPE_ONLY_CLAUSE.test(blank.slice(match.index, closing - length - 1)));
  }
  let computed = false;
  for (const call of blank.matchAll(/\bimport\s*\(/g)) {
    const start = call.index + call[0].length;
    const argument = /^\s*(['"])( *)\1\s*[,)]/.exec(blank.slice(start));
    if (!argument) computed = true;
    // the group of the spaces is not optional
    else add(start + argument[0].search(/['"]/) + argument[2]!.length + 1, argument[2]!.length, isTypeQuery(blank, call.index, start + argument[0].length));
  }
  return { imports, computed };
}

// whether an import() is a type: after `typeof`, or with a name read on it that is not a method of a promise, without `await`
function isTypeQuery(blank: string, at: number, end: number) {
  const before = blank.slice(0, at).trimEnd();
  if (/\btypeof$/.test(before)) return true;
  if (/\bawait$/.test(before) || blank[end - 1] !== ')') return false;
  return /^\s*\.\s*(?!(?:then|catch|finally)\b)[A-Za-z_$]/.test(blank.slice(end));
}

// the text of a string whose closing quote is at `closing` and that is `length` characters long
const literalAt = (code: string, closing: number, length: number) => code.slice(closing - length, closing);

/**
 * The path a relative specifier points at.
 * @param from the importing file, relative to the root (with `/`)
 * @param specifier starts with ./ or ../
 * @returns the target path, or null when it leaves the repository
 */
export function resolveRelative(from: string, specifier: string): string | null {
  const parts = from.split('/').slice(0, -1);
  // split always gives a first part
  for (const segment of specifier.split(/[?#]/)[0]!.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return parts.join('/');
}

/**
 * The problems of one file against the rules of its layer. A file in no layer is judged for the typescript package and, in the
 * front-end (not tools/ nor lib/i18n/), against the closed list and what an entry point imports. An entry point's computed
 * `import()` is not judged: runtime.ts loads the components of a level that way.
 * @param path relative to the root (with `/`)
 * @returns one message per problem, each starting with the path
 */
export function layerProblems(path: string, source: string): string[] {
  const layer = layerOf(path);
  const problems: string[] = [];
  const report = (message: string) => problems.push(`${path}: ${message}`);
  const { imports, computed } = readImports(source);
  if (!path.startsWith(TYPESCRIPT_FOLDER)) {
    for (const { specifier } of imports.filter((found) => TYPESCRIPT.test(found.specifier))) report(`imports "${specifier}": the typescript package is imported by ${TYPESCRIPT_FOLDER} only`);
  }
  if (!layer) return isFrontEnd(path) ? [...problems, ...entryProblems(path, imports).map((message) => `${path}: ${message}`)] : problems;
  const isCore = layer.endsWith('/core');
  const pure = isCore || layer.endsWith('/app');
  if (computed) report('an import() with a computed specifier cannot be checked: give it a literal one');
  for (const { specifier, typeOnly } of imports) {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const target = resolveRelative(path, specifier);
      const problem = target === null ? 'leaves the repository' : relativeProblem(layer, target, path, typeOnly);
      if (problem) report(`imports ${specifier}: ${problem}`);
    } else if (specifier.startsWith('/') && RELATIVE_ONLY.has(layer)) report(`imports "${specifier}": ${layer} imports by relative paths, never from the server's root`);
    else if (layer === 'lib/core') report(`imports "${specifier}": lib/core imports relative files of lib/core only`);
    else if (specifier.startsWith('node:')) {
      if (pure) report(`imports ${specifier}: no node: module in core or app (${layer})`);
    } else if (pure) report(`imports "${specifier}": no package in core or app (${layer})`);
  }
  if (pure) {
    const { blank } = scan(source);
    // the group is not optional, and each of its alternatives starts with n, D or M
    for (const match of blank.matchAll(CLOCK)) report(`uses ${CLOCK_NAMES[match[1]![0] as keyof typeof CLOCK_NAMES]}: core and app never read the clock or randomness (${layer}): it comes in as a parameter`);
  }
  if (layer === 'lib/core') {
    const { blank } = scan(source);
    for (const match of blank.matchAll(BROWSER_ONLY)) report(`uses ${match[1] ?? 'fetch('}: lib/core runs in Node and in the browser, so it uses no document, window, globalThis, self nor fetch(`);
  }
  if (layer === 'lib/app') {
    const { blank } = scan(source);
    for (const match of blank.matchAll(APP_BROWSER_ONLY)) report(`uses ${match[1] ?? 'fetch('}: lib/app reaches the browser through its ports, so it uses no document, window, globalThis, self, localStorage, sessionStorage nor fetch(`);
  }
  return problems;
}

// the problems of a file of the front-end that is in no layer
function entryProblems(path: string, imports: readonly FoundImport[]) {
  if (!FRONT_ENTRY_POINTS.includes(path)) return ['is in no layer and is no entry point of the front-end: move it into toolkit/lib/core/, app/ or details/'];
  return imports.flatMap(({ specifier }) => {
    if (specifier.startsWith('/lib/')) return [`imports "${specifier}": an entry point imports by relative paths, never a /lib/ address`];
    if (!specifier.startsWith('.') || !resolveRelative(path, specifier)?.startsWith('toolkit/tools/')) return [];
    return [`imports ${specifier}: an entry point imports no file of toolkit/tools/`];
  });
}

/** The feature folder of a file of an app layer (`comments`, `shared`), or null for a file at the top of app/ or outside it. */
const appFeatureOf = (path: string) => /^toolkit\/(?:tools|lib)\/app\/([^/]+)\//.exec(path)?.[1] ?? null;

// why a relative import of `target` from the file `path` in `layer` is not allowed (null when it is)
function relativeProblem(layer: Layer, target: string, path: string, typeOnly: boolean) {
  const targetLayer = layerOf(target);
  if (layer === 'lib/details' && target.startsWith('toolkit/tools/')) return contractProblem(targetLayer, path, typeOnly);
  if (targetLayer === layer && layer.endsWith('/app')) return typeOnly ? null : featureProblem(appFeatureOf(path), appFeatureOf(target));
  if (targetLayer) return ALLOWED[layer].includes(targetLayer) ? null : `${layer} imports only ${ALLOWED[layer].join(', ')} (this is ${targetLayer})`;
  if (!target.startsWith('toolkit/')) return `${layer} imports files of toolkit/ only`;
  return MAY_IMPORT_UNLAYERED.has(layer) ? null : `${layer} imports layers only (this is in no layer)`;
}

// why a lib/details file may not import this file of toolkit/tools/ (null when it may)
function contractProblem(targetLayer: Layer | null, path: string, typeOnly: boolean) {
  if (path.startsWith(CONTRACT_FOLDER) && typeOnly && targetLayer && CONTRACT_LAYERS.has(targetLayer)) return null;
  return `lib/details imports no file of toolkit/tools/: only ${CONTRACT_FOLDER} does, for the types of tools/app and tools/core (this is ${targetLayer ?? 'in no layer'})`;
}

// why a file of the app feature `from` may not import the app feature `to` (null when it may; null stands for the top of app/,
// whose files are judged by the layer rules only)
function featureProblem(from: string | null, to: string | null) {
  if (from === null || to === null || to === from || to === 'shared') return null;
  return `an app feature imports only its own folder, app/shared/ and the top of app/ (this is the feature ${to}): inject the use case`;
}

/**
 * The problems of a set of files.
 * @returns checked: how many files are in a layer
 */
export function checkLayers(files: readonly { path: string; source: string }[]): { problems: string[]; checked: number } {
  return {
    problems: files.flatMap((file) => layerProblems(file.path, file.source)),
    checked: files.filter((file) => layerOf(file.path) !== null).length,
  };
}
