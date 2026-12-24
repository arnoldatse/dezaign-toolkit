// File discovery shared by the development tools.
import { lstatSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const SKIPPED = new Set(['node_modules', '.git', 'screenshots', '.delivery']);

/** The path of a file relative to a folder, with `/` on every system. */
export const slashed = (base: string, path: string): string => relative(base, path).split('\\').join('/');

/**
 * Every file under a folder, symbolic links skipped.
 */
export function walk(dir: string, out: string[] = []): string[] {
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
 * The test files (tests/<folder>/**.test.mts) of the given folders, relative to the root.
 */
export function testFiles(root: string, folders: readonly string[]): string[] {
  return folders.flatMap((name) => {
    const dir = join(root, 'tests', name);
    if (!existsSync(dir)) return [];
    return walk(dir).filter((file) => /\.test\.mts$/.test(file)).map((file) => slashed(root, file));
  });
}

/**
 * The test files under tests/ (fixtures excluded) that testFiles never lists, so that they would not run silently.
 */
export function unrunTestFiles(root: string, folders: readonly string[]): string[] {
  const run = new Set(testFiles(root, folders));
  const dir = join(root, 'tests');
  if (!existsSync(dir)) return [];
  return walk(dir).map((file) => slashed(root, file))
    .filter((file) => !file.startsWith('tests/fixtures/') && /\.test\.[cm]?[jt]sx?$/.test(file) && !run.has(file));
}
