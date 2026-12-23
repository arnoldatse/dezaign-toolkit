// The rules of `npm run check` about the texts (core/check-texts.mts): exact texts and order of 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SpaceTexts } from '../../dist/toolkit/tools/core/check-texts.mjs';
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

const texts = (entries: Record<string, Record<string, string>>): Map<string, SpaceTexts> => new Map(Object.entries(entries).map(([space, langs]): [string, SpaceTexts] => [space, { format: 'json', keys: null, files: new Map(Object.entries(langs)) }]));
const json = (value: unknown) => JSON.stringify(value);
const config = { languages: ['en', 'fr'], defaultLanguage: 'en' };
/** The one warning that names the folders with texts in JSON. */
const inJsonWarning = (folders: string) => `${folders}: texts in JSON, still read; the migrate command converts them to typed texts`;

test('texts: complete languages and every key used are fine', () => {
  const used = new Map([['a', [{ file: 'p.html', space: '' }]], ['n', [{ file: 'p.html', space: '' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ a: 'A', 'n.one': '1', 'n.other': '2' }), fr: json({ a: 'A', 'n.one': '1', 'n.other': '2' }) } }), used }), { errors: [], warnings: [inJsonWarning('i18n/')] });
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
  assert.deepEqual(result.warnings, [inJsonWarning('i18n/, a/i18n/')]);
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
  assert.deepEqual(result.warnings, [inJsonWarning('i18n/, a/i18n/, a/b/i18n/, c/i18n/'), 'a/b/i18n: low is not used']);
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
  assert.deepEqual(result.warnings, [inJsonWarning('i18n/, a/i18n/'), 'i18n: unused.few is not used', 'i18n: only-shared is not used', 'a/i18n: own is not used']);
});

test('texts: every plural form of a used key counts as used, a plural key nothing uses is reported (CR-19)', () => {
  const forms = (key: string) => Object.fromEntries(['zero', 'one', 'two', 'few', 'many', 'other'].map((form) => [`${key}.${form}`, form]));
  const dictionary = json({ ...forms('q'), 'r.few': 'f' });
  const used = new Map([['q', [{ file: 'f1', space: '' }]]]);
  const result = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: dictionary, fr: dictionary } }), used });
  assert.deepEqual(result, { errors: [], warnings: [inJsonWarning('i18n/'), 'i18n: r.few is not used'] });
  // the exact key counts as used too, and a use from a space that is not below it does not
  const other = textProblems({ config, spaces: [{ id: '' }, { id: 'a' }], texts: texts({ '': { en: json({}), fr: json({}) }, a: { en: json({ k: 'K' }), fr: json({ k: 'K' }) } }), used: new Map([['k', [{ file: 'f2', space: '' }]]]) });
  assert.deepEqual(other, { errors: ['f2: text key k not in the en.json of i18n/'], warnings: [inJsonWarning('i18n/, a/i18n/'), 'a/i18n: k is not used'] });
});

test('texts: a space the reading knows nothing about is as a space with no language file', () => {
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }, { id: 'a' }], texts: new Map(), used: new Map() }), { errors: ['i18n/en.json: missing', 'i18n/fr.json: missing'], warnings: [] });
});

test('keys: an option with no key part gives none; a use from a space nothing defines sees only what is above it', () => {
  assert.deepEqual(keysIn('<ds-seg options="alone; v|a.b|i"></ds-seg>'), ['a.b']);
  const result = textProblems({ config, spaces: [{ id: '' }], texts: texts({ '': { en: json({ top: 'T' }), fr: json({ top: 'T' }) } }), used: new Map([['top', [{ file: 'f', space: 'zz' }]], ['gone', [{ file: 'g', space: 'zz' }]]]) });
  assert.deepEqual(result, { errors: ['g: text key gone not in the en.json of its chain (i18n, zz/i18n)'], warnings: [inJsonWarning('i18n/')] });
});

test('texts: a design that lists no language still gives the errors of the keys used, never a crash (0.1.x kept `?? {}`)', () => {
  const used = new Map([['home.title', [{ file: 'p.html', space: '' }]]]);
  assert.deepEqual(textProblems({ config: { languages: [], defaultLanguage: 'en' }, spaces: [{ id: '' }], texts: new Map(), used }), { errors: ['p.html: text key home.title not in the en.json of i18n/'], warnings: [] });
});

const lines = (...all: string[]) => `${all.join('\n')}\n`;
const keysTs = (...names: string[]) => lines('export const StringKeys = {', ...names.map((name) => `  '${name}': '${name}',`), '} as const;', 'export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];', 'export type StringsType = Record<StringKeys, string>;');
const langTs = (...names: string[]) => lines("import type { StringsType } from './keys.js';", 'const x: StringsType = {', ...names.map((name) => `  '${name}': 'V',`), '};', 'export default x;');
const typed = (keys: string, files: Record<string, string | null>, leftover?: string[]): Extract<SpaceTexts, { format: 'typed' }> => ({ format: 'typed', keys, files: new Map(Object.entries(files)), leftover });

test('typed texts: complete languages and every key used are fine', () => {
  const spaces = new Map([['', typed(keysTs('a.b'), { en: langTs('a.b'), fr: langTs('a.b') })]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: spaces, used: new Map([['a.b', [{ file: 'f', space: '' }]]]) }), { errors: [], warnings: [] });
});

test('typed texts: keys.ts is the reference, the files are named .ts, a left .json is a warning', () => {
  const spaces = new Map([['', typed(keysTs('a.b', 'c.d'), { en: langTs('a.b', 'e.f'), fr: null }, ['en.json'])]]);
  const used = new Map([['a.b', [{ file: 'f', space: '' }]], ['z.z', [{ file: 'f', space: '' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: spaces, used }), {
    errors: [
      'i18n/fr.ts: missing',
      'i18n/en.ts: missing c.d',
      'i18n/en.ts: e.f not in keys.ts',
      'i18n/fr.ts: missing a.b',
      'i18n/fr.ts: missing c.d',
      'f: text key z.z not in the keys.ts of i18n/',
    ],
    warnings: ['i18n/en.json: not used (this space has typed texts), delete it', 'i18n: c.d is not used'],
  });
});

test('typed texts: a file that cannot be read says why; without keys.ts the keys are not compared', () => {
  const used = new Map([['a.b', [{ file: 'f', space: '' }]]]);
  const broken = new Map([['', typed('nope', { en: langTs('a.b'), fr: 'nope' })]]);
  // the key en.ts has is not said undefined
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: broken, used }).errors, [
    'i18n/fr.ts cannot be read: it does not have the form of a text file (line 1)',
    'i18n/keys.ts cannot be read: it does not have the form of a text file (line 1)',
  ]);
});

test('typed texts: a typed space without any language misses them all; a chain of both formats names both', () => {
  const spaces = new Map<string, SpaceTexts>([
    ['', { format: 'json', keys: null, files: new Map([['en', json({ 'a.b': 'A' })], ['fr', json({ 'a.b': 'A' })]]) }],
    ['s', typed(keysTs(), { en: null, fr: null })],
    ['t', { format: 'json', keys: null, files: new Map([['en', null], ['fr', null]]) }],
  ]);
  const used = new Map([['a.b', [{ file: 'f', space: '' }]], ['z.z', [{ file: 'g', space: 's' }, { file: 'h', space: 't' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }, { id: 's' }, { id: 't' }], texts: spaces, used }).errors, [
    's/i18n/: en.ts, fr.ts missing (a space with texts has them in every language)',
    'g: text key z.z not in the en.json or keys.ts of its chain (i18n, s/i18n)',
    'h: text key z.z not in the en.json of its chain (i18n, t/i18n)',
  ]);
});

test('typed texts: without keys.ts nor the default language, a key another language has is not said undefined', () => {
  const spaces = new Map([['', typed('nope', { en: 'nope', fr: langTs('a.b') })]]);
  const used = new Map([['a.b', [{ file: 'f', space: '' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: spaces, used }).errors, [
    'i18n/en.ts cannot be read: it does not have the form of a text file (line 1)',
    'i18n/keys.ts cannot be read: it does not have the form of a text file (line 1)',
  ]);
});

test('typed texts of a space: every message names its folder', () => {
  const spaces = new Map([['s', typed('nope', { en: 'nope', fr: langTs('a.b') }, ['en.json'])]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: 's' }], texts: spaces, used: new Map([['a.b', [{ file: 'g', space: 's' }]]]) }), {
    errors: [
      's/i18n/en.ts cannot be read: it does not have the form of a text file (line 1)',
      's/i18n/keys.ts cannot be read: it does not have the form of a text file (line 1)',
    ],
    warnings: ['s/i18n/en.json: not used (this space has typed texts), delete it'],
  });
});

test('a default language outside the languages still stops the check of JSON texts, as in 0.1.x', () => {
  const spaces = texts({ '': { fr: json({ 'a.b': 'A' }) } });
  assert.throws(() => textProblems({ config: { languages: ['fr'], defaultLanguage: 'en' }, spaces: [{ id: '' }], texts: spaces, used: new Map() }), TypeError);
});

test('a key named as a property every object has is a key like another', () => {
  const spaces = new Map([['', typed(keysTs('constructor'), { en: langTs(), fr: langTs('constructor', 'toString') })]]);
  const used = new Map([['valueOf', [{ file: 'f', space: '' }]]]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: spaces, used }).errors, [
    'i18n/en.ts: missing constructor',
    'i18n/fr.ts: toString not in keys.ts',
    'f: text key valueOf not in the keys.ts of i18n/',
  ]);
  const inJson = texts({ '': { en: json({ constructor: 'A' }), fr: json({ toString: 'B' }) } });
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts: inJson, used }).errors, [
    'i18n/fr.json: missing constructor',
    'i18n/fr.json: toString not in en.json',
    'f: text key valueOf not in the en.json of i18n/',
  ]);
});

test('an error that is not about the file is not turned into a message', () => {
  // @ts-expect-error: no keys.ts at all
  const spaces = new Map([['', typed(undefined, { en: null, fr: null })]]);
  assert.throws(() => textProblems({ config, spaces: [{ id: '' }], texts: spaces, used: new Map() }), TypeError);
});

test('typed texts: a file that is not UTF-8 is said, and its keys are not compared', () => {
  const used = new Map([['a.b', [{ file: 'f', space: 's' }]]]);
  const of = (texts: SpaceTexts) => textProblems({ config, spaces: [{ id: 's' }], texts: new Map([['s', texts]]), used }).errors;
  assert.deepEqual(of({ ...typed(keysTs('a.b'), { en: langTs('a.b'), fr: '' }), notUtf8: ['fr.ts'] }), ['s/i18n/fr.ts is not UTF-8 text: save it as UTF-8 first']);
  assert.deepEqual(of({ ...typed('', { en: langTs('a.b'), fr: langTs('a.b') }), notUtf8: ['keys.ts'] }), ['s/i18n/keys.ts is not UTF-8 text: save it as UTF-8 first']);
});

test('in a .ts file the markup keys are uses as in a .js, the other literals are marked literal, each key once', () => {
  const source = "// 'c.line'\nconst a = StringKeys['home.title'];\nconst b = [\"n\", `back`, 'home.title', 'not a key', './x.js'];\n<p data-i18n=\"page.h\"></p>";
  const use = { file: 'components/x/x.ts', space: '' };
  const literal = { ...use, literal: true };
  assert.deepEqual([...usedKeys([{ ...use, text: source }])], [['page.h', [use]], ['home.title', [literal]], ['n', [literal]], ['back', [literal]]]);
  assert.deepEqual([...usedKeys([{ file: 'components/x/x.js', space: '', text: source }])], [['page.h', [{ file: 'components/x/x.js', space: '' }]]]);
});

test('only whole-line and markup comments are left out: a block or a trailing comment still counts (known limit)', () => {
  const source = "/* 'blk.key' */\nconst a = 1; // 'trail.key'\n\n\n  // 'line.key'\n<!-- 'html.key' --><!-- 'open.key'";
  assert.deepEqual([...usedKeys([{ file: 'x.ts', space: '', text: source }]).keys()], ['blk.key', 'trail.key', 'open.key']);
});

test('in a .ts file a key written in markup and not defined is an error; a literal never is, and keeps its key used (a plural by its base)', () => {
  const config = { languages: ['en'], defaultLanguage: 'en' };
  const texts = new Map<string, SpaceTexts>([['', { format: 'json', keys: null, files: new Map([['en', '{"a.used":"A","b.count.one":"1","b.count.other":"n","c.unused":"C"}']]) }]]);
  const used = usedKeys([{ file: 'components/x/x.ts', space: '', text: "const k = ['a.used', 'b.count', 'z.absent'];\nrender(`<p data-i18n=\"y.absent\"></p>`);" }]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts, used }), { errors: ['components/x/x.ts: text key y.absent not in the en.json of i18n/'], warnings: [inJsonWarning('i18n/'), 'i18n: c.unused is not used'] });
});

test('a literal of a .ts keeps its key used in its chain only', () => {
  const config = { languages: ['en'], defaultLanguage: 'en' };
  const one: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', '{"k.same":"K"}']]) };
  const used = usedKeys([{ file: 'a/components/x/x.ts', space: 'a', text: "const k = 'k.same';" }]);
  assert.deepEqual(textProblems({ config, spaces: [{ id: '' }, { id: 'a' }, { id: 'b' }], texts: new Map([['', one], ['a', one], ['b', one]]), used }), { errors: [], warnings: [inJsonWarning('i18n/, a/i18n/, b/i18n/'), 'b/i18n: k.same is not used'] });
});

test('a literal of a .ts does not silence the error of a .js that uses the same key, in either order', () => {
  const config = { languages: ['en'], defaultLanguage: 'en' };
  const texts = new Map<string, SpaceTexts>([['', { format: 'json', keys: null, files: new Map([['en', '{}']]) }]]);
  const sources = [{ file: 'x.ts', space: '', text: "const k = 'z.absent';" }, { file: 'x.js', space: '', text: '<p data-i18n="z.absent"></p>' }];
  for (const list of [sources, [...sources].reverse()]) {
    assert.deepEqual(textProblems({ config, spaces: [{ id: '' }], texts, used: usedKeys(list) }).errors, ['x.js: text key z.absent not in the en.json of i18n/']);
  }
});

test('texts in JSON: one warning names each space that has some, in the order of the spaces, before the unused keys', () => {
  const inJson: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', '{}'], ['fr', '{}']]) };
  const none: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', null], ['fr', null]]) };
  const inTyped = typed(keysTs(), { en: langTs(), fr: langTs() });
  const warningsOf = (spaces: Record<string, SpaceTexts>) => textProblems({ config, spaces: Object.keys(spaces).map((id) => ({ id })), texts: new Map(Object.entries(spaces)), used: new Map() }).warnings;
  assert.deepEqual(warningsOf({ '': inJson }), [inJsonWarning('i18n/')]);
  // two spaces whose answers differ: only the one with files in JSON is named, whichever it is
  assert.deepEqual(warningsOf({ '': inTyped, s: inJson }), [inJsonWarning('s/i18n/')]);
  assert.deepEqual(warningsOf({ '': inJson, s: inTyped, 's/t': none, u: inJson }), [inJsonWarning('i18n/, u/i18n/')]);
  assert.deepEqual(warningsOf({ '': inTyped, s: inTyped }), []);
  assert.deepEqual(warningsOf({ '': none, s: none }), []);
  // the order of design.json, neither the one of the names nor the one of the texts read
  const spaces = [{ id: '' }, { id: 'z' }, { id: 'a' }];
  const read = new Map([['a', inJson], ['z', inJson], ['', inJson]]);
  assert.deepEqual(textProblems({ config, spaces, texts: read, used: new Map() }).warnings, [inJsonWarning('i18n/, z/i18n/, a/i18n/')]);
  // one language file is enough to have texts
  const other: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', null], ['fr', '{}']]) };
  assert.deepEqual(warningsOf({ '': inTyped, s: other }), [inJsonWarning('s/i18n/')]);
  const one: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', '{}'], ['fr', null]]) };
  assert.deepEqual(warningsOf({ '': inTyped, s: one }), [inJsonWarning('s/i18n/')]);
  const unused: SpaceTexts = { format: 'json', keys: null, files: new Map([['en', '{"a.b":"A"}'], ['fr', '{"a.b":"A"}']]) };
  assert.deepEqual(warningsOf({ '': { ...inTyped, leftover: ['en.json'] }, s: unused }), [inJsonWarning('s/i18n/'), 'i18n/en.json: not used (this space has typed texts), delete it', 's/i18n: a.b is not used']);
});

test('texts: an undeclared parent space named as a property every object has names no file of its own (DT-51)', () => {
  const used = usedKeys([{ file: 'p.html', space: 'constructor/web', text: '<p data-i18n="home.title"></p>' }]);
  const found = textProblems({ config, spaces: [{ id: '' }, { id: 'constructor/web' }], texts: texts({ '': { en: json({}), fr: json({}) } }), used });
  assert.deepEqual(found.errors, ['p.html: text key home.title not in the en.json of its chain (i18n, constructor/i18n, constructor/web/i18n)']);
});

test('texts: a language named as a property every object has is missing like any other (DT-51)', () => {
  for (const code of ['constructor', 'xx']) {
    const found = textProblems({
      config: { languages: ['en', code], defaultLanguage: 'en' },
      spaces: [{ id: '' }, { id: 'client' }],
      texts: texts({ '': { en: json({ 'a.b': 'A' }) }, client: { en: json({ 'c.d': 'C' }) } }),
      used: new Map(),
    });
    assert.deepEqual(found.errors, [
      `i18n/${code}.json: missing`,
      `i18n/${code}.json: missing a.b`,
      `client/i18n/: ${code}.json missing (a space with texts has them in every language)`,
      `client/i18n/${code}.json: missing c.d`,
    ]);
  }
});

test('texts: a language file that holds null or 0 is read as holding no key, and in a space as missing (DT-51)', () => {
  const errorsOf = (shared: Record<string, string>, client?: Record<string, string>) => textProblems({
    config,
    spaces: [{ id: '' }, ...(client ? [{ id: 'client' }] : [])],
    texts: texts({ '': shared, ...(client ? { client } : {}) }),
    used: new Map(),
  }).errors;
  const shared = { en: json({ 'a.b': 'A' }), fr: json({ 'a.b': 'A' }) };
  assert.deepEqual(errorsOf({ en: json({ 'a.b': 'A' }), fr: 'null' }), ['i18n/fr.json: missing a.b']);
  assert.deepEqual(errorsOf({ en: 'null', fr: json({ 'a.b': 'A' }) }), ['i18n/fr.json: a.b not in en.json']);
  for (const value of ['null', '0']) {
    assert.deepEqual(errorsOf(shared, { en: json({ 'c.d': 'C' }), fr: value }), [
      'client/i18n/: fr.json missing (a space with texts has them in every language)',
      'client/i18n/fr.json: missing c.d',
    ]);
  }
});

test('texts: a __proto__ language whose file is there is compared like any other (DT-51)', () => {
  const found = textProblems({
    config: { languages: ['en', '__proto__'], defaultLanguage: 'en' },
    spaces: [{ id: '' }],
    texts: texts({ '': { en: json({ 'a.b': 'A' }), ['__proto__']: json({}) } }),
    used: new Map(),
  });
  assert.deepEqual(found.errors, ['i18n/__proto__.json: missing a.b']);
  const complete = textProblems({
    config: { languages: ['en', '__proto__'], defaultLanguage: 'en' },
    spaces: [{ id: '' }],
    texts: texts({ '': { en: json({ 'a.b': 'A' }), ['__proto__']: json({ 'a.b': 'A' }) } }),
    used: new Map(),
  });
  assert.deepEqual(complete.errors, []);
});

test('a default language outside the languages stops the check though every object has that name (DT-51)', () => {
  const files = texts({ '': { en: json({ 'a.b': 'A' }) } });
  for (const defaultLanguage of ['zz', 'constructor', '__proto__']) {
    assert.throws(() => textProblems({ config: { languages: ['en'], defaultLanguage }, spaces: [{ id: '' }], texts: files, used: new Map() }), { name: 'TypeError', message: 'Cannot convert undefined or null to object' });
  }
});
