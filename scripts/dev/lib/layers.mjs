// Pure rules of the layer check (development tool, not shipped; plan DT-19, decision D3, docs/adr/0001): which layer a file is
// in, what it imports, and what a layer may import. No I/O: scripts/dev/check-layers.mjs reads the files, tests/tooling/
// layers.test.mjs tests the rules.
//
// A layer is a folder `core`, `app` or `details` directly under toolkit/tools/ (the Node side) or toolkit/lib/ (the browser
// side and the core shared with Node). Every other file is in no layer: the rules only judge the files that are in one.
//   tools/core     imports tools/core, lib/core
//   tools/app      imports tools/app, tools/core, lib/core
//   tools/details  imports tools/details, tools/app, tools/core, lib/core, and files in no layer of toolkit/
//   lib/core       imports lib/core, by relative paths only; uses no document, window nor fetch(
//   lib/app        imports lib/app, lib/core
//   lib/details    imports lib/details, lib/app, lib/core, and files in no layer of toolkit/
// And in every core and app: no `node:` module, no package, no import whose specifier is computed.

/** The layers of a side, lowest first. */
export const LAYERS = ['core', 'app', 'details'];

const ALLOWED = {
  'tools/core': ['tools/core', 'lib/core'],
  'tools/app': ['tools/app', 'tools/core', 'lib/core'],
  'tools/details': ['tools/details', 'tools/app', 'tools/core', 'lib/core'],
  'lib/core': ['lib/core'],
  'lib/app': ['lib/app', 'lib/core'],
  'lib/details': ['lib/details', 'lib/app', 'lib/core'],
};
/** The layers that may also import the files of toolkit/ that are in no layer. */
const MAY_IMPORT_UNLAYERED = new Set(['tools/details', 'lib/details']);
/** The browser globals that lib/core never touches (it also runs in Node). */
const BROWSER_ONLY = /(?<![.\w$])(document|window)\b|(?<![.\w$])fetch\s*\(/g;

/**
 * The layer of a file, from its path relative to the repository root (with `/`).
 * @param {string} path for example toolkit/tools/core/layout.mjs
 * @returns {string | null} `tools/core`, `lib/app`... or null when the file is in no layer
 */
export function layerOf(path) {
  const match = /^toolkit\/(tools|lib)\/(core|app|details)\//.exec(path);
  return match ? `${match[1]}/${match[2]}` : null;
}

/**
 * The code of a source file in two forms of the same length: without its comments, and further with the content of its
 * strings, template texts and regular expressions blanked (so that a word in a string is not taken for code).
 * @param {string} source
 * @returns {{ code: string, blank: string }}
 */
export function scan(source) {
  let code = '';
  let blank = '';
  const emit = (kept, shown = kept) => { code += kept; blank += shown; };
  const templates = [];
  let depth = 0;
  let mode = 'code';
  let last = '';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1] ?? '';
    if (mode === 'line') {
      if (char === '\n') { mode = 'code'; emit(char); }
    } else if (mode === 'block') {
      if (char === '*' && next === '/') { mode = 'code'; index += 1; emit('  '); } else emit(char === '\n' ? '\n' : ' ');
    } else if (mode === "'" || mode === '"' || mode === '`') {
      if (char === '\\') { emit(char + next, '  '); index += 1; }
      else if (char === mode) { mode = 'code'; last = char; emit(char); }
      else if (mode === '`' && char === '$' && next === '{') { templates.push(depth); depth = 0; mode = 'code'; emit('${', '  '); index += 1; }
      else emit(char, char === '\n' ? '\n' : ' ');
    } else if (char === '/' && next === '/') { mode = 'line'; index += 1; emit('  '); }
    else if (char === '/' && next === '*') { mode = 'block'; index += 1; emit('  '); }
    else if (char === '"' || char === "'" || char === '`') { mode = char; emit(char); }
    else if (char === '/' && (last === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(last) || /\b(return|typeof|case|in|of)$/.test(blank.trimEnd()))) {
      const end = regexEnd(source, index);
      emit(source.slice(index, end), ' '.repeat(end - index));
      index = end - 1;
      last = '/';
    } else if (char === '}' && depth === 0 && templates.length) { depth = templates.pop(); mode = '`'; emit('}', ' '); }
    else {
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
      if (!/\s/.test(char)) last = char;
      emit(char);
    }
  }
  return { code, blank };
}

// the index after the regular expression literal that starts at `start` (a class [...] may hold a slash)
function regexEnd(source, start) {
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
 * Every module specifier a source file imports, in order of appearance, and whether a dynamic import has a computed one.
 * @param {string} source
 * @returns {{ specifiers: string[], computed: boolean }}
 */
export function importsOf(source) {
  const { code, blank } = scan(source);
  const found = [];
  const literal = /\b(?:import|export)\b[^;'"`()]*?\bfrom\s*(['"])( *)\1|\bimport\s*(['"])( *)\3|\bimport\s*\(\s*(['"])( *)\5\s*\)/g;
  for (const match of blank.matchAll(literal)) {
    const blanks = (match[2] ?? match[4] ?? match[6]).length;
    const closing = match.index + match[0].lastIndexOf(match[1] ?? match[3] ?? match[5]);
    found.push({ at: match.index, specifier: code.slice(closing - blanks, closing) });
  }
  const computed = /\bimport\s*\(\s*(?!['"]|\))/.test(blank);
  return { specifiers: found.sort((a, b) => a.at - b.at).map((item) => item.specifier), computed };
}

/**
 * The path a relative specifier points at.
 * @param {string} from the importing file, relative to the root (with `/`)
 * @param {string} specifier starts with ./ or ../
 * @returns {string | null} the target path, or null when it leaves the repository
 */
export function resolveRelative(from, specifier) {
  const parts = from.split('/').slice(0, -1);
  for (const segment of specifier.split(/[?#]/)[0].split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return parts.join('/');
}

/**
 * The problems of one file against the rules of its layer. A file in no layer has none.
 * @param {string} path relative to the root (with `/`)
 * @param {string} source
 * @returns {string[]} one message per problem, each starting with the path
 */
export function layerProblems(path, source) {
  const layer = layerOf(path);
  if (!layer) return [];
  const problems = [];
  const report = (message) => problems.push(`${path}: ${message}`);
  const isCore = layer.endsWith('/core');
  const pure = isCore || layer.endsWith('/app');
  const { specifiers, computed } = importsOf(source);
  if (computed) report('an import() with a computed specifier cannot be checked: give it a literal one');
  for (const specifier of specifiers) {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const target = resolveRelative(path, specifier);
      const problem = target === null ? 'leaves the repository' : relativeProblem(layer, target);
      if (problem) report(`imports ${specifier}: ${problem}`);
    } else if (layer === 'lib/core') report(`imports "${specifier}": lib/core imports relative files of lib/core only`);
    else if (specifier.startsWith('node:')) {
      if (pure) report(`imports ${specifier}: no node: module in core or app (${layer})`);
    } else if (pure) report(`imports "${specifier}": no package in core or app (${layer})`);
  }
  if (layer === 'lib/core') {
    const { blank } = scan(source);
    for (const match of blank.matchAll(BROWSER_ONLY)) report(`uses ${match[1] ?? 'fetch('}: lib/core runs in Node and in the browser, so it uses no document, window nor fetch(`);
  }
  return problems;
}

// why a relative import of `target` is not allowed from a file in `layer` (null when it is)
function relativeProblem(layer, target) {
  const targetLayer = layerOf(target);
  if (targetLayer) return ALLOWED[layer].includes(targetLayer) ? null : `${layer} imports only ${ALLOWED[layer].join(', ')} (this is ${targetLayer})`;
  if (!target.startsWith('toolkit/')) return `${layer} imports files of toolkit/ only`;
  return MAY_IMPORT_UNLAYERED.has(layer) ? null : `${layer} imports layers only (this is in no layer)`;
}

/**
 * The problems of a set of files.
 * @param {{ path: string, source: string }[]} files
 * @returns {{ problems: string[], checked: number }} checked: how many files are in a layer
 */
export function checkLayers(files) {
  return {
    problems: files.flatMap((file) => layerProblems(file.path, file.source)),
    checked: files.filter((file) => layerOf(file.path) !== null).length,
  };
}
