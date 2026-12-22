// File discovery shared by the development tools.
import { lstatSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const SKIPPED = new Set(['node_modules', '.git', 'screenshots', '.delivery']);

/** The path of a file relative to a folder, with `/` on every system. */
export const slashed = (base, path) => relative(base, path).split('\\').join('/');

/**
 * Every file under a folder, symbolic links skipped.
 * @param {string} dir
 * @param {string[]} [out]
 * @returns {string[]}
 */
export function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIPPED.has(name)) continue;
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/**
 * The test files (tests/<folder>/**.test.mjs) of the given folders, relative to the root.
 * @param {string} root
 * @param {string[]} folders
 * @returns {string[]}
 */
export function testFiles(root, folders) {
  return folders.flatMap((name) => {
    const dir = join(root, 'tests', name);
    if (!existsSync(dir)) return [];
    return walk(dir).filter((file) => file.endsWith('.test.mjs')).map((file) => slashed(root, file));
  });
}
