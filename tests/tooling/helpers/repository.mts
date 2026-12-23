// A small repository in a temporary folder for the tests of the development scripts: the real tsconfig files and types/, and a
// link to the node_modules of this repository (development tool, not shipped).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnvironment } from '../../e2e/helpers/design-fixture.mts';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
export const MANIFEST = {
  name: 'fixture', version: '1.0.0', private: true, type: 'module', bin: { x: 'bin/x.mjs' }, files: ['toolkit/'], engines: { node: '>=26' },
  scripts: { build: 'x' }, dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' },
};

export function write(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/**
 * Runs `work` on a new repository holding `files`, then removes it (the link to node_modules first).
 * @param files path -> text
 * @param options copied: more paths of this repository to copy (the scripts that find their root from their own location);
 *   modules: false leaves out the link to node_modules
 */
export async function repository<T>(files: Record<string, string>, work: (root: string) => T, { copied = [], modules = true }: { copied?: string[]; modules?: boolean } = {}): Promise<Awaited<T>> {
  const root = mkdtempSync(join(tmpdir(), 'dezaign-build-'));
  const link = join(root, 'node_modules');
  try {
    for (const name of ['tsconfig.base.json', 'tsconfig.build.json', 'tsconfig.pure.json', 'tsconfig.dev.json', 'types', ...copied]) cpSync(join(ROOT, name), join(root, name), { recursive: true });
    if (modules) symlinkSync(join(ROOT, 'node_modules'), link, 'junction');
    write(root, { 'package.json': JSON.stringify(MANIFEST), ...files });
    return await work(root);
  } finally {
    if (existsSync(link)) unlinkSync(link);
    rmSync(root, { recursive: true, force: true });
  }
}

/** The environment of a script: childEnvironment, without what would tie a `node --test` of the script to this test run. */
export function scriptEnvironment(): NodeJS.ProcessEnv {
  const env = childEnvironment();
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_PATH;
  return env;
}

/** Runs a script of node and gives its status and what it said. */
export function runScript(script: string, args: string[] = [], env: NodeJS.ProcessEnv = scriptEnvironment()): { status: number | null; stdout: string; stderr: string; output: string } {
  const result = spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8', timeout: 120000 });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: `${result.stdout}${result.stderr}` };
}
