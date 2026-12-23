// The TypeScript scripts of a design (served as .js, never written compiled): which source answers a .js address, and the module
// that stands for a source that does not compile. No I/O (app/scripts reads and compiles).
import { DESIGN_BASES, isPrivatePath, isReadablePath, joinPath } from './layout.mjs';

/**
 * The longest source that is compiled, in characters (5 000 000, so 15 MB of UTF-8 at most): a longer one takes the compiler's
 * memory and the time of every other script.
 */
export const MAX_SOURCE_LENGTH = 5_000_000;

/** Whether a file is a type declaration, or the .js address that would name one (`x.d.ts`, `x.d.js`, in any case). */
export const isDeclaration = (path: string) => /\.d\.(ts|js)$/i.test(path);

/**
 * The .ts (declarations apart) whose .js is in the list: the server serves the .js, never them. The paths are all relative to
 * the same folder, whichever it is.
 */
export function hiddenSources(paths: readonly string[]) {
  const present = new Set(paths);
  return new Set(paths.filter((path) => path.endsWith('.ts') && !isDeclaration(path) && present.has(`${path.slice(0, -'.ts'.length)}.js`)));
}

/** The .ts of the list the server can serve: no declaration, none its .js hides; in the order given. */
export function servedSources(paths: readonly string[], hidden: ReadonlySet<string> = hiddenSources(paths)) {
  return paths.filter((path) => path.endsWith('.ts') && !isDeclaration(path) && !hidden.has(path));
}

/**
 * The sources that could answer the URL path of a script (`/a/b.js`), in the order the server looks them up (the UI design,
 * then the design), as paths of the file ports; none for another file, a path the ports refuse, a private one (never served) or
 * a declaration (`.d.ts`).
 */
export function scriptSourcesOf(pathname: string) {
  if (!pathname.startsWith('/') || !pathname.endsWith('.js') || isDeclaration(pathname)) return [];
  const source = `${pathname.slice(1, -'.js'.length)}.ts`;
  // each candidate is checked in its final form: under ui/ it may be too long when the source is not
  return DESIGN_BASES.map((base) => joinPath(base, source)).filter((path) => isReadablePath(path) && !isPrivatePath(path));
}

/** Why a script does not compile; `line` starts at 1. */
export interface ScriptProblem {
  path: string;
  line: number;
  message: string;
}

// the characters of a name of JavaScript (CR-54)
const NAME = '[\\p{ID_Start}$_][\\p{ID_Continue}$\\u200C\\u200D]*';
const EXPORTS = new RegExp(
  '(?<![\\p{ID_Continue}$.])export(?:'
    + '\\s*\\{(?<list>[^{}]*)\\}'
    + '|\\s+(?<fallback>default)(?![\\p{ID_Continue}$])'
    + `|\\s*\\*\\s*as\\s+(?<namespace>${NAME})`
    + `|\\s+(?:(?:async\\s+)?function(?:\\s*\\*\\s*|\\s+)|(?:abstract\\s+)?class\\s+|(?:const\\s+)?enum\\s+|(?:const|let|var)\\s+)(?<declared>${NAME}))`,
  'gu',
);
const WHOLE_NAME = new RegExp(`^${NAME}$`, 'u');

// a comment of a list; one that is not closed goes to the end (so that the pattern stays linear)
const LIST_COMMENT = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g;

// the name an item of `export { … }` exports: `a`, or the `b` of `a as b`; any other form is none, a type-only one included
// (`type a`, `type a as b`; `type as b` exports the value named type). Read by its words, in linear time.
function exportedByItem(item: string) {
  const words = item.trim().split(/\s+/);
  if (words.length === 1) return words[0];
  return words.length === 3 && words[1] === 'as' ? words[2] : undefined;
}

// the names of `export { a, b as c }`
function listedNames(list: string) {
  return list
    .replace(LIST_COMMENT, ' ')
    .split(',')
    .map(exportedByItem)
    .filter((name) => name !== undefined && WHOLE_NAME.test(name)) as string[];
}

/**
 * The names a module exports, found without compiling it (it may not compile): `export const|let|var|function|class|enum name`,
 * `export { a as b }`, `export * as name` and `export default`, each name once. Best effort, comments and strings are not
 * left out: a name too many is harmless (it is exported undefined). Missed: `export *`, `export namespace N` (its inner
 * exports are taken instead), a second name of one declaration, a destructured one, a list with a `}` in a comment.
 */
export function exportedNames(source: string) {
  const names = new Set<string>();
  for (const match of source.matchAll(EXPORTS)) {
    // `!`: the pattern has named groups
    const { list, fallback, namespace, declared } = match.groups!;
    if (list !== undefined) for (const name of listedNames(list)) names.add(name);
    // `!`: without a list, one of the three is set
    else names.add((fallback ?? namespace ?? declared)!);
  }
  return [...names];
}

const PANEL_ID = 'dezaign-script-error';
// the system colours: the page's tokens may not be there
const PANEL_STYLE = 'position:fixed;inset:auto 0 0 0;max-height:50%;overflow:auto;z-index:2147483647;padding:1em;background:Canvas;color:CanvasText;border-top:0.25em solid Mark;font:0.875em monospace;white-space:pre-wrap';
// a file broken everywhere gives thousands of problems: the first ones say enough
const PROBLEMS_SHOWN = 20;

/**
 * The JavaScript module served for a script that does not compile: it shows the first problems as console warnings and, where
 * there is a document, in a panel of the page, and exports each of `names` (undefined), so that a module that imports them
 * still links and the panel shows.
 */
export function errorModule(problems: readonly ScriptProblem[], names: readonly string[]) {
  const lines = problems.slice(0, PROBLEMS_SHOWN).map(({ path, line, message }) => `${path}:${line}: ${message}`);
  if (problems.length > PROBLEMS_SHOWN) lines.push(`… and ${problems.length - PROBLEMS_SHOWN} more`);
  return [
    `const texts = ${JSON.stringify(lines)};`,
    'for (const text of texts) console.warn(text);',
    // no document in a worker: the module must not throw
    "if (typeof document !== 'undefined') {",
    `  let panel = document.getElementById(${JSON.stringify(PANEL_ID)});`,
    '  if (!panel) {',
    "    panel = document.createElement('div');",
    `    panel.id = ${JSON.stringify(PANEL_ID)};`,
    "    panel.setAttribute('role', 'alert');",
    `    panel.style.cssText = ${JSON.stringify(PANEL_STYLE)};`,
    '    (document.body ?? document.documentElement).append(panel);',
    '  }',
    '  for (const text of texts) {',
    "    const line = document.createElement('p');",
    '    line.textContent = text;',
    '    panel.append(line);',
    '  }',
    '}',
    // one list: any name may be exported this way, `default` and the reserved words too
    ...(names.length ? ['const none = undefined;', `export { ${names.map((name) => `none as ${name}`).join(', ')} };`] : []),
    '',
  ].join('\n');
}
