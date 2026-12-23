// The rules of `npm run check` about the styles and the markup (core/check-styles.mts): exact texts and order of 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componentChainErrors, componentDocPath, handWrittenMarkupWarnings, inlineStyleErrors, pageClassesOf, rawValueErrors, spaceOfComponents } from '../../dist/toolkit/tools/core/check-styles.mjs';
import type { DesignConfig } from '../../dist/toolkit/lib/core/design-config.js';

test('a raw color is an error, in every notation; a token is fine', () => {
  const text = ['.a { color: #fff; }', '.b { color: #12345678; }', '.c { color: rgb(1, 2, 3); }', '.d { color: HSLA(1, 2%, 3%, 1); }', '.e { color: oklch(0.5 0 0); }', '.f { color: var(--c); }', '.g { color: #ggg; }'].join('\n');
  assert.deepEqual(rawValueErrors({ label: 'ui\\a.css', text }), [
    'ui\\a.css:1: raw color, use a token',
    'ui\\a.css:2: raw color, use a token',
    'ui\\a.css:3: raw color, use a token',
    'ui\\a.css:4: raw color, use a token',
    'ui\\a.css:5: raw color, use a token',
  ]);
});

test('a raw color: hexadecimal of 3 to 8 digits only (both sides of each limit), rgba and hsl too, with the exact line', () => {
  const text = ['a { color: rgba(0,0,0,.5); }', 'a { color: hsl(10 20% 30%); }', 'a { color: #ff; }', 'a { color: #fff; }', 'a { color: #12345678; }', 'a { color: #123456789; }', 'a { color: #1234567; }', 'a { color: var(--ink); }'].join('\n');
  assert.deepEqual(rawValueErrors({ label: 'c.css', text }), ['c.css:1: raw color, use a token', 'c.css:2: raw color, use a token', 'c.css:4: raw color, use a token', 'c.css:5: raw color, use a token', 'c.css:7: raw color, use a token']);
});

test('a raw size is an error, except 1px and 2px, a token and a breakpoint line (0.1.x does not see a negative size, kept)', () => {
  const text = ['a { margin: 12px; }', 'a { margin: 0.5rem; }', 'a { margin: 3em; }', 'a { border: 1px solid; }', 'a { border: 2px solid; }', 'a { border: 3px solid; }', 'a { margin: var(--space-4); }', '@media (min-width: 40rem) { a { margin: 4px; } }', '@container (min-width: 20em) {}', 'a { margin: -12px; }', 'a { width: calc(var(--a)*10px); }', 'a { margin: 12pt; }', 'a { z-index: 11px; }'].join('\n');
  assert.deepEqual(rawValueErrors({ label: 'x.css', text }), [
    'x.css:1: raw size, use a token',
    'x.css:2: raw size, use a token',
    'x.css:3: raw size, use a token',
    'x.css:6: raw size, use a token',
    'x.css:11: raw size, use a token',
    'x.css:13: raw size, use a token',
  ]);
});

test('a line holding both a raw color and a raw size reports both, in this order', () => {
  assert.deepEqual(rawValueErrors({ label: 'x.css', text: 'a { color: #fff; margin: 12px; }' }), ['x.css:1: raw color, use a token', 'x.css:1: raw size, use a token']);
  assert.deepEqual(rawValueErrors({ label: 'x.css', text: '' }), []);
});

test('an inline style is an error', () => {
  assert.deepEqual(inlineStyleErrors({ label: 'ui\\p.html', text: '<div style="color:red">' }), ['ui\\p.html: inline style, use a class']);
  assert.deepEqual(inlineStyleErrors({ label: 'p.html', text: '<style>a{}</style><div data-style="x">' }), []);
});

test('a component is seen only from the spaces below its own', () => {
  const config = { components: [{ id: 'btn' }, { id: 'chip', space: 'a' }, { id: 'tag', space: 'b' }] } as DesignConfig;
  const map = spaceOfComponents(config);
  assert.deepEqual([...map], [['btn', ''], ['chip', 'a'], ['tag', 'b']]);
  const text = '<ds-btn></ds-btn><ds-chip></ds-chip><ds-tag></ds-tag><ds-tag></ds-tag><ds-unknown></ds-unknown><!-- <ds-chip> -->';
  assert.deepEqual(componentChainErrors({ label: 'ui/a/p.html', space: 'a', text }, map), ['ui/a/p.html: uses ds-tag, a component of b, not seen from a (move it up to a space both see)']);
  assert.deepEqual(componentChainErrors({ label: 'ui/p.html', space: '', text }, map), [
    'ui/p.html: uses ds-chip, a component of a, not seen from the shared space (move it up to a space both see)',
    'ui/p.html: uses ds-tag, a component of b, not seen from the shared space (move it up to a space both see)',
  ]);
  assert.deepEqual(componentChainErrors({ label: 'ui/a/b/p.html', space: 'a/b', text: '<ds-chip></ds-chip>' }, map), []);
  assert.deepEqual(componentChainErrors({ label: 'x', space: '', text: '<!-- <ds-chip> -->' }, map), []);
});

test('the document of a component is in the folder of its space', () => {
  const config = { components: [{ id: 'btn' }, { id: 'chip', space: 'a' }] } as DesignConfig;
  assert.equal(componentDocPath(config, 'btn'), 'components/btn/btn.md');
  assert.equal(componentDocPath(config, 'chip'), 'a/components/chip/chip.md');
  assert.equal(componentDocPath(config, 'ghost'), 'components/ghost/ghost.md');
});

test('the element classes a component gives to pages are those named in its Usage section', () => {
  const docs = new Map([
    ['table', '# Table\n\n## Usage\nWrite `.table__num` in a cell and table__sort too; not table-other.\n\n## Other\ntable__hidden\n'],
    ['btn', '## Usage\nnothing\n'],
    ['card', '# Card\n## Props\ncard__x'],
    ['empty', ''],
  ]);
  assert.deepEqual([...pageClassesOf(docs)], ['table__num', 'table__sort']);
});

test('a page that writes the markup of a component by hand gets a warning (each class once)', () => {
  const ids = ['table', 'btn'];
  const allowed = new Set(['table__num']);
  const text = '<td class="table__num x"></td><div class="table"></div><div class="btn btn__icon table"></div><div class="tablet btn-x"></div>';
  assert.deepEqual(handWrittenMarkupWarnings({ label: 'ui\\p.html', text }, ids, allowed), ['ui\\p.html: component markup written by hand (table, btn, btn__icon), use the ds- element']);
  assert.deepEqual(handWrittenMarkupWarnings({ label: 'p.html', text: '<td class="table__num"></td>' }, ids, allowed), []);
  assert.deepEqual(handWrittenMarkupWarnings({ label: 'p.html', text: '<td></td>' }, ids, allowed), []);
});
