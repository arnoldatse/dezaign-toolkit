// The lines of the type check of a design (toolkit/tools/core/check-types.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typeCheckSources, typeErrors, tooLargeScriptError, sourceAddresses } from '../../dist/toolkit/tools/core/check-types.mjs';

const problem = (path: string, line: number, message = 'Wrong.', code = 2322) => ({ path, line, code, message });
const NO_TEXTS = new Set<string>();

test('a problem is one line: path, line, message and the code of TypeScript', () => {
  const found = [problem('ui/components/button/button.ts', 12, "Type 'string' is not assignable to type 'number'.")];
  assert.deepEqual(typeErrors(found, NO_TEXTS), ["ui/components/button/button.ts:12: Type 'string' is not assignable to type 'number'. (TS2322)"]);
  assert.deepEqual(typeErrors([], NO_TEXTS), []);
  const codes = [problem('ui/a.ts', 1, 'Cannot find module.', 2307), problem('ui/a.ts', 2, 'Wrong.', 2322)];
  assert.deepEqual(typeErrors(codes, NO_TEXTS), ['ui/a.ts:1: Cannot find module. (TS2307)', 'ui/a.ts:2: Wrong. (TS2322)']);
});

test('only the first line of a message is shown, whatever ends it', () => {
  const found = [problem('ui/a.ts', 1, 'first\nsecond'), problem('ui/a.ts', 2, 'first\r\nsecond'), problem('ui/a.ts', 3, 'first\rsecond'), problem('ui/a.ts', 4, '')];
  assert.deepEqual(typeErrors(found, NO_TEXTS), ['ui/a.ts:1: first (TS2322)', 'ui/a.ts:2: first (TS2322)', 'ui/a.ts:3: first (TS2322)', 'ui/a.ts:4:  (TS2322)']);
});

test('a message is cut after 300 characters', () => {
  const found = [problem('ui/a.ts', 1, 'a'.repeat(300)), problem('ui/a.ts', 2, `${'b'.repeat(300)}c`)];
  assert.deepEqual(typeErrors(found, NO_TEXTS), [`ui/a.ts:1: ${'a'.repeat(300)} (TS2322)`, `ui/a.ts:2: ${'b'.repeat(300)} (TS2322)`]);
});

test('sorted by path in the order of the code units, then by line as a number; the input is not reordered', () => {
  const found = [problem('ui/b.ts', 1), problem('ui/a.ts', 10), problem('ui/a.ts', 9, 'one'), problem('ui/Z.ts', 1), problem('design.json', 1), problem('ui/a.ts', 9, 'two')];
  const given = [...found];
  assert.deepEqual(typeErrors(found, NO_TEXTS), [
    'design.json:1: Wrong. (TS2322)',
    'ui/Z.ts:1: Wrong. (TS2322)',
    'ui/a.ts:9: one (TS2322)',
    'ui/a.ts:9: two (TS2322)',
    'ui/a.ts:10: Wrong. (TS2322)',
    'ui/b.ts:1: Wrong. (TS2322)',
  ]);
  assert.deepEqual(found, given);
});

test('the typed texts the text checks read are left out, not the other files of an i18n folder', () => {
  const found = ['ui/i18n/keys.ts', 'ui/i18n/fr.ts', 'ui/i18n/de.ts', 'ui/i18n/helper.ts', 'ui/mobile/i18n/fr.ts'].map((path) => problem(path, 1));
  assert.deepEqual(typeErrors(found, new Set(['ui/i18n/keys.ts', 'ui/i18n/fr.ts'])), [
    'ui/i18n/de.ts:1: Wrong. (TS2322)',
    'ui/i18n/helper.ts:1: Wrong. (TS2322)',
    'ui/mobile/i18n/fr.ts:1: Wrong. (TS2322)',
  ]);
});

const sourcesOf = (all: string[], { hidden = [], texts = [] }: { hidden?: string[]; texts?: string[] } = {}) => typeCheckSources({ all, hidden: new Set(hidden), texts: new Set(texts) });

test('the checker is given every script but the pictures and the hidden .ts, in the order given', () => {
  const all = ['ui/a.ts', 'ui/b.ts', 'ui/b.js', 'ui/dom.d.ts', 'ui/screenshots/x.ts', 'ui/screenshots/x.js', 'ui/screenshots-old/y.js', 'ui/i18n/keys.ts'];
  assert.deepEqual(sourcesOf(all, { hidden: ['ui/b.ts'], texts: ['ui/i18n/keys.ts'] }), ['ui/a.ts', 'ui/b.js', 'ui/dom.d.ts', 'ui/screenshots-old/y.js', 'ui/i18n/keys.ts']);
});

test('nothing is given when no served .ts is other than a typed text', () => {
  assert.deepEqual(sourcesOf([]), []);
  assert.deepEqual(sourcesOf(['ui/a.js', 'ui/dom.d.ts']), []);
  assert.deepEqual(sourcesOf(['ui/a.ts', 'ui/a.js'], { hidden: ['ui/a.ts'] }), []);
  assert.deepEqual(sourcesOf(['ui/i18n/keys.ts', 'ui/i18n/fr.ts', 'ui/a.js'], { texts: ['ui/i18n/keys.ts', 'ui/i18n/fr.ts'] }), []);
  assert.deepEqual(sourcesOf(['ui/screenshots/x.ts']), []);
  assert.deepEqual(sourcesOf(['ui/i18n/helper.ts'], { texts: ['ui/i18n/keys.ts'] }), ['ui/i18n/helper.ts']);
});

test('the line of a script too long for the server names it', () => {
  assert.equal(tooLargeScriptError('lib/a.ts'), 'lib/a.ts: The source is longer than 5 000 000 characters: it is not compiled');
});

test('each script of ui/ is at its path below ui/, unless the toolkit has a script of that name there', () => {
  const design = ['ui/a.ts', 'ui/lib/x.ts', 'ui/lib/x.d.ts', 'ui/lib/x.js', 'ui/lib/only-declared.ts', 'ui/lib/y.ts', 'ui/ui/b.js'];
  const toolkit = ['lib/x.js', 'lib/x.d.ts', 'lib/only-declared.d.ts', 'lib/core/y.js'];
  assert.deepEqual([...sourceAddresses(design, toolkit)], [
    ['ui/a.ts', 'a.ts'],
    ['ui/lib/x.ts', '@taken/lib/x.ts'],
    ['ui/lib/x.d.ts', '@taken/lib/x.d.ts'],
    ['ui/lib/x.js', '@taken/lib/x.js'],
    ['ui/lib/only-declared.ts', '@taken/lib/only-declared.ts'],
    ['ui/lib/y.ts', 'lib/y.ts'],
    ['ui/ui/b.js', 'ui/b.js'],
  ]);
});

test('a script already below the folder of the taken ones goes below it again: no two scripts share an address', () => {
  assert.deepEqual([...sourceAddresses(['ui/@taken/lib/x.ts', 'ui/lib/x.ts'], ['lib/x.js'])], [
    ['ui/@taken/lib/x.ts', '@taken/@taken/lib/x.ts'],
    ['ui/lib/x.ts', '@taken/lib/x.ts'],
  ]);
});
