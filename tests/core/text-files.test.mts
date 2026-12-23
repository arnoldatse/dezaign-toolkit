// The typed texts of a design (core/text-files.mts): the fixed format, its refusals and the edits in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dictionaryOf, isLanguageCode, keysFile, languageOf, quoted, readKeysFile, readTextsFile, textFileError, textsFile, withKeys, withText, withoutTexts, textFileTakenError, textFormatMixedError, withNewTexts, textChangedError, textFileUnreadableError } from '../../dist/toolkit/tools/core/text-files.mjs';
import { designError, refused } from './helpers/refused.mts';
import type { TextEntry } from '../../dist/toolkit/tools/core/text-files.mjs';

// Each `!` below: the test builds or reads that element just above, so it is there.

const lines = (...all: string[]) => `${all.join('\n')}\n`;
const fr = (...body: string[]) => lines("import type { StringsType } from './keys.js';", 'const fr: StringsType = {', ...body, '};', 'export default fr;');
const keys = (...body: string[]) => lines('export const StringKeys = {', ...body, '} as const;', 'export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];', 'export type StringsType = Record<StringKeys, string>;');
const values = (entries: readonly TextEntry[]) => entries.map(({ key, value }) => [key, value]);
const read = (text: string) => readTextsFile('i18n/fr.ts', text);

test('the files written, exactly', () => {
  assert.equal(keysFile(['a.b', 'c.d'], '\n'), keys("  'a.b': 'a.b',", "  'c.d': 'c.d',"));
  assert.equal(textsFile('fr', { 'c.d': 'D', 'a.b': 'B' }, ['a.b', 'c.d'], '\n'), fr("  'a.b': 'B',", "  'c.d': 'D',"));
  assert.equal(keysFile([], '\r\n'), 'export const StringKeys = {\r\n} as const;\r\nexport type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];\r\nexport type StringsType = Record<StringKeys, string>;\r\n');
  assert.deepEqual(readKeysFile('k', keysFile([], '\n')), []);
  assert.deepEqual(values(readKeysFile('k', keysFile(['a.b'], '\r\n'))), [['a.b', 'a.b']]);
});

test('the constant of a language: without "-", and a reserved word gets a suffix', () => {
  const constant = (lang: string) => textsFile(lang, {}, [], '\n').split('\n')[1];
  assert.deepEqual(['pt-BR', 'zh-Hant-TW', 'en_US', 'undefined', 'NaN', 'Infinity', 'in', 'do', 'fr'].map(constant), ['const ptBR: StringsType = {', 'const zhHantTW: StringsType = {', 'const en_US: StringsType = {', 'const undefinedTexts: StringsType = {', 'const NaNTexts: StringsType = {', 'const InfinityTexts: StringsType = {', 'const inTexts: StringsType = {', 'const doTexts: StringsType = {', 'const fr: StringsType = {']);
  assert.deepEqual(read(textsFile('in', {}, [], '\n')), []);
});

test('a reserved word cannot be the constant', () => {
  const named = (name: string) => fr().replace('const fr', `const ${name}`).replace('default fr', `default ${name}`);
  for (const name of ['in', 'undefined', 'NaN', 'Infinity']) {
    refused(() => read(named(name)), 'text-file', 'i18n/fr.ts cannot be read: it does not have the form of a text file (line 2)', { path: 'i18n/fr.ts', line: 2, problem: 'form' });
  }
  assert.deepEqual(read(named('inTexts')), []);
});

test('the codes that can name a text file, and the file of a language by format', () => {
  assert.deepEqual(['e', 'fr', 'en_US', 'pt-BR', 'es-419'].map(isLanguageCode), [true, true, true, true, true]);
  assert.deepEqual(['keys', 'Keys', '../x', 'en/x', '1a', 'a b', 'a-', 'a.d', '', null, 5].map(isLanguageCode), [false, false, false, false, false, false, false, false, false, false, false]);
  assert.deepEqual(['pt-BR.ts', 'fr.ts', 'keys.ts', 'x.d.ts', 'my file.ts', '1x.ts', 'fr.json', 'fr'].map((name) => languageOf(name, 'typed')), ['pt-BR', 'fr', null, null, null, null, null, null]);
  assert.deepEqual(['fr.json', 'keys.json', 'fr.ts'].map((name) => languageOf(name, 'json')), ['fr', null, null]);
  assert.deepEqual(dictionaryOf([{ key: 'a.b', value: 'B' }]), { 'a.b': 'B' });
});

test('a literal between single quotes escapes what it cannot hold', () => {
  assert.equal(quoted("it's a \\ and\n\r\t"), "'it\\'s a \\\\ and\\n\\r\\t'");
  assert.equal(quoted('\u0000\u007f\u0085\u2028\u2029\ud800|\udc00'), "'\\u0000\\u007f\\u0085\\u2028\\u2029\\ud800|\\udc00'");
  assert.equal(quoted('é 😀 "{name}" $& `'), "'é 😀 \"{name}\" $& `'");
});

test('what is written is read back the same', () => {
  const dictionary = { 'a.quote': "l'été \"x\"", 'a.back': 'a\\b', 'a.lines': 'one\ntwo\r\tthree', 'a.emoji': '😀', 'a.lone': '\ud800', 'a.sep': 'a\u2028b', 'a.name': 'Hi {name}', 'a.nul': '\u00001' };
  const names = Object.keys(dictionary);
  assert.deepEqual(Object.fromEntries(values(read(textsFile('fr', dictionary, names, '\r\n')))), dictionary);
});

test('the reader accepts comments, blank lines, both quotes, a value on the next line, CRLF, a byte order mark, and the positions are exact', () => {
  const source = '\uFEFF// head\r\n\r\nimport type { StringsType } from "./keys.js";\r\nconst anything: StringsType = {\r\n  // section\r\n  "a.b":\r\n    "B", // note\r\n  \'c.d\': \'\\x41\\u0042\\u{43}\\"\\b\\f\\v\\0\',\r\n};\r\nexport default anything;\r\n// end';
  const [first, second] = read(source) as [TextEntry, TextEntry];
  assert.deepEqual([first.key, first.value, source.slice(first.start, first.end), source.slice(first.valueStart, first.valueEnd)], ['a.b', 'B', '"a.b":\r\n    "B",', '"B"']);
  assert.equal(second.value, 'ABC"\b\f\v\0');
});

test('strings that look like the syntax are strings; long and raw characters are read as they are', () => {
  assert.deepEqual(values(read(fr("  '}': '}',", "  '.': ',',", "  '[': '//',"))), [['}', '}'], ['.', ','], ['[', '//']]);
  assert.deepEqual(values(read(fr("  'a.b': '\\u{1F600}|\\u{10FFFF}|a\u2028b',"))), [['a.b', '\u{1F600}|\u{10FFFF}|a\u2028b']]);
});

test('the line of a refusal counts CRLF once, and CR and U+2028 as line breaks', () => {
  const form = (line: number): [string, string, Record<string, unknown>] => ['text-file', `i18n/fr.ts cannot be read: it does not have the form of a text file (line ${line})`, { path: 'i18n/fr.ts', line, problem: 'form' }];
  refused(() => read(fr("  'a.b': 1,").replaceAll('\n', '\r\n')), ...form(3));
  refused(() => read(fr("  // a\u2028  // b\r  'a.b': 1,")), ...form(5));
});

test('a file that ends inside a string', () => {
  refused(() => read("import type { StringsType } from './keys.js';\nconst fr: StringsType = {\n  'a.b': 'B"), 'text-file', 'i18n/fr.ts cannot be read: a quote is not closed on its line (line 3)', { path: 'i18n/fr.ts', line: 3, problem: 'string' });
});

test('a line break of JavaScript ends a comment', () => {
  assert.deepEqual(values(read(fr("  // note\u2028  'a.b': 'B',"))), [['a.b', 'B']]);
});

const refusals: [string, string, string][] = [
  ["  'a.b': `B`,", 'template', 'a template literal is not allowed'],
  ["  'a.b': 'B' + 'C',", 'concatenation', 'texts cannot be joined with +'],
  ["  ...other,", 'spread', 'a spread is not allowed'],
  ["  ['a.b']: 'B',", 'computed', 'a computed key is not allowed'],
  ["  'x.y': '1', 'x.y': '2',", 'duplicate', 'a key is there twice'],
  ["  '__proto__': 'B',", 'proto', '__proto__ cannot be a key'],
  ["  'a.b': 'B\\\nC',", 'continuation', 'a text cannot go on after a \\ at the end of a line'],
  ["  'a.b': '\\q',", 'escape', 'an escape is not known'],
  ["  'a.b': '\\01',", 'escape', 'an escape is not known'],
  ["  'a.b': '\\u{110000}',", 'escape', 'an escape is not known'],
  ["  'a.b': 'B,", 'string', 'a quote is not closed on its line'],
  ["  'a.b': 1,", 'form', 'it does not have the form of a text file'],
  ["  a: 'B',", 'form', 'it does not have the form of a text file'],
  ["  'a.b' 'B',", 'form', 'it does not have the form of a text file'],
  ["  /* a */", 'form', 'it does not have the form of a text file'],
  ["  'a.b' ':' 'B',", 'form', 'it does not have the form of a text file'],
];

test('each thing a text file may not hold is refused with its line', () => {
  for (const [body, problem, said] of refusals) {
    refused(() => read(fr(body)), 'text-file', `i18n/fr.ts cannot be read: ${said} (line 3)`, { path: 'i18n/fr.ts', line: 3, problem });
  }
});

test('the last entry needs its comma too: the refusal is at what stands there instead', () => {
  refused(() => read(fr("  'a.b': 'B'")), 'text-file', 'i18n/fr.ts cannot be read: it does not have the form of a text file (line 4)', { path: 'i18n/fr.ts', line: 4, problem: 'form' });
});

test('a form other than the fixed one is refused', () => {
  const form = (line: number) => ({ path: 'i18n/fr.ts', line, problem: 'form' });
  const said = (line: number) => `i18n/fr.ts cannot be read: it does not have the form of a text file (line ${line})`;
  for (const [text, line] of [
    ['', 1],
    [fr().replace("'./keys.js'", "'./other.js'"), 1],
    [fr().replace('const fr', "const 'fr'"), 2],
    [fr().replace('export default fr;', 'export default en;'), 4],
    [fr().replace("'./keys.js'", 'keys'), 1],
  ] as [string, number][]) refused(() => read(text), 'text-file', said(line), form(line));
  refused(() => read(`${fr()}const x = 1;\n`), 'text-file', 'i18n/fr.ts cannot be read: nothing may follow the export (line 5)', { path: 'i18n/fr.ts', line: 5, problem: 'trailing' });
});

test('in keys.ts, `as const` is on the line of the closing brace', () => {
  const wrong = keys("  'a.b': 'a.b',").replace('} as const', '}\n// c\nas const');
  refused(() => readKeysFile('i18n/keys.ts', wrong), 'text-file', 'i18n/keys.ts cannot be read: it does not have the form of a text file (line 5)', { path: 'i18n/keys.ts', line: 5, problem: 'form' });
});

test('in keys.ts a value is its key', () => {
  refused(() => readKeysFile('i18n/keys.ts', keys("  'a.b': 'a.c',")), 'text-file', 'i18n/keys.ts cannot be read: in keys.ts the value of a key is the key itself (line 2)', { path: 'i18n/keys.ts', line: 2, problem: 'other-value' });
  refused(() => readKeysFile('i18n/keys.ts', `${keys()}x`), 'text-file', 'i18n/keys.ts cannot be read: nothing may follow the export (line 5)', { path: 'i18n/keys.ts', line: 5, problem: 'trailing' });
  designError(textFileError('p', 2, 'form'), 'text-file', 'p cannot be read: it does not have the form of a text file (line 2)', { path: 'p', line: 2, problem: 'form' });
});

const set = (source: string, key: string, value: string, order: string[]) => withText(source, read(source), key, value, order);

test('a text that is there: only its literal changes (comments, order, CRLF and byte order mark kept)', () => {
  const source = '\uFEFF' + fr('  // z first', '  "z.z": "Z", // note', "  'a.a': 'A',").replaceAll('\n', '\r\n');
  assert.equal(set(source, 'z.z', "l'x", []), source.replace('"Z"', "'l\\'x'"));
});

test('a text that is not there goes after its nearest predecessor, else first', () => {
  const order = ['a.a', 'b.b', 'c.c'];
  const source = fr("    'a.a': 'A', // note", "    'z.z': 'Z',");
  assert.equal(set(source, 'c.c', 'C', order), fr("    'a.a': 'A', // note", "    'c.c': 'C',", "    'z.z': 'Z',"));
  assert.equal(set(source, 'a.a0', 'N', ['z.z', 'a.a0']), fr("    'a.a': 'A', // note", "    'z.z': 'Z',", "    'a.a0': 'N',"));
  assert.equal(set(source, 'b.b', 'B', ['b.b', 'a.a']), fr("    'b.b': 'B',", "    'a.a': 'A', // note", "    'z.z': 'Z',"));
  assert.equal(set(source, 'n.n', 'N', []), fr("    'n.n': 'N',", "    'a.a': 'A', // note", "    'z.z': 'Z',"));
  assert.equal(set(source.replaceAll('\n', '\r\n'), 'b.b', 'B', order), fr("    'a.a': 'A', // note", "    'b.b': 'B',", "    'z.z': 'Z',").replaceAll('\n', '\r\n'));
});

test('the nearest predecessor wins, and a key with none in the file goes first', () => {
  const source = fr("  'a.a': 'A',", "  'b.b': 'B',", "  'z.z': 'Z',");
  assert.equal(set(source, 'c.c', 'C', ['a.a', 'b.b', 'c.c']), fr("  'a.a': 'A',", "  'b.b': 'B',", "  'c.c': 'C',", "  'z.z': 'Z',"));
  assert.equal(set(source, 'c.c', 'C', ['x.x', 'c.c', 'z.z']), fr("  'c.c': 'C',", "  'a.a': 'A',", "  'b.b': 'B',", "  'z.z': 'Z',"));
  assert.equal(set(source, 'c.c', 'C', ['a.a', 'z.z']), fr("  'c.c': 'C',", "  'a.a': 'A',", "  'b.b': 'B',", "  'z.z': 'Z',"));
  assert.equal(set(source.replaceAll('\n', '\r\n'), 'c.c', 'C', []), fr("  'c.c': 'C',", "  'a.a': 'A',", "  'b.b': 'B',", "  'z.z': 'Z',").replaceAll('\n', '\r\n'));
});

test('a file indented with tabs: read, added to and removed from', () => {
  const source = fr("\t'a.a': 'A',", "\t'b.b': 'B',\t// about b");
  assert.deepEqual(values(read(source)), [['a.a', 'A'], ['b.b', 'B']]);
  assert.equal(set(source, 'c.c', 'C', ['a.a', 'c.c']), fr("\t'a.a': 'A',", "\t'c.c': 'C',", "\t'b.b': 'B',\t// about b"));
  assert.equal(withoutTexts(source, read(source), new Set(['b.b'])), fr("\t'a.a': 'A',", '\t// about b'));
});

test('the comments inside a removed entry stay, and nothing ends up in one', () => {
  const remove = (source: string, ...names: string[]) => withoutTexts(source, read(source), new Set(names));
  const source = fr("  'a.a': // one", "    'http://a', // after", "  'b.b' // two", "  : 'B' // three", '  ,', "  'c.c': 'C',");
  assert.equal(remove(source, 'b.b'), fr("  'a.a': // one", "    'http://a', // after", '  // two', '  // three', "  'c.c': 'C',"));
  assert.equal(remove(source, 'a.a'), fr('  // one', '  // after', "  'b.b' // two", "  : 'B' // three", '  ,', "  'c.c': 'C',"));
  assert.equal(remove(source.replaceAll('\n', '\r\n'), 'b.b', 'c.c'), fr("  'a.a': // one", "    'http://a', // after", '  // two', '  // three').replaceAll('\n', '\r\n'));
  const shared = fr("  '//a': // one", "  'A', 'b.b': 'B', 'c.c': // two", "  'C',");
  assert.equal(remove(shared, '//a'), fr('  // one', "  'b.b': 'B', 'c.c': // two", "  'C',"));
  assert.equal(remove(shared, 'c.c'), fr("  '//a': // one", "  'A', 'b.b': 'B', // two"));
  assert.deepEqual(values(read(remove(shared, 'b.b'))), [['//a', 'A'], ['c.c', 'C']]);
});

test('a text added to an empty object, and to entries written on one line', () => {
  assert.equal(set(fr(), 'a.a', 'A', []), fr("  'a.a': 'A',"));
  assert.equal(set(fr().replace('{\n};', '{};'), 'a.a', 'A', []), fr("  'a.a': 'A',"));
  assert.equal(set(fr('  // none yet'), 'a.a', 'A', []), fr("  'a.a': 'A',", '  // none yet'));
  const one = fr("  'a.a': 'A', 'c.c': 'C',");
  assert.equal(set(one, 'b.b', 'B', ['a.a', 'b.b']), fr("  'a.a': 'A', 'b.b': 'B', 'c.c': 'C',"));
  const inline = "import type { StringsType } from './keys.js'; const fr: StringsType = { 'a.a': 'A', }; export default fr;";
  assert.equal(set(inline, 'b.b', 'B', []), inline.replace("{ 'a.a'", "{ 'b.b': 'B', 'a.a'"));
});

test('entries removed take their line, unless something else is on it', () => {
  const remove = (source: string, ...names: string[]) => withoutTexts(source, read(source), new Set(names));
  const source = fr("  'a.a': 'A',", "  'b.b': 'B', // about b", "  'c.c': 'C', 'd.d': 'D',", "  'e.e':", "    'E',");
  assert.equal(remove(source, 'a.a', 'e.e'), fr("  'b.b': 'B', // about b", "  'c.c': 'C', 'd.d': 'D',"));
  assert.equal(remove(source, 'b.b', 'c.c'), fr("  'a.a': 'A',", '  // about b', "  'd.d': 'D',", "  'e.e':", "    'E',"));
  assert.equal(remove(source.replaceAll('\n', '\r\n'), 'a.a', 'b.b', 'c.c', 'd.d', 'e.e'), fr('  // about b').replaceAll('\n', '\r\n'));
  assert.equal(remove(source, 'x.x'), source);
});

test('keys added to keys.ts go to its end, those it has are left', () => {
  const source = keys("  'b.b': 'b.b',");
  const add = (text: string, names: string[]) => withKeys(text, readKeysFile('k', text), names);
  assert.equal(add(source, ['b.b', 'a.a', 'c.c', 'a.a']), keys("  'b.b': 'b.b',", "  'a.a': 'a.a',", "  'c.c': 'c.c',"));
  assert.equal(add(source, ['b.b']), source);
  assert.equal(add(keys(), ['a.a']), keys("  'a.a': 'a.a',"));
});

test('texts are added at the end of a language file; none leaves it as it is', () => {
  const source = textsFile('en', { a: 'A' }, ['a'], '\r\n');
  const entries = readTextsFile('en.ts', source);
  assert.equal(withNewTexts(source, entries, [['b', "B's"], ['c', 'C']]), textsFile('en', { a: 'A', b: "B's", c: 'C' }, ['a', 'b', 'c'], '\r\n'));
  assert.equal(withNewTexts(source, entries, []), source);
});

test('the refusals of a file in the way and of two formats', () => {
  designError(textFileTakenError('ui/i18n/en.ts'), 'text-file-taken', 'ui/i18n/en.ts is there already and is not what would be written: move or delete it', { path: 'ui/i18n/en.ts' });
  designError(textFormatMixedError('', 'client/web'), 'text-format-mixed', 'The texts of the shared space and of client/web are not in the same format (JSON and typed): convert the JSON one first with the migrate command', { from: '', to: 'client/web' });
});

test('the refusal of a .json file that changed during the migration', () => {
  designError(textChangedError('ui/i18n/fr.json'), 'text-changed', 'ui/i18n/fr.json changed during the migration: run the migrate command again', { path: 'ui/i18n/fr.json' });
});

test('the refusal of a text file that is there and cannot be read', () => {
  designError(textFileUnreadableError('ui/i18n'), 'text-file-unreadable', 'ui/i18n cannot be read (a folder or a file in its place, or a link that leads nowhere or outside the design): fix or remove it', { path: 'ui/i18n' });
});

test('the two files the shipped skill shows are read by the toolkit', () => {
  const page = readFileSync(new URL('../../.agents/skills/design-toolkit/references/structure.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const section = page.slice(page.indexOf('## Texts: i18n/'), page.indexOf('## Tokens:'));
  const blocks = [...section.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map((found) => found[1]);
  assert.equal(blocks.length, 2);
  assert.deepEqual(values(readKeysFile('i18n/keys.ts', blocks[0]!)), [['common.save', 'common.save'], ['home.title', 'home.title']]);
  assert.deepEqual(values(readTextsFile('i18n/fr.ts', blocks[1]!)), [['common.save', 'Enregistrer'], ['home.title', 'Accueil']]);
});
