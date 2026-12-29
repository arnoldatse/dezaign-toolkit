// The modules of a page of a design that write a key of the storage themselves (ADR-0001, amendment DT-19b) write one of the
// adapter's (lib/details/storage/browser-preferences.ts). Reads the sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../../toolkit/lib/${path}`, import.meta.url), 'utf8');

test('a key written outside the storage adapter is one of its own', () => {
  const owned = [...read('details/storage/browser-preferences.ts').matchAll(/: '(design\.[^']*)'/g)].map(([, key]) => key);
  const written = ['runtime.ts', 'details/screens/runtime/states.ts', 'details/dom/interact.ts']
    .flatMap((path) => [...read(path).matchAll(/localStorage\.\w+Item\('(design\.[^']*)'/g)].map(([, key]) => `${path} ${key}`));
  assert.deepEqual(written, ['runtime.ts design.lang', 'details/screens/runtime/states.ts design.theme', 'details/dom/interact.ts design.lang']);
  assert.deepEqual(written.filter((found) => !owned.includes(found.split(' ')[1])), []);
});
