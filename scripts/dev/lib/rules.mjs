// Pure rules of the development tools (no I/O, no process.exit): the scripts in scripts/dev/ are thin shells around them,
// and tests/tooling/ tests them.

/** The layers of the project, lowest first: a layer is depended on by the ones after it. */
export const ORDER = ['core', 'app', 'details'];
/** Test folders that are not layers. */
export const OTHER = ['e2e', 'tooling'];

/**
 * The test folders to run for a layer name and its flags.
 * @param {string | undefined} layer core | app | details | e2e | tooling | all
 * @param {string[]} flags arguments before `--`; only `--dependents` exists
 * @returns {string[]} folder names under tests/
 * @throws {Error} on an unknown layer or flag, or `--dependents` on something that is not a layer
 */
export function layersFor(layer, flags = []) {
  const unknown = flags.filter((flag) => flag !== '--dependents');
  if (unknown.length) throw new Error(`Unknown argument: ${unknown.join(' ')}`);
  const dependents = flags.includes('--dependents');
  if (layer === 'all') {
    if (dependents) throw new Error('--dependents applies to a layer (core, app, details)');
    return [...ORDER, ...OTHER];
  }
  if (ORDER.includes(layer)) return dependents ? ORDER.slice(ORDER.indexOf(layer)) : [layer];
  if (OTHER.includes(layer)) {
    if (dependents) throw new Error('--dependents applies to a layer (core, app, details)');
    return [layer];
  }
  throw new Error(`Unknown layer: ${layer}`);
}

/**
 * The format problems of one file.
 * @param {string} path
 * @param {string} text
 * @returns {string[]} one message per problem
 */
export function formatProblems(path, text) {
  const problems = [];
  const markdown = path.endsWith('.md');
  if (text.includes('\r')) problems.push(`format: ${path} has CR line ends`);
  if (text.length && !text.endsWith('\n')) problems.push(`format: ${path} has no final newline`);
  if (text.endsWith('\n\n')) problems.push(`format: ${path} ends with a blank line`);
  if (markdown) return problems;
  text.split('\n').forEach((line, index) => {
    if (line.includes('\t')) problems.push(`format: ${path}:${index + 1} has a tab`);
    if (/[ \t]+$/.test(line)) problems.push(`format: ${path}:${index + 1} has trailing space`);
  });
  return problems;
}

// What the package is made of is written once, here (CR-42): the build and the emit comparison read it too.
/** The folders of code: what is compiled, and where only the listed extensions are published. */
export const CODE_FOLDERS = Object.freeze(['bin', 'toolkit']);
const SHIPPED_FOLDERS = [...CODE_FOLDERS, 'content'];
const SHIPPED_ROOT_FILES = ['package.json', 'README.md', 'LICENSE'];
/** The entries of the repository the build reads (package.json is made by the build). */
export const PACKAGE_ROOTS = Object.freeze([...SHIPPED_FOLDERS, '.agents', 'README.md', 'LICENSE']);
const NEVER_SHIPPED = /(^|\/)screenshots\/|^content\/\.delivery\//;
const SHIPPED_AGENT_FILES = /^(\.agents\/skills\/design-toolkit\/|\.agents\/skills\/design-prototyping\/|\.agents\/agents\/design-guardian\.md$)/;
/** A TypeScript declaration file. */
export const DECLARATION = /\.d\.m?ts$/;
/** Under the code folders only these kinds of files are published: no TypeScript source, only its declarations. */
const PACKAGE_EXTENSIONS = /\.(mjs|js|css|html|svg|json)$/;

const isIn = (folders, path) => folders.some((folder) => path.startsWith(`${folder}/`));

/**
 * Whether a path belongs to the package, whatever its extension: package.json, README.md, LICENSE, bin/, toolkit/, content/
 * without screenshots and .delivery/, and the three shipped agent files.
 * @param {string} path relative to the root (with `/`)
 */
export const inPackage = (path) => SHIPPED_AGENT_FILES.test(path)
  || ((SHIPPED_ROOT_FILES.includes(path) || isIn(SHIPPED_FOLDERS, path)) && !NEVER_SHIPPED.test(path));

const hasShippedKind = (path) => !isIn(CODE_FOLDERS, path) || PACKAGE_EXTENSIONS.test(path) || DECLARATION.test(path);

/**
 * The files of the npm package that must not be there (allow-list: what belongs to the package, and under bin/ and toolkit/
 * only the listed extensions and the declaration files).
 * @param {string[]} paths paths listed by `npm pack --dry-run`
 * @returns {string[]}
 */
export function forbiddenPackagePaths(paths) {
  return paths.filter((path) => !(inPackage(path) && hasShippedKind(path)));
}

/**
 * The files of an `npm pack --dry-run --json` answer (npm gives an array, other package managers an object).
 * @param {string} stdout
 * @returns {string[]}
 * @throws {Error} when the answer is not what npm gives
 */
export function packedPaths(stdout) {
  let parsed;
  try { parsed = JSON.parse(stdout); } catch { throw new Error('the pack answer is not JSON'); }
  const files = [].concat(parsed)[0]?.files;
  if (!Array.isArray(files)) throw new Error('the pack answer has no file list');
  return files.map((file) => file.path);
}

/** A requirement ID of docs/FEATURES.md: FEAT-001, REQ-001, NFR-001. */
export const REQUIREMENT = /\b(?:FEAT|REQ|NFR)-\d{3}\b/g;

/**
 * The requirement IDs a FEATURES.md defines: at the start of a heading, a list item, a table row or a line (in bold or code).
 * @param {string} markdown
 * @returns {Set<string>}
 */
export function definedRequirements(markdown) {
  const start = /^\s*(?:#{1,6}\s+|[-*+]\s+|\|\s*)?[`*]*((?:FEAT|REQ|NFR)-\d{3})\b/gm;
  return new Set([...markdown.matchAll(start)].map((match) => match[1]));
}

/**
 * The requirement IDs a test file cites.
 * @param {string} text
 * @returns {Set<string>}
 */
export const citedRequirements = (text) => new Set(text.match(REQUIREMENT) ?? []);
