// The rules of the Edit mode (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockOf, componentFile, EDITABLE, GROUPS, isComponentSheet, isRawColor, isSharedSheet, isRawValue, isSharedText, KEYWORDS, KIND, localPath, overridesOf, ownClass, ownFolderOf, shownDeclaration, spreads, targetFile, valueOptions } from '../../dist/toolkit/lib/core/style-target.js';

test('the stylesheets that can be edited, and their path in their space', () => {
  assert.equal(EDITABLE.test('pages/home/page.css'), true);
  assert.equal(EDITABLE.test('client/web-app/components/button/button.css'), true);
  assert.equal(EDITABLE.test('styles/base.css'), true);
  assert.equal(EDITABLE.test('tokens/tokens.css'), false);
  assert.equal(EDITABLE.test('pages/home/other.css'), false);
  assert.equal(EDITABLE.test('pages/home/page.css.bak'), false);
  assert.equal(EDITABLE.test('Client/pages/home/page.css'), false);
  assert.equal(localPath('client/web/pages/home/page.css'), 'pages/home/page.css');
  assert.equal(localPath('tokens/tokens.css'), 'tokens/tokens.css');
});

test('a component\'s and a shared stylesheet spread beyond the page', () => {
  assert.equal(spreads('client/components/button/button.css'), true);
  assert.equal(spreads('client/styles/base.css'), true);
  assert.equal(spreads('client/pages/home/page.css'), false);
});

test('the block of a class, and the class of an element taken first', () => {
  assert.equal(blockOf('toggle__face--on'), 'toggle');
  assert.equal(blockOf('toggle--on__face'), 'toggle');
  assert.equal(blockOf('toggle'), 'toggle');
  assert.equal(ownClass(['row', 'card__title', 'card__body']), 'card__title');
  assert.equal(ownClass(['row', 'card']), 'row');
  assert.equal(ownClass([]), undefined);
});

test('a component\'s stylesheet is in its space', () => {
  const spaces = new Map([['button', 'client/web'], ['card', '']]);
  assert.equal(componentFile('button', spaces), 'client/web/components/button/button.css');
  assert.equal(componentFile('card', spaces), 'components/card/card.css');
  assert.equal(componentFile('unknown', spaces), 'components/unknown/unknown.css');
});

const base = { cls: 'x__y', page: '/client/pages/home/', space: 'client', componentIds: new Set(['toggle']), componentSpaces: new Map([['toggle', 'client/web'], ['nav', '']]), rules: [] as { file: string }[], owner: null as string | null };

test('1. a class of a component goes to the component, in its space, whatever styles it', () => {
  assert.equal(targetFile({ ...base, cls: 'toggle__face', rules: [{ file: 'components/nav/nav.css' }, { file: 'client/pages/home/page.css' }], owner: 'nav' }), 'client/web/components/toggle/toggle.css');
});

test('2. a class already styled in a component\'s stylesheet stays there, the first one', () => {
  assert.equal(targetFile({ ...base, cls: 'home__a', rules: [{ file: 'styles/base.css' }, { file: 'client/components/a/a.css' }, { file: 'components/b/b.css' }] }), 'client/components/a/a.css');
});

test('3. a class of the page goes to its page.css, before the file that styles it', () => {
  assert.equal(targetFile({ ...base, cls: 'home__card', rules: [{ file: 'styles/base.css' }], owner: 'nav' }), 'client/pages/home/page.css');
});

test('4. a class styled elsewhere goes to the first file that styles it', () => {
  assert.equal(targetFile({ ...base, rules: [{ file: 'styles/base.css' }, { file: 'client/styles/a.css' }], owner: 'nav' }), 'styles/base.css');
});

test('5. an unknown class goes to the component that holds it, else the page, else the demo, else the shared styles', () => {
  assert.equal(targetFile({ ...base, owner: 'nav' }), 'components/nav/nav.css');
  assert.equal(targetFile(base), 'client/pages/home/page.css');
  assert.equal(targetFile({ ...base, page: '/client/components/toggle/demo.html' }), 'client/web/components/toggle/toggle.css');
  assert.equal(targetFile({ ...base, page: '/client/spec/' }), 'styles/base.css');
  assert.equal(targetFile({ ...base, cls: 'undefined', page: '/client/spec/' }), 'styles/base.css');
});

test('the pages that style the class too, without the file changed', () => {
  const rules = [{ file: 'pages/a/page.css' }, { file: 'styles/base.css' }, { file: 'client/pages/home/page.css' }];
  assert.deepEqual(overridesOf('pages/a/page.css', rules), ['client/pages/home/page.css']);
});

test('the values offered: the keywords, then the tokens of the kind', () => {
  const tokens = ['--space-sm', '--size-md', '--color-a', '--layout-x', '--card-shadow'];
  assert.deepEqual(valueOptions('margin', 'spacing', tokens), ['0', 'auto', 'var(--space-sm)', 'var(--layout-x)']);
  assert.deepEqual(valueOptions('width', 'size', tokens), ['auto', '100%', 'max-content', 'min-content', 'var(--space-sm)', 'var(--size-md)', 'var(--layout-x)']);
  assert.deepEqual(valueOptions('box-shadow', 'shadow', tokens), ['none', 'var(--card-shadow)']);
  assert.deepEqual(valueOptions('border-width', undefined, tokens), ['0', '1px', '2px']);
  assert.deepEqual(valueOptions('background-image', 'gradient', tokens), ['none']);
  assert.deepEqual(valueOptions('padding', undefined, tokens), []);
});

test('the keywords of each property', () => {
  assert.deepEqual(KEYWORDS, {
    'border-style': ['none', 'solid', 'dashed', 'dotted'],
    'border-width': ['0', '1px', '2px'],
    display: ['block', 'flex', 'grid', 'inline-flex', 'inline-block', 'none'],
    'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
    'flex-wrap': ['nowrap', 'wrap'],
    'align-items': ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
    'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around'],
    'text-align': ['left', 'center', 'right'],
    position: ['static', 'relative', 'absolute', 'sticky', 'fixed'],
    opacity: ['1', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1', '0'],
    width: ['auto', '100%', 'max-content', 'min-content'],
    'max-width': ['none', '100%'],
    'background-image': ['none'],
    'backdrop-filter': ['none'],
    'box-shadow': ['none'],
    margin: ['0', 'auto'],
    'margin-inline': ['0', 'auto'],
  });
});

test('each kind takes its own tokens and no other', () => {
  const cases = [
    ['spacing', ['--spacing-a', '--space-a', '--layout-a'], ['--size-a', '--a-space-b', '--spacer']],
    ['size', ['--spacing-a', '--space-a', '--layout-a', '--size-a'], ['--font-size-a', '--sizes']],
    ['color', ['--color-a'], ['--bg-color-a', '--colors']],
    ['radius', ['--radius-a'], ['--button-radius-a', '--radius']],
    ['shadow', ['--shadow-a', '--card-shadow'], ['--shade-a']],
    ['blur', ['--blur-a', '--glass-blur'], ['--blu']],
    ['font', ['--font-size-a'], ['--font-weight-a', '--a-font-size-b']],
    ['weight', ['--font-weight-a'], ['--font-size-a', '--weight-a']],
    ['z', ['--z-a'], ['--a-z-b', '--zoom']],
  ] as const;
  assert.deepEqual(cases.map(([kind]) => kind), Object.keys(KIND));
  for (const [kind, accepted, refused] of cases) assert.deepEqual(valueOptions('top', kind, [...accepted, ...refused]), accepted.map((name) => `var(${name})`), kind);
});

test('the properties of the inspector, by group', () => {
  assert.deepEqual(GROUPS, [
    ['layout', [['display'], ['flex-direction'], ['flex-wrap'], ['align-items'], ['justify-content'], ['gap', 'spacing']]],
    ['spacing', [['padding', 'spacing'], ['padding-block', 'spacing'], ['padding-inline', 'spacing'], ['margin', 'spacing'], ['margin-block', 'spacing'], ['margin-inline', 'spacing']]],
    ['fill', [['background-color', 'color'], ['background-image', 'gradient'], ['border-width'], ['border-style'], ['border-color', 'color'], ['border-radius', 'radius']]],
    ['text', [['color', 'color'], ['font-size', 'font'], ['font-weight', 'weight'], ['text-align']]],
    ['size', [['width', 'size'], ['max-width', 'size'], ['min-height', 'size']]],
    ['effects', [['opacity'], ['box-shadow', 'shadow'], ['backdrop-filter', 'blur']]],
    ['position', [['position'], ['top', 'spacing'], ['right', 'spacing'], ['bottom', 'spacing'], ['left', 'spacing'], ['z-index', 'z']]],
  ]);
});

test('the constants cannot be changed', () => {
  const frozen = [KEYWORDS, ...Object.values(KEYWORDS), KIND, GROUPS, ...GROUPS, ...GROUPS.map(([, properties]) => properties), ...GROUPS.flatMap(([, properties]) => properties)];
  assert.equal(frozen.every((value) => Object.isFrozen(value)), true);
});

test('a value written by hand where a token is expected', () => {
  for (const value of ['12px', '1.5rem', '2em', '0 4px', '#fff', 'RGB(0, 0, 0)', 'rgba(0, 0, 0, 0)', 'hsl(0 0% 0%)', 'hsla(0, 0%, 0%, 1)', 'oklch(1 0 0)']) assert.equal(isRawValue(value), true, value);
  for (const value of ['', '1px', '2px', '0', '50%', 'var(--space-12px)', 'auto']) assert.equal(isRawValue(value), false, value);
  assert.equal(isRawColor('1px solid #ab12ef'), true);
  assert.equal(isRawColor('12px'), false);
});

test('a token is shown by its name, another value as written', () => {
  assert.equal(shownDeclaration('var(--space-sm)'), '--space-sm');
  assert.equal(shownDeclaration('var(--a) var(--b)'), 'var(--a) var(--b)');
  assert.equal(shownDeclaration('var(--a, 2px)'), 'var(--a, 2px)');
});

test('the folder of a page or of a component\'s demo; none for another path, a page of a space included', () => {
  assert.equal(ownFolderOf('/pages/sign-in/'), 'pages/sign-in/');
  assert.equal(ownFolderOf('/components/button/demo.html'), 'components/button/');
  assert.equal(ownFolderOf('/spec/'), '');
  assert.equal(ownFolderOf('/client/web/pages/welcome/'), '');
});

test('a text is shared when a file outside the folder uses it; with no folder, never', () => {
  assert.equal(isSharedText(['pages/home/index.html'], 'pages/home/'), false);
  assert.equal(isSharedText(['pages/home/index.html', 'components/a/a.js'], 'pages/home/'), true);
  assert.equal(isSharedText([], 'pages/home/'), false);
  assert.equal(isSharedText(['components/a/a.js'], ''), false);
});

test('a component\'s stylesheet and a shared one, in the shared space and in a space', () => {
  const sheets = ['components/a/a.css', 'client/web/components/a/a.css', 'styles/base.css', 'client/styles/base.css', 'client/pages/home/page.css'];
  assert.deepEqual(sheets.map((file) => [isComponentSheet(file), isSharedSheet(file)]), [[true, false], [true, false], [false, true], [false, true], [false, false]]);
});
