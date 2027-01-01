// What runs on a page of a design, and the spec page, never reaches the composition of the toolkit's screens
// (lib/details/screens/design-session): loading it reads the whole design and may send the person to another screen (CR-129).
// Nor does a shared browser module (lib/details/dom): it receives what it uses from the screen.
// Follows the imports of the built modules, static and `import()` with a literal, from those that load there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importsOf } from '../../scripts/dev/lib/layers.mts';

const TOOLKIT = fileURLToPath(new URL('../../dist/toolkit/', import.meta.url));
const SESSION = 'lib/details/screens/design-session.js';
const ROOTS = ['lib/runtime.js', 'lib/interact.js', 'lib/details/screens/toolbar/toolbar-screen.js', 'lib/details/screens/modes/edit-mode.js', 'lib/details/screens/modes/measure-mode.js', 'lib/details/screens/modes/comment-mode.js', 'spec/spec.js'];

/** Every module of the toolkit reached from the roots; paths relative to the toolkit folder. */
function reached(toolkit: string, roots: readonly string[]): string[] {
  const seen = new Set<string>(roots);
  for (const path of seen) {
    for (const specifier of importsOf(readFileSync(join(toolkit, path), 'utf8')).specifiers) {
      // the other addresses from the server's root are files of the design
      if (specifier.startsWith('/lib/')) seen.add(specifier.slice(1));
      else if (specifier.startsWith('.')) seen.add(posix.join(posix.dirname(path), specifier));
    }
  }
  return [...seen].sort();
}

test('nothing that loads on a page of a design reaches the composition of the screens', () => {
  const found = reached(TOOLKIT, ROOTS);
  assert.equal(found.includes(SESSION), false);
  // the imports are followed, through a façade, to the modules behind it
  for (const path of ['lib/details/dom/ui-host.js', 'lib/details/dom/tokens.js', 'lib/details/dom/anchor.js', 'lib/details/dom/close-mode.js']) assert.equal(found.includes(path), true, path);
});

test('no shared browser module reaches the composition of the screens', () => {
  const modules = readdirSync(join(TOOLKIT, 'lib/details/dom')).filter((name) => name.endsWith('.js')).map((name) => `lib/details/dom/${name}`);
  for (const path of ['lib/details/dom/shell.js', 'lib/details/dom/folders.js']) assert.equal(modules.includes(path), true, path);
  for (const path of modules) assert.equal(reached(TOOLKIT, [path]).includes(SESSION), false, path);
});

test('the composition behind a façade and an import() is found', () => {
  const folder = mkdtempSync(join(tmpdir(), 'reach-'));
  try {
    const files = {
      'lib/mode.js': "export const load = () => import('/lib/folders.js');\n",
      'lib/folders.js': "export * from './details/dom/folders.js';\n",
      'lib/details/dom/folders.js': "import { session } from '../screens/design-session.js';\n",
      [SESSION]: 'export const session = 1;\n',
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    }
    assert.deepEqual(reached(folder, ['lib/mode.js']), ['lib/details/dom/folders.js', SESSION, 'lib/folders.js', 'lib/mode.js']);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
