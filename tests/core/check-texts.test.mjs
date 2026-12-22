// The rules of `npm run check` about the texts (core/check-texts.mts): exact texts and order of 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keysIn, textProblems, usedKeys } from '../../dist/toolkit/tools/core/check-texts.mjs';

test('keys are found in data-i18n, in the attributes that take a key, in label: \'…\', in data-i18n-attr and in options', () => {
  const source = [
    '<b data-i18n="a.b"></b>',
    '<ds-x label="c.d" hint="e.f" placeholder="nodot" counter="g.h"></ds-x>',
    "const x = { label: 'i.j' };",
    '<i data-i18n-attr="title:k.l; aria-label:m.n; broken"></i>',
    '<ds-seg options="v|o.p|icon|k; w|nodot|i|k; x|$.y|i|k; z|q.r"></ds-seg>',
    '<b data-i18n="has.$var"></b>',
  ].join('\n');
  assert.deepEqual(keysIn(source), ['a.b', 'c.d', 'e.f', 'g.h', 'i.j', 'k.l', 'm.n', 'o.p', 'q.r']);
});

test('every attribute that takes a key gives it (CR-19: all eighteen, in the order of the source), but not one that only ends with the name', () => {
  const names = ['error', 'title', 'placeholder', 'eyebrow', 'subtitle', 'heading', 'message', 'action', 'value-key', 'back-label', 'count-label', 'region', 'text-key', 'aria-label-key', 'suffix-label', 'label', 'hint', 'counter'];
  assert.equal(names.length, 18);
  assert.deepEqual(keysIn(names.map((name) => `<ds-x ${name}="${name}.k"></ds-x>`).join('\n')), names.map((name) => `${name}.k`));
  assert.deepEqual(keysIn('<ds-x\ttitle="a.b"></ds-x><ds-x\nhint="c.d"></ds-x>'), ['a.b', 'c.d']);
  assert.deepEqual(keysIn('<b data-title="x.y" xlabel="x.z" aria-label="x.w" title="nodot" label="x"></b>'), []);
});

test('a commented line and an html comment give no key', () => {
  assert.deepEqual(keysIn('// data-i18n="a.b"\n  // label: \'c.d\'\n<!-- <b data-i18n="e.f"></b> -->\n<b data-i18n="g.h"></b>'), ['g.h']);
});

test('the uses of a key are listed with their file and space, in the order of the files', () => {
  const used = usedKeys([
    { file: 'pages/home/index.html', space: '', text: '<b data-i18n="a.b"></b><i data-i18n="c.d"></i>' },
    { file: 'client/pages/x/index.html', space: 'client', text: '<b data-i18n="a.b"></b>' },
  ]);
  assert.deepEqual([...used], [
    ['a.b', [{ file: 'pages/home/index.html', space: '' }, { file: 'client/pages/x/index.html', space: 'client' }]],
    ['c.d', [{ file: 'pages/home/index.html', space: '' }]],
  ]);
});

const texts = (entries) => new Map(Object.entries(entries).map(([space, langs]) => [space, new Map(Object.entries(langs))]));
const json = (value) => JSON.stringify(value);
const config = { languages: ['en', 'fr'], defaultLanguage: 'en' };

test('texts: complete languages and every key used are fine', () => {
  const used = new Map([['a', [{ file: 'p.html', space: '' }]], ['n', [{ file: 'p.html', space: '' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ a: 'A', 'n.one': '1', 'n.other': '2' }), fr: json({ a: 'A', 'n.one': '1', 'n.other': '2' }) } }), used }), { errors: [], warnings: [] });
});

test('texts: a language file missing in the shared space, one that is not JSON, a key missing, a key not in the default language', () => {
  const result = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ a: 'A', b: 'B' }) } }), used: new Map() });
  assert.deepEqual(result.errors, ['i18n/fr.json: missing', 'i18n/fr.json: missing a', 'i18n/fr.json: missing b']);
  const broken = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ a: 'A' }), fr: json({ b: 'B' }) } }), used: new Map([['a', [{ file: 'f', space: '' }]]]) });
  assert.deepEqual(broken.errors, ['i18n/fr.json: missing a', 'i18n/fr.json: b not in en.json']);
  const invalid = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ a: 'A' }), fr: '{nope' } }), used: new Map([['a', [{ file: 'f', space: '' }]]]) });
  assert.deepEqual(invalid.errors, ['i18n/fr.json: not valid JSON', 'i18n/fr.json: missing a']);
});

test('texts: a space with texts has them in every language; a space with none is fine', () => {
  const spaces = [{ id: '' }, { id: 'a' }, { id: 'b' }];
  const result = textProblems({
    config,
    spaces,
    texts: texts({ '': { en: json({}), fr: json({}) }, a: { en: json({ k: 'K' }) }, b: {} }),
    used: new Map([['k', [{ file: 'a/p.html', space: 'a' }]]]),
  });
  assert.deepEqual(result.errors, ['a/i18n/: fr.json missing (a space with texts has them in every language)', 'a/i18n/fr.json: missing k']);
  assert.deepEqual(result.warnings, []);
});

test('texts: a key used must be in the chain of its space (the shared texts, the spaces above it, its own)', () => {
  const spaces = [{ id: '' }, { id: 'a' }, { id: 'a/b' }, { id: 'c' }];
  const all = { '': { en: json({ top: 'T' }), fr: json({ top: 'T' }) }, a: { en: json({ mid: 'M' }), fr: json({ mid: 'M' }) }, 'a/b': { en: json({ low: 'L' }), fr: json({ low: 'L' }) }, c: { en: json({ other: 'O' }), fr: json({ other: 'O' }) } };
  const used = new Map([
    ['top', [{ file: 'x1', space: 'a/b' }]],
    ['mid', [{ file: 'x2', space: 'a/b' }, { file: 'x3', space: '' }]],
    ['low', [{ file: 'x4', space: 'a' }]],
    ['other', [{ file: 'x5', space: 'a/b' }, { file: 'x6', space: 'c' }]],
    ['zip', [{ file: 'x7', space: 'a/b' }, { file: 'x8', space: '' }]],
  ]);
  const result = textProblems({ config, spaces, texts: texts(all), used });
  assert.deepEqual(result.errors, [
    'x3: text key mid not in the en.json of i18n/',
    'x4: text key low not in the en.json of its chain (i18n, a/i18n)',
    'x5: text key other not in the en.json of its chain (i18n, a/i18n, a/b/i18n)',
    'x7: text key zip not in the en.json of its chain (i18n, a/i18n, a/b/i18n)',
    'x8: text key zip not in the en.json of i18n/',
  ]);
  // top is used from below, mid from its own space and below, other from its own space: nothing to say; low is defined in a/b and only a, above it, uses it
  assert.deepEqual(result.warnings, ['a/b/i18n: low is not used']);
});

test('texts: a plural key is defined by its .one and .other; a key nothing below uses is a warning', () => {
  const spaces = [{ id: '' }, { id: 'a' }];
  const all = { '': { en: json({ 'n.one': '1', 'n.other': '2', 'm.one': '1', 'unused.few': 'f', used: 'u', 'only-shared': 's' }), fr: json({ 'n.one': '1', 'n.other': '2', 'm.one': '1', 'unused.few': 'f', used: 'u', 'only-shared': 's' }) }, a: { en: json({ own: 'o', 'p.zero': 'z' }), fr: json({ own: 'o', 'p.zero': 'z' }) } };
  const used = new Map([
    ['n', [{ file: 'f1', space: '' }]],
    ['m', [{ file: 'f2', space: '' }]],
    ['used', [{ file: 'f3', space: 'a' }]],
    ['p', [{ file: 'f4', space: 'a' }]],
  ]);
  const result = textProblems({ config, spaces, texts: texts(all), used });
  assert.deepEqual(result.errors, ['f2: text key m not in the en.json of i18n/', 'f4: text key p not in the en.json of its chain (i18n, a/i18n)']);
  assert.deepEqual(result.warnings, ['i18n: unused.few is not used', 'i18n: only-shared is not used', 'a/i18n: own is not used']);
});

test('texts: every plural form of a used key counts as used, a plural key nothing uses is reported (CR-19)', () => {
  const forms = (key) => Object.fromEntries(['zero', 'one', 'two', 'few', 'many', 'other'].map((form) => [`${key}.${form}`, form]));
  const dictionary = json({ ...forms('q'), 'r.few': 'f' });
  const used = new Map([['q', [{ file: 'f1', space: '' }]]]);
  const result = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: dictionary, fr: dictionary } }), used });
  assert.deepEqual(result, { errors: [], warnings: ['i18n: r.few is not used'] });
  // the exact key counts as used too, and a use from a space that is not below it does not
  const other = textProblems({ config, spaces: [{ id: '' }, { id: 'a' }], texts: texts({ '': { en: json({}), fr: json({}) }, a: { en: json({ k: 'K' }), fr: json({ k: 'K' }) } }), used: new Map([['k', [{ file: 'f2', space: '' }]]]) });
  assert.deepEqual(other, { errors: ['f2: text key k not in the en.json of i18n/'], warnings: ['a/i18n: k is not used'] });
});

test('texts: a space the reading knows nothing about is as a space with no language file', () => {
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }, { id: 'a' }], texts: new Map(), used: new Map() }), { errors: ['i18n/en.json: missing', 'i18n/fr.json: missing'], warnings: [] });
});

test('keys: an option with no key part gives none; a use from a space nothing defines sees only what is above it', () => {
  assert.deepEqual(keysIn('<ds-seg options="alone; v|a.b|i"></ds-seg>'), ['a.b']);
  const result = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ top: 'T' }), fr: json({ top: 'T' }) } }), used: new Map([['top', [{ file: 'f', space: 'zz' }]], ['gone', [{ file: 'g', space: 'zz' }]]]) });
  assert.deepEqual(result, { errors: ['g: text key gone not in the en.json of its chain (i18n, zz/i18n)'], warnings: [] });
});

test('texts: a design that lists no language still gives the errors of the keys used, never a crash (0.1.x kept `?? {}`)', () => {
  const used = new Map([['home.title', [{ file: 'p.html', space: '' }]]]);
  assert.deepEqual(textProblems({ config: { languages: [], defaultLanguage: 'en' }, spaces: [{ id: '' }], texts: new Map(), used }), { errors: ['p.html: text key home.title not in the en.json of i18n/'], warnings: [] });
});
