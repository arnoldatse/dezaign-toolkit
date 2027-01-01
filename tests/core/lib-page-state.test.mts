// What a page of a design shows (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { attributePairs, BASE_THEME, declaredStates, fillText, isAppliedTheme, levelStyles, pickDesignLanguage, pluralKey, shownState, shownTheme, showsIn, showInState, themeSheetPath } from '../../dist/toolkit/lib/core/page-state.js';
import { pickDesignLanguage as fromItems } from '../../dist/toolkit/lib/core/design-items.js';

test('the language asked when the design has it, else the default one', () => {
  const config = { languages: ['en', 'fr'], defaultLanguage: 'en' };
  assert.equal(pickDesignLanguage(config, 'fr'), 'fr');
  assert.equal(pickDesignLanguage(config, 'ko'), 'en');
  assert.equal(pickDesignLanguage(config, ''), 'en');
  assert.equal(pickDesignLanguage(config, null), 'en');
  assert.equal(fromItems, pickDesignLanguage);
});

test('the theme asked, else that of the application, else base', () => {
  assert.equal(BASE_THEME, 'base');
  assert.equal(shownTheme('night', 'brand'), 'night');
  assert.equal(shownTheme(null, 'brand'), 'brand');
  assert.equal(shownTheme(null, undefined), 'base');
  assert.equal(shownTheme('', 'brand'), '');
});

test('a theme is set on the page only when the design has it and it is not the base', () => {
  const themes = [{ id: 'base' }, { id: 'night' }];
  assert.equal(isAppliedTheme('night', themes), true);
  assert.equal(isAppliedTheme('base', themes), false);
  assert.equal(isAppliedTheme('brand', themes), false);
});

test('the states a page declares', () => {
  assert.deepEqual(declaredStates(undefined), ['default']);
  assert.deepEqual(declaredStates('  empty \n error '), ['empty', 'error']);
  assert.deepEqual(declaredStates(''), []);
});

test('the state asked, else default, else the first one', () => {
  assert.equal(shownState('gone', ['empty', 'default']), 'gone');
  assert.equal(shownState('', ['default']), '');
  assert.equal(shownState(null, ['empty', 'default']), 'default');
  assert.equal(shownState(null, ['empty', 'error']), 'empty');
  assert.equal(shownState(null, []), undefined);
});

test('shown in the states listed only, by their whole name', () => {
  assert.equal(showsIn('empty  error', 'error'), true);
  assert.equal(showsIn('empty error', 'err'), false);
  assert.equal(showsIn('empty error', 'default'), false);
});

test('a count picks the plural form of a key', () => {
  const rules = new Intl.PluralRules('en');
  assert.equal(pluralKey('files', { count: 1 }, rules), 'files.one');
  assert.equal(pluralKey('files', { count: 0 }, rules), 'files.other');
  assert.equal(pluralKey('files', { count: '3' }, rules), 'files.other');
  assert.equal(pluralKey('files', { total: 3 }, rules), 'files');
});

test('the placeholders that have a value are filled, the others left as written', () => {
  assert.equal(fillText('{n} of {total}, {n} {constructor}', { n: 0 }), '0 of {total}, 0 {constructor}');
  assert.equal(fillText('{a-b} {}', { a: 'x' }), '{a-b} {}');
});

test('the stylesheets of a space: tokens, components, styles, and the design\'s themes it has', () => {
  const level = { id: 'client/web', files: { tokens: true, components: true, styles: ['base.css', 'a.css'], themes: ['night', 'other', 'brand'] } };
  assert.deepEqual(levelStyles(level, [{ id: 'brand' }, { id: 'sun' }, { id: 'night' }]), {
    styles: ['/client/web/tokens/tokens.css', '/client/web/components/components.css', '/client/web/styles/base.css', '/client/web/styles/a.css'],
    themes: ['/client/web/tokens/themes/brand.css', '/client/web/tokens/themes/night.css'],
  });
  assert.deepEqual(levelStyles({ id: 'client', files: { tokens: false, components: false, styles: [], themes: ['night'] } }, []), { styles: [], themes: [] });
  assert.deepEqual(levelStyles({ id: 'client', files: { tokens: true, components: false, styles: [], themes: [] } }, []), { styles: ['/client/tokens/tokens.css'], themes: [] });
  assert.deepEqual(levelStyles({ id: 'client', files: { tokens: false, components: true, styles: [], themes: [] } }, []), { styles: ['/client/components/components.css'], themes: [] });
});

test('each element shows in its states only', () => {
  const elements = [{ hidden: false, dataset: { showIn: 'empty error' } }, { hidden: true, dataset: { showIn: 'default empty' } }, { hidden: true, dataset: { showIn: 'error' } }];
  showInState(elements, 'empty');
  assert.deepEqual(elements.map((element) => element.hidden), [false, false, true]);
});

test('the pairs of an attribute list, trimmed, the empty and the partial ones kept', () => {
  assert.deepEqual(attributePairs(' title : a.b ;; alt; :c'), [['title', 'a.b'], [''], ['alt'], ['', 'c']]);
  assert.deepEqual(attributePairs(''), [['']]);
});

test('the stylesheet of a theme under a folder, the root included', () => {
  assert.equal(themeSheetPath('', 'night'), 'tokens/themes/night.css');
  assert.equal(themeSheetPath('client/web/', 'night'), 'client/web/tokens/themes/night.css');
});
