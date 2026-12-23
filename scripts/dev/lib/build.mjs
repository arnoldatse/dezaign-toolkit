// Pure rules of the build (development tool, not shipped; no I/O): what is compiled, what is copied into dist/, what the
// published package.json holds, what has to change in dist/, when a busy file is tried again and how the temporary folders of
// stopped builds are removed. scripts/dev/build.mjs does the work.
import { CODE_FOLDERS, DECLARATION, inPackage } from './rules.mjs';

const TYPE_SOURCE = /\.m?ts$/;
/** The files of the folders that are compiled. */
const COMPILED = new RegExp(`^(${CODE_FOLDERS.join('|')})/`);
/** The folders the pure project compiles: no DOM and no Node global may appear there. */
const PURE = /^toolkit\/(lib\/core|tools\/core|tools\/app)\//;

/** How long a compilation may take, in milliseconds. */
export const TSC_TIMEOUT = 120_000;
/** What a call on a file answers on Windows while another process holds it. */
export const BUSY = Object.freeze(['EPERM', 'EACCES', 'EBUSY']);
export const ATTEMPTS = 10;
/** The temporary folders of a build, next to dist/. */
export const TEMP_PREFIX = '.dist-tmp-';
/** A temporary folder older than this belongs to a build that was stopped, in milliseconds. */
export const STALE_AFTER = 3_600_000;

/** Whether a file is TypeScript that the compiler turns into JavaScript (a declaration file is not). */
export const isTypeSource = (path) => TYPE_SOURCE.test(path) && !DECLARATION.test(path);

/** Whether a file is compiled: a type source of bin/ or toolkit/. */
export const isCompiled = (path) => COMPILED.test(path) && isTypeSource(path);

/** A compiled file of the toolkit's own texts, one per language; keys.js is not one. */
const DICTIONARY = /^(toolkit\/lib\/i18n\/(?!keys\.)[^/.]+)\.js$/;

/**
 * The JSON file the package holds in place of a compiled dictionary, or null for every other file.
 * @param {string} path a compiled file, relative to the output folder (with `/`)
 */
export const dictionaryJsonPath = (path) => (DICTIONARY.test(path) ? path.replace(DICTIONARY, '$1.json') : null);

const isPlainObject = (value) => typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/**
 * The JSON file of a dictionary of the toolkit: its texts in their order, two spaces and a final newline.
 * @param {string} source the dictionary, as the failure names it
 * @param {unknown} texts what it exports by default
 * @returns {string}
 * @throws {Error} when that is not a non-empty plain object of texts
 */
export function dictionaryJson(source, texts) {
  const values = isPlainObject(texts) ? Object.values(texts) : [];
  if (!values.length || !values.every((value) => typeof value === 'string')) throw new Error(`Build: ${source} does not export its texts by default`);
  return `${JSON.stringify(texts, null, 2)}\n`;
}

/** Whether a compiled file is also checked by the pure project. */
export const isPureSource = (path) => isCompiled(path) && PURE.test(path);

/**
 * Whether a file of the repository is copied into dist/ as it is (the package.json is made by publishedManifest).
 * @param {string} path relative to the root (with `/`)
 */
export const isStaged = (path) => path !== 'package.json' && inPackage(path) && !isCompiled(path);

/**
 * The package.json of the published package.
 * @param {Record<string, unknown>} manifest the one of the repository
 */
export function publishedManifest(manifest) {
  const { private: _private, scripts: _scripts, devDependencies: _devDependencies, ...published } = manifest;
  return published;
}

/** Why a compilation failed, from the answer of spawnSync, or null when it succeeded. */
export function compilationFailure(tool, { status, error, stdout, stderr }) {
  if (!error && status === 0) return null;
  if (error?.code === 'ETIMEDOUT') return `${tool}: the compilation took more than ${TSC_TIMEOUT / 1000} s`;
  return `${tool}: the compilation failed\n${error?.message ?? ''}${stdout ?? ''}${stderr ?? ''}`;
}

/** The outputs that two sources would write: a copied file and the compiled file of the same name. */
export const writtenTwice = (copied, compiled) => compiled.filter((path) => copied.includes(path));

/**
 * What has to change in dist/. A link is always removed: it is never written through.
 * @param {Map<string, string>} wanted path -> hash of every file dist/ must hold
 * @param {Map<string, string>} present path -> hash of every entry it holds that is not a folder (`link` for a link)
 * @returns {{ write: string[], remove: string[] }}
 */
export function syncPlan(wanted, present) {
  return {
    write: [...wanted.keys()].filter((path) => wanted.get(path) !== present.get(path)),
    remove: [...present.keys()].filter((path) => !wanted.has(path) || present.get(path) === 'link'),
  };
}

/**
 * The folders that hold no wanted file, the deepest first.
 * @param {string[]} folders relative to dist/ (with `/`)
 * @param {Iterable<string>} wanted the paths of the wanted files
 */
export function unwantedFolders(folders, wanted) {
  const needed = new Set();
  for (const path of wanted) {
    const parts = path.split('/');
    for (let length = 1; length < parts.length; length += 1) needed.add(parts.slice(0, length).join('/'));
  }
  return folders.filter((folder) => !needed.has(folder)).sort((a, b) => b.split('/').length - a.split('/').length);
}

/**
 * The plan of syncPlan with the folders to remove.
 * @param {Map<string, string>} wanted
 * @param {{ files: Map<string, string>, folders: string[] }} found what dist/ holds
 */
export const differences = (wanted, found) => ({ ...syncPlan(wanted, found.files), folders: unwantedFolders(found.folders, wanted.keys()) });

/** What is still wrong in dist/ after it was synchronized, as the message of the failure, or null. */
export function leftOver(wanted, found) {
  const { write, remove, folders } = differences(wanted, found);
  const wrong = [...write, ...remove, ...folders];
  return wrong.length ? `Build: dist/ is not what was built: ${wrong.join(', ')}` : null;
}

/**
 * What `work` returns, tried again while the file is busy, with a longer pause each time.
 * @template T
 * @param {() => T} work
 * @param {(milliseconds: number) => void} pause
 * @returns {T}
 */
export function whenFree(work, pause) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return work();
    } catch (error) {
      if (!BUSY.includes(error.code) || attempt === ATTEMPTS) throw error;
      pause(attempt * 20);
    }
  }
}

/** Whether a folder of the root is the temporary folder of a stopped build: not changed for more than an hour. */
export const isStaleTempFolder = (name, modified, now) => name.startsWith(TEMP_PREFIX) && now - modified > STALE_AFTER;

/**
 * Removes what stopped builds left. Housekeeping only: it never throws. A folder that is gone meanwhile (another build) is not
 * a failure, and a folder that cannot be removed is warned about without keeping the others.
 * @param {{ list: () => string[], modified: (name: string) => number | undefined, remove: (name: string) => void, warn: (message: string) => void }} files
 *   the folders of the root: their names, the time of the last change of one (undefined when it is gone), and its removal
 * @param {number} now
 */
export function removeStaleTempFolders(files, now) {
  const guarded = (work) => {
    try {
      work();
    } catch (error) {
      files.warn(`Build: an old temporary folder was not removed: ${error.message}`);
    }
  };
  guarded(() => {
    for (const name of files.list()) {
      guarded(() => {
        const modified = files.modified(name);
        if (modified !== undefined && isStaleTempFolder(name, modified, now)) files.remove(name);
      });
    }
  });
}

/** The JavaScript file a TypeScript file replaces (`x.mts` -> `x.mjs`, `x.ts` -> `x.js`), which is also its compiled name. */
export const javaScriptPath = (path) => path.replace(/\.(m?)ts$/, '.$1js');
