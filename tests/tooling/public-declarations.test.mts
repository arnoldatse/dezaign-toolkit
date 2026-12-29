// The declarations of the modules a design imports by their public address reach nothing of toolkit/tools/, however many
// façades they go through: the check of a design is given toolkit/lib only, so such a type would be `any` there, silently
// (CR-122). Reads the built declarations of dist/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLKIT = fileURLToPath(new URL('../../dist/toolkit/', import.meta.url));
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

/** Every declaration reached from the roots, and those of them in toolkit/tools/; paths relative to the toolkit folder. */
function followed(toolkit: string, roots: readonly string[]) {
  const seen = new Set<string>(roots);
  for (const path of seen) {
    if (path.startsWith('tools/')) continue;
    for (const [, specifier] of readFileSync(join(toolkit, path), 'utf8').matchAll(SPECIFIER)) {
      // `!`: the group of the pattern is not optional
      const target = specifier!.startsWith('/lib/') ? specifier!.slice(1) : posix.join(posix.dirname(path), specifier!);
      seen.add(target.replace(/\.(m?)js$/, '.d.$1ts'));
    }
  }
  return { reached: [...seen].sort(), tools: [...seen].filter((path) => path.startsWith('tools/')).sort() };
}

test('no declaration of a public module reaches toolkit/tools/', () => {
  const { reached, tools } = followed(TOOLKIT, ['component', 'dom', 'runtime', 'interact'].map((name) => `lib/${name}.d.ts`));
  assert.deepEqual(tools, []);
  assert.deepEqual(reached, ['lib/component.d.ts', 'lib/details/dom/component.d.ts', 'lib/details/dom/dom.d.ts', 'lib/details/dom/interact.d.ts', 'lib/dom.d.ts', 'lib/interact.d.ts', 'lib/runtime.d.ts']);
});

test('a type of toolkit/tools/ behind a façade is found', () => {
  const folder = mkdtempSync(join(tmpdir(), 'declarations-'));
  try {
    const files = {
      'lib/a.d.ts': "export * from './details/dom/b.js';\n",
      'lib/details/dom/b.d.ts': "export declare const x: import('../../../tools/core/c.mjs').C;\nimport type { D } from '/lib/d.js';\n",
      'lib/d.d.ts': "import type { E } from '../tools/core/e.mjs';\n",
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    }
    assert.deepEqual(followed(folder, ['lib/a.d.ts']).tools, ['tools/core/c.d.mts', 'tools/core/e.d.mts']);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
