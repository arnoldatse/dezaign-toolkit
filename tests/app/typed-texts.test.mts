// The typed texts (i18n/keys.ts and <lang>.ts) in the use cases, on the in-memory design: read and written, described, moved with
// a page, checked, converted by migrate. A typed text file is expected as its whole text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReadDictionaryUseCase, ReadTextUseCase, SetTextUseCase } from '../../dist/toolkit/tools/app/texts/use-cases.mjs';
import { DescribeSpacesUseCase, MoveSpaceEntryUseCase } from '../../dist/toolkit/tools/app/spaces/use-cases.mjs';
import { MigrateDesignUseCase } from '../../dist/toolkit/tools/app/migrate/use-cases.mjs';
import { readSpaceTexts, writeTexts } from '../../dist/toolkit/tools/app/shared/texts.mjs';
import { readTextsToConvert } from '../../dist/toolkit/tools/app/shared/texts.mjs';
import { fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { refusedLater } from './helpers/refused.mts';
import type { RelinkPages } from '../../dist/toolkit/tools/app/spaces/use-cases.mjs';

const keys = (...names: string[]) => `export const StringKeys = {
${names.map((name) => `  '${name}': '${name}',\n`).join('')}} as const;
export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];
export type StringsType = Record<StringKeys, string>;
`;
const texts = (lang: string, entries: Record<string, string>) => `import type { StringsType } from './keys.js';
const ${lang}: StringsType = {
${Object.entries(entries).map(([key, value]) => `  '${key}': '${value}',\n`).join('')}};
export default ${lang};
`;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const DESIGN = json({
  languages: ['en', 'fr'],
  defaultLanguage: 'en',
  spaces: [{ id: 'client', title: 'Client' }, { id: 'shop', title: 'Shop' }],
  pages: [{ id: 'login', space: 'client' }],
  components: [],
});
const pathsOf = (files: MemoryDesignFiles) => [...files.files.keys()].sort();
const contentsOf = (files: MemoryDesignFiles) => Object.fromEntries([...files.files.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
const NOT_UTF8 = new Uint8Array([0x7b, 0x22, 0xe9, 0x22, 0x3a, 0x31, 0x7d]);
const notUtf8 = (path: string) => `${path} is not UTF-8 text: save it as UTF-8 first`;

const typedDesign = (extra: Record<string, string | Uint8Array> = {}) => new MemoryDesignFiles({
  'design.json': DESIGN,
  'ui/i18n/keys.ts': keys('home.a', 'home.title'),
  'ui/i18n/en.ts': texts('en', { 'home.a': 'A', 'home.title': 'Home' }),
  'ui/i18n/fr.ts': texts('fr', { 'home.title': 'Accueil' }),
  ...extra,
});

test('a typed key is read in every language, and written where it is, only its literal changed', async () => {
  const files = typedDesign();
  assert.deepEqual((await new ReadTextUseCase({ files }).execute({ key: 'home.title' })).values, { 'home.title': { en: 'Home', fr: 'Accueil' } });
  const set = new SetTextUseCase({ files });
  assert.deepEqual(await set.execute({ lang: 'en', key: 'home.title', value: "Ann's home" }), { lang: 'en', key: 'home.title', value: "Ann's home", before: 'Home', level: '' });
  assert.equal(files.files.get('ui/i18n/en.ts'), texts('en', { 'home.a': 'A', 'home.title': "Ann\\'s home" }));
  assert.deepEqual(files.writes, ['ui/i18n/en.ts']);
});

test('a key a language file has not got is added where keys.ts lists it; a missing language file is made', async () => {
  const files = typedDesign();
  const set = new SetTextUseCase({ files });
  assert.deepEqual(await set.execute({ lang: 'fr', key: 'home.a', value: 'Ah' }), { lang: 'fr', key: 'home.a', value: 'Ah', before: null, level: '' });
  assert.equal(files.files.get('ui/i18n/fr.ts'), texts('fr', { 'home.a': 'Ah', 'home.title': 'Accueil' }));
  files.files.delete('ui/i18n/fr.ts');
  await set.execute({ lang: 'fr', key: 'home.a', value: 'Ah' });
  assert.equal(files.files.get('ui/i18n/fr.ts'), texts('fr', { 'home.a': 'Ah' }));
});

test('a text file that cannot be read safely is refused and nothing is written', async () => {
  const files = typedDesign({ 'ui/i18n/keys.ts': NOT_UTF8 });
  await refusedLater(() => new SetTextUseCase({ files }).execute({ lang: 'en', key: 'home.title', value: 'X' }), 'file-not-utf8', notUtf8('ui/i18n/keys.ts'), { path: 'ui/i18n/keys.ts' });
  assert.deepEqual(files.writes, []);
});

test('the dictionary of a typed level: its own texts, null without the language file, not typed for anything else', async () => {
  const files = typedDesign({ 'ui/client/i18n/en.json': '{}' });
  const read = new ReadDictionaryUseCase({ files });
  assert.deepEqual(await read.execute({ lang: 'en' }), { typed: true, dictionary: { 'home.a': 'A', 'home.title': 'Home' } });
  assert.deepEqual(await read.execute({ space: '', lang: 'de' }), { typed: true, dictionary: null });
  const others = [{ space: 'client', lang: 'en' }, { space: '../x', lang: 'en' }, { space: 'client/', lang: 'en' }, { lang: 'keys' }, { lang: '../en' }];
  assert.equal(others.length, 5);
  for (const input of others) assert.deepEqual(await read.execute(input), { typed: false });
});

test('each level of the chain keeps its own format: a JSON space under typed shared texts, and the other way round', async () => {
  const mixed = typedDesign({ 'ui/client/i18n/en.json': '{"client.x":"X"}' });
  assert.equal((await new ReadTextUseCase({ files: mixed }).execute({ key: 'client.x', space: 'client' })).level, 'client');
  const set = new SetTextUseCase({ files: mixed });
  await set.execute({ lang: 'en', key: 'client.x', value: 'Y', space: 'client' });
  await set.execute({ lang: 'en', key: 'home.title', value: 'T', space: 'client' });
  assert.deepEqual(mixed.writes, ['ui/client/i18n/en.json', 'ui/i18n/en.ts']);
  const other = new MemoryDesignFiles({
    'design.json': DESIGN,
    'ui/i18n/en.json': '{"home.title":"Home"}',
    'ui/client/i18n/keys.ts': keys('client.x'),
    'ui/client/i18n/en.ts': texts('en', { 'client.x': 'X' }),
  });
  assert.deepEqual(await new ReadDictionaryUseCase({ files: other }).execute({ space: 'client', lang: 'en' }), { typed: true, dictionary: { 'client.x': 'X' } });
  const write = new SetTextUseCase({ files: other });
  await write.execute({ lang: 'en', key: 'client.x', value: 'Y', space: 'client' });
  await write.execute({ lang: 'en', key: 'home.title', value: 'T', space: 'client' });
  assert.deepEqual(other.writes, ['ui/client/i18n/en.ts', 'ui/i18n/en.json']);
});

test('a space named with an id out of the usual form is served when it was converted', async () => {
  const ids = ['Client_A', 'client/', 'lib'];
  const files = new MemoryDesignFiles({
    'design.json': json({ languages: ['en'], defaultLanguage: 'en', spaces: ids.map((id) => ({ id })) }),
    'ui/Client_A/i18n/en.json': '{"a.a":"A"}',
    'ui/client/i18n/en.json': '{"a.a":"A"}',
    'ui/lib/i18n/en.json': '{"a.a":"A"}',
  });
  assert.equal((await new MigrateDesignUseCase({ files }).execute()).failed, false);
  const read = new ReadDictionaryUseCase({ files });
  assert.equal(ids.length, 3);
  for (const space of [...ids, '/client', './client']) assert.deepEqual(await read.execute({ space, lang: 'en' }), { typed: true, dictionary: { 'a.a': 'A' } });
  for (const space of ['../ui/client', 'a\\b']) assert.deepEqual(await read.execute({ space, lang: 'en' }), { typed: false });
});

const malformed: [string, string][] = [['ui/i18n/en.ts', 'nope'], ['ui/i18n/keys.ts', 'nope']];
for (const [path, text] of malformed) {
  test(`a malformed ${path} is refused by the Edit mode with its line, and nothing is written`, async () => {
    const files = typedDesign({ [path]: text });
    const message = `${path} cannot be read: it does not have the form of a text file (line 1)`;
    const params = { path, line: 1, problem: 'form' };
    await refusedLater(() => new SetTextUseCase({ files }).execute({ lang: 'en', key: 'home.title', value: 'X' }), 'text-file', message, params);
    if (path.endsWith('en.ts')) {
      await refusedLater(() => new ReadTextUseCase({ files }).execute({ key: 'home.title' }), 'text-file', message, params);
      await refusedLater(() => new ReadDictionaryUseCase({ files }).execute({ lang: 'en' }), 'text-file', message, params);
    }
    assert.deepEqual(files.writes, []);
  });
}

test('a language file made by the Edit mode takes the line endings of keys.ts, and a write that fails leaves none', async () => {
  const crlf = typedDesign({ 'ui/i18n/keys.ts': keys('home.a', 'home.title').replaceAll('\n', '\r\n') });
  crlf.files.delete('ui/i18n/fr.ts');
  await new SetTextUseCase({ files: crlf }).execute({ lang: 'fr', key: 'home.a', value: 'Ah' });
  assert.equal(crlf.files.get('ui/i18n/fr.ts'), texts('fr', { 'home.a': 'Ah' }).replaceAll('\n', '\r\n'));
  const failing = typedDesign();
  failing.files.delete('ui/i18n/fr.ts');
  failAfterWrite(failing, 'ui/i18n/fr.ts');
  await assert.rejects(new SetTextUseCase({ files: failing }).execute({ lang: 'fr', key: 'home.a', value: 'Ah' }), { message: 'disk full' });
  assert.equal(failing.files.has('ui/i18n/fr.ts'), false);
  const existing = typedDesign();
  failAfterWrite(existing, 'ui/i18n/en.ts', false);
  await assert.rejects(new SetTextUseCase({ files: existing }).execute({ lang: 'en', key: 'home.title', value: 'X' }), { message: 'disk full' });
  assert.equal(existing.files.get('ui/i18n/en.ts'), texts('en', { 'home.a': 'A', 'home.title': 'Home' }));
});

test('a keys.ts that is a link leading nowhere is not there: the space is not typed', async () => {
  const files = new LinkedDesignFiles({ 'design.json': DESIGN }, ['ui/i18n/keys.ts']);
  assert.deepEqual(await new ReadDictionaryUseCase({ files }).execute({ lang: 'en' }), { typed: false });
});

test('a typed space has the languages of its .ts files, without keys.ts nor a declaration file', async () => {
  const files = typedDesign({ 'ui/i18n/keys.d.ts': '', 'ui/i18n/de.json': '{}', 'ui/client/i18n/en.ts': '' });
  const spaces = await new DescribeSpacesUseCase({ files }).execute();
  assert.deepEqual(spaces.map((space) => [space.id, space.files.i18n]), [['', ['en', 'fr']], ['client', []], ['shop', []]]);
});

test('the check is given the texts of a typed space, with keys.ts and the .json files left beside', async () => {
  const files = typedDesign({ 'ui/i18n/en.json': '{}' });
  assert.deepEqual(await readSpaceTexts(files, '', ['en', 'fr']), {
    format: 'typed',
    keys: keys('home.a', 'home.title'),
    files: new Map([['en', texts('en', { 'home.a': 'A', 'home.title': 'Home' })], ['fr', texts('fr', { 'home.title': 'Accueil' })]]),
    leftover: ['en.json'],
  });
});

/** The write of a path fails; with `first`, after the file is made, as a disk that fills up. */
function failAfterWrite(files: MemoryDesignFiles, failing: string, first = true) {
  const write = files.write.bind(files);
  files.write = async (path, text) => {
    if (path !== failing) return write(path, text);
    if (first) await write(path, text);
    throw new Error('disk full');
  };
}

// -- moving

const relinkPages: RelinkPages = { plan: async () => [], execute: async () => {} };
const move = (files: MemoryDesignFiles, to: string) => new MoveSpaceEntryUseCase({ files, relinkPages }).execute({ kind: 'pages', id: 'login', from: 'client', to });
const source = {
  'ui/client/pages/login/index.html': '<p>login</p>',
  'ui/client/i18n/keys.ts': keys('client.x', 'login.help', 'login.title'),
  'ui/client/i18n/en.ts': texts('en', { 'client.x': 'X', 'login.help': 'Help', 'login.title': 'Login' }),
  'ui/client/i18n/fr.ts': texts('fr', { 'client.x': 'X', 'login.title': 'Connexion' }),
};

test('a page moved into a typed space takes its typed texts; a key the target has stays', async () => {
  const files = new MemoryDesignFiles({
    'design.json': DESIGN,
    ...source,
    'ui/shop/i18n/keys.ts': keys('login.help'),
    'ui/shop/i18n/en.ts': texts('en', { 'login.help': 'Old' }),
    'ui/shop/i18n/fr.ts': texts('fr', {}),
  });
  assert.deepEqual(await move(files, 'shop'), { id: 'login', space: 'shop', texts: 2, kept: ['login.help'] });
  assert.equal(files.files.get('ui/shop/i18n/keys.ts'), keys('login.help', 'login.title'));
  assert.equal(files.files.get('ui/shop/i18n/en.ts'), texts('en', { 'login.help': 'Old', 'login.title': 'Login' }));
  assert.equal(files.files.get('ui/shop/i18n/fr.ts'), texts('fr', { 'login.title': 'Connexion' }));
  assert.equal(files.files.get('ui/client/i18n/keys.ts'), keys('client.x', 'login.help'));
  assert.equal(files.files.get('ui/client/i18n/en.ts'), texts('en', { 'client.x': 'X', 'login.help': 'Help' }));
  assert.equal(files.files.get('ui/client/i18n/fr.ts'), texts('fr', { 'client.x': 'X' }));
});

test('a target without texts becomes typed: every language gets its file and keys.ts is written after them', async () => {
  const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...source });
  await move(files, 'shop');
  assert.equal(files.files.get('ui/shop/i18n/en.ts'), texts('en', { 'login.help': 'Help', 'login.title': 'Login' }));
  assert.equal(files.files.get('ui/shop/i18n/fr.ts'), texts('fr', { 'login.title': 'Connexion' }));
  assert.equal(files.files.get('ui/shop/i18n/keys.ts'), keys('login.help', 'login.title'));
  assert.deepEqual(files.writes.filter((path) => path.includes('i18n')), ['ui/shop/i18n/en.ts', 'ui/shop/i18n/fr.ts', 'ui/shop/i18n/keys.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/fr.ts', 'ui/client/i18n/keys.ts']);
});

test('a language with no text to take still gets its file in a space that becomes typed', async () => {
  const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...source, 'ui/client/i18n/fr.ts': texts('fr', { 'client.x': 'X' }) });
  await move(files, 'shop');
  assert.equal(files.files.get('ui/shop/i18n/fr.ts'), texts('fr', {}));
  assert.deepEqual(files.writes.filter((path) => path.includes('i18n')), ['ui/shop/i18n/en.ts', 'ui/shop/i18n/fr.ts', 'ui/shop/i18n/keys.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/keys.ts']);
});

const unsorted = {
  'ui/client/pages/login/index.html': '<p>login</p>',
  'ui/client/i18n/keys.ts': keys('login.z', 'login.a'),
  'ui/client/i18n/en.ts': texts('en', { 'login.z': 'Z', 'login.a': 'A' }),
  'ui/client/i18n/fr.ts': texts('fr', { 'login.z': 'Zed', 'login.a': 'Ah' }),
};

test('into a typed space: a missing language file is made, the keys in one sorted order, its line endings', async () => {
  const files = new MemoryDesignFiles({
    'design.json': DESIGN,
    ...unsorted,
    'ui/shop/i18n/keys.ts': keys().replaceAll('\n', '\r\n'),
    'ui/shop/i18n/en.ts': `// mine\r\n${texts('en', {}).replaceAll('\n', '\r\n')}`,
  });
  await move(files, 'shop');
  const crlf = (text: string) => text.replaceAll('\n', '\r\n');
  assert.equal(files.files.get('ui/shop/i18n/keys.ts'), crlf(keys('login.a', 'login.z')));
  assert.equal(files.files.get('ui/shop/i18n/en.ts'), crlf(`// mine\n${texts('en', { 'login.a': 'A', 'login.z': 'Z' })}`));
  assert.equal(files.files.get('ui/shop/i18n/fr.ts'), crlf(texts('fr', { 'login.a': 'Ah', 'login.z': 'Zed' })));
  assert.deepEqual(files.writes.filter((path) => path.includes('i18n')), ['ui/shop/i18n/en.ts', 'ui/shop/i18n/fr.ts', 'ui/shop/i18n/keys.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/fr.ts', 'ui/client/i18n/keys.ts']);
});

test('into a typed space: a language with no text to take is written in neither space', async () => {
  const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...unsorted, 'ui/client/i18n/fr.ts': texts('fr', {}), 'ui/shop/i18n/keys.ts': keys() });
  await move(files, 'shop');
  assert.deepEqual(files.writes.filter((path) => path.includes('i18n')), ['ui/shop/i18n/en.ts', 'ui/shop/i18n/keys.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/keys.ts']);
  assert.equal(files.files.has('ui/shop/i18n/fr.ts'), false);
});

test('a page without texts moves between two formats: only design.json is written among the texts', async () => {
  const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...source, 'ui/client/i18n/en.ts': texts('en', {}), 'ui/client/i18n/fr.ts': texts('fr', {}), 'ui/shop/i18n/en.json': '{}' });
  assert.deepEqual(await move(files, 'shop'), { id: 'login', space: 'shop', texts: 0, kept: [] });
  assert.deepEqual(files.writes, ['design.json']);
});

const refusedMoves: [name: string, extra: Record<string, string | Uint8Array>, code: string, message: string, params: Record<string, unknown>, from?: Record<string, string>][] = [
  ['two formats', { 'ui/shop/i18n/en.json': '{}' }, 'text-format-mixed', 'The texts of client and of shop are not in the same format (JSON and typed): convert the JSON one first with the migrate command', { from: 'client', to: 'shop' }],
  ['a file in the way', { 'ui/shop/i18n/fr.ts': 'mine' }, 'text-file-taken', 'ui/shop/i18n/fr.ts is there already and is not what would be written: move or delete it', { path: 'ui/shop/i18n/fr.ts' }],
  ['a damaged target', { 'ui/shop/i18n/keys.ts': 'nope' }, 'text-file', 'ui/shop/i18n/keys.ts cannot be read: it does not have the form of a text file (line 1)', { path: 'ui/shop/i18n/keys.ts', line: 1, problem: 'form' }],
  ['a target that is not UTF-8', { 'ui/shop/i18n/keys.ts': keys(), 'ui/shop/i18n/en.ts': NOT_UTF8 }, 'file-not-utf8', notUtf8('ui/shop/i18n/en.ts'), { path: 'ui/shop/i18n/en.ts' }],
];
refusedMoves.push([
  'a JSON source into a space that only has keys.ts',
  { 'ui/shop/i18n/keys.ts': keys() },
  'text-format-mixed',
  'The texts of client and of shop are not in the same format (JSON and typed): convert the JSON one first with the migrate command',
  { from: 'client', to: 'shop' },
  { 'ui/client/pages/login/index.html': '<p>login</p>', 'ui/client/i18n/en.json': '{"login.title":"Login"}' },
]);
for (const [name, extra, code, message, params, from = source] of refusedMoves) {
  test(`a move refused for ${name} moves and writes nothing`, async () => {
    const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...from, ...extra });
    const before = contentsOf(files);
    await refusedLater(() => move(files, 'shop'), code, message, params);
    assert.deepEqual(contentsOf(files), before);
    assert.deepEqual(files.writes, []);
  });
}

const failedWrites: [string, Record<string, string>, string][] = [
  ['a space that becomes typed', {}, 'ui/shop/i18n/keys.ts'],
  ['a typed space', { 'ui/shop/i18n/keys.ts': keys(), 'ui/shop/i18n/en.ts': texts('en', {}), 'ui/shop/i18n/fr.ts': texts('fr', {}) }, 'ui/shop/i18n/keys.ts'],
  ['a JSON space', { 'ui/shop/i18n/en.json': '{}', 'ui/shop/i18n/fr.json': '{}' }, 'ui/shop/i18n/fr.json'],
];
for (const [name, extra, failing] of failedWrites) {
  test(`a failed write into ${name} keeps what was there and the source texts`, async () => {
    const from = name === 'a JSON space' ? { 'ui/client/pages/login/index.html': '', 'ui/client/i18n/en.json': '{"login.a":"A"}', 'ui/client/i18n/fr.json': '{"login.a":"Ah"}' } : source;
    const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...from, ...extra });
    failAfterWrite(files, failing);
    await assert.rejects(move(files, 'shop'), { message: 'disk full' });
    assert.deepEqual(pathsOf(files).filter((path) => path.startsWith('ui/shop/i18n/')), Object.keys(extra).sort());
    for (const [path, text] of Object.entries(from)) if (path.includes('i18n')) assert.equal(files.files.get(path), text);
  });
}

test('a removal that fails too does not hide the error of the write', async () => {
  const files = new MemoryDesignFiles({ 'design.json': DESIGN, ...source });
  failAfterWrite(files, 'ui/shop/i18n/keys.ts');
  const remove = files.removeFile.bind(files);
  files.removeFile = async (path) => {
    if (path.includes('i18n')) throw new Error('EPERM');
    return remove(path);
  };
  await assert.rejects(move(files, 'shop'), { message: 'disk full' });
});

const linkTaken = (path: string): [string, string, { path: string }] => ['text-file-taken', `${path} is there already and is not what would be written: move or delete it`, { path }];
const links: [string, string[], string[], string][] = [
  ['a broken link for a language', ['ui/shop/i18n/en.ts'], [], 'ui/shop/i18n/en.ts'],
  ['a broken link for keys.ts', ['ui/shop/i18n/keys.ts'], [], 'ui/shop/i18n/keys.ts'],
  ['a link to a folder', [], ['ui/shop/i18n/fr.ts'], 'ui/shop/i18n/fr.ts'],
];
for (const [name, broken, toFolders, path] of links) {
  test(`a move onto ${name} is refused and the link stays`, async () => {
    const files = new LinkedDesignFiles({ 'design.json': DESIGN, ...source }, broken, toFolders);
    const before = contentsOf(files);
    await refusedLater(() => move(files, 'shop'), ...linkTaken(path));
    assert.deepEqual([contentsOf(files), files.writes, files.links], [before, [], [path]]);
  });
}

test('a move into a typed space onto a link for a missing language is refused', async () => {
  const files = new LinkedDesignFiles({ 'design.json': DESIGN, ...source, 'ui/shop/i18n/keys.ts': keys() }, ['ui/shop/i18n/en.ts']);
  await refusedLater(() => move(files, 'shop'), ...linkTaken('ui/shop/i18n/en.ts'));
  assert.deepEqual(files.links, ['ui/shop/i18n/en.ts']);
});

// -- migrate

const ENGLISH_FRENCH = json({ languages: ['en', 'fr'], defaultLanguage: 'en' });
const jsonDesign = (extra: Record<string, string | Uint8Array> = {}) => new MemoryDesignFiles({
  'design.json': ENGLISH_FRENCH,
  'i18n/en.json': '{"home.title":"Home"}',
  'i18n/fr.json': '{"home.title":"Accueil"}',
  ...extra,
});
const jsonTexts = { 'design.json': ENGLISH_FRENCH, 'ui/i18n/en.json': '{"home.title":"Home"}', 'ui/i18n/fr.json': '{"home.title":"Accueil"}' };
const TSCONFIG_LINE = 'If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" (if it has no "exclude" yet, list its output folder there too, such as "dist"), or its own type check reads the design.';
const CONVERTED = ['ui/i18n/en.json', 'ui/i18n/fr.json'];
const migrate = (files: MemoryDesignFiles, dryRun = false) => new MigrateDesignUseCase({ files }).execute({ dryRun });
const TYPED_PATHS = ['design.json', 'ui/i18n/en.ts', 'ui/i18n/fr.ts', 'ui/i18n/keys.ts'];

test('migrate converts the texts, read where they are before the move; a second run changes nothing', async () => {
  const files = jsonDesign();
  const before = contentsOf(files);
  const preview = await migrate(files, true);
  assert.deepEqual([preview.converted, preview.failed, preview.lines], [CONVERTED, false, ['Would move: i18n', `Would convert to typed texts (keys.ts and <lang>.ts beside them): ${CONVERTED.join(', ')}`, TSCONFIG_LINE, 'Dry run: nothing changed.']]);
  assert.deepEqual([files.writes, contentsOf(files)], [[], before]);
  const run = await migrate(files);
  assert.deepEqual([run.converted, run.problems, run.failed], [CONVERTED, [], false]);
  assert.deepEqual(pathsOf(files), TYPED_PATHS);
  assert.deepEqual(files.writes, ['ui/i18n/en.ts', 'ui/i18n/fr.ts', 'ui/i18n/keys.ts']);
  assert.equal(files.files.get('ui/i18n/fr.ts'), texts('fr', { 'home.title': 'Accueil' }));
  const after = contentsOf(files);
  assert.deepEqual((await migrate(files)).lines, ['Nothing to move: the design is already in the current layout.']);
  assert.deepEqual(contentsOf(files), after);
});

const refusals: [string, Record<string, string | Uint8Array>, string[]][] = [
  ['a text file that is not UTF-8', { 'i18n/fr.json': NOT_UTF8 }, [notUtf8('ui/i18n/fr.json')]],
  ['a text that is not JSON', { 'i18n/fr.json': '{' }, ['ui/i18n/fr.json: not valid JSON']],
  ['languages that are not a list', { 'design.json': '{"languages":"en"}' }, ['design.json: "languages" is not a list']],
  ['spaces that are not a list', { 'design.json': '{"languages":["en"],"spaces":{}}' }, ['design.json: "spaces" is not a list']],
  ['a space that cannot be a folder', { 'design.json': '{"languages":["en"],"spaces":[{"id":".."}]}' }, ['design.json: the space ".." cannot name a folder']],
  ['a typed file in the way', { 'i18n/en.ts': 'mine' }, ['ui/i18n/en.ts is there already and is not what would be written: move or delete it']],
];
for (const [name, extra, problems] of refusals) {
  test(`migrate with ${name}: the layout moves, nothing is converted and it says why`, async () => {
    for (const dryRun of [true, false]) {
      const files = jsonDesign(extra);
      const result = await migrate(files, dryRun);
      assert.deepEqual([result.converted, result.problems, result.failed], [[], problems, true]);
      assert.deepEqual(result.lines.slice(1, problems.length + 2), [dryRun ? 'Texts that would not be converted (none would be):' : 'Texts not converted (none was):', ...problems.map((problem) => `  ${problem}`)]);
      assert.deepEqual(files.writes, []);
      assert.equal(files.files.has(dryRun ? 'i18n/en.json' : 'ui/i18n/en.json'), true);
    }
  });
}

test('a design.json that cannot be read says nothing when no space has JSON texts to convert', async () => {
  const designs: Record<string, string>[] = [
    { 'design.json': '{ bad', 'pages/a.md': 'a' },
    { 'design.json': 'null', 'ui/i18n/keys.ts': keys(), 'ui/i18n/en.json': '{}' },
    { 'pages/a.md': 'a' },
    { 'design.json': '{ bad', 'ui/wireframes/home.json': '{}' },
    { 'design.json': '{ bad', 'i18n/keys.ts': keys(), 'i18n/en.json': '{}' },
  ];
  assert.equal(designs.length, 5);
  for (const design of designs) {
    const result = await migrate(new MemoryDesignFiles(design));
    assert.deepEqual([result.problems, result.failed], [[], false]);
  }
  const space = await migrate(new MemoryDesignFiles({ 'ui/client/i18n/en.json': '{}' }));
  assert.deepEqual([space.problems, space.failed], [['design.json: missing'], true]);
});

test('the typed files an interrupted conversion left, with the same text, are written again', async () => {
  const files = jsonDesign({ 'i18n/en.ts': texts('en', { 'home.title': 'Home' }) });
  assert.equal((await migrate(files)).failed, false);
  assert.deepEqual(pathsOf(files), TYPED_PATHS);
});

test('a write that fails in the middle of a conversion leaves a JSON design', async () => {
  const files = jsonDesign();
  const write = files.write.bind(files);
  files.write = async (path, text) => {
    if (path === 'ui/i18n/keys.ts') throw new Error('disk full');
    return write(path, text);
  };
  await assert.rejects(migrate(files), { message: 'disk full' });
  assert.deepEqual(pathsOf(files), ['design.json', 'ui/i18n/en.json', 'ui/i18n/fr.json']);
  files.write = write;
  assert.equal((await migrate(files)).failed, false);
  assert.deepEqual(pathsOf(files), TYPED_PATHS);
});

test('migrate over a link, or a folder, where a typed file goes: refused in the dry run and in the run, and the link stays', async () => {
  // `links`: what a LinkedDesignFiles holds, none in the plain fake
  const cases: [MemoryDesignFiles & { links?: string[] }, string][] = [
    [new LinkedDesignFiles(jsonTexts, ['ui/i18n/en.ts']), 'ui/i18n/en.ts'],
    [new LinkedDesignFiles(jsonTexts, ['ui/i18n/keys.ts']), 'ui/i18n/keys.ts'],
    [new LinkedDesignFiles(jsonTexts, [], ['ui/i18n/fr.ts']), 'ui/i18n/fr.ts'],
    [new MemoryDesignFiles({ ...jsonTexts, 'ui/i18n/en.ts/x.md': '' }), 'ui/i18n/en.ts'],
  ];
  assert.equal(cases.length, 4);
  for (const [files, path] of cases) {
    const before = contentsOf(files);
    for (const dryRun of [true, false]) {
      const result = await migrate(files, dryRun);
      assert.deepEqual([result.failed, result.problems], [true, [linkTaken(path)[1]]]);
    }
    assert.deepEqual([contentsOf(files), files.writes], [before, []]);
    if (files.links) assert.deepEqual(files.links, [path]);
  }
});

test('a .json file that changes during the conversion converts nothing; the next run converts the new text', async () => {
  const files = jsonDesign();
  const write = files.write.bind(files);
  files.write = async (path, text) => {
    await write(path, text);
    if (path === 'ui/i18n/en.ts') files.files.set('ui/i18n/fr.json', '{"home.title":"Edited"}');
  };
  const result = await migrate(files);
  const problem = 'ui/i18n/fr.json changed during the migration: run the migrate command again';
  assert.deepEqual([result.converted, result.problems, result.failed, result.lines.slice(1, 3)], [[], [problem], true, ['Texts not converted (none was):', `  ${problem}`]]);
  assert.deepEqual(pathsOf(files), ['design.json', 'ui/i18n/en.json', 'ui/i18n/fr.json']);
  // read again before the first keys.ts, which is never written
  assert.deepEqual(files.writes, ['ui/i18n/en.ts', 'ui/i18n/fr.ts']);
  files.write = write;
  assert.equal((await migrate(files)).failed, false);
  assert.equal(files.files.get('ui/i18n/fr.ts'), texts('fr', { 'home.title': 'Edited' }));
});

const twoSpaces = () => jsonDesign({
  'design.json': json({ languages: ['en', 'fr'], defaultLanguage: 'en', spaces: [{ id: 'client' }] }),
  'ui/client/i18n/en.json': '{"client.a":"A"}',
  'ui/client/i18n/fr.json': '{"client.a":"Ah"}',
});

test('every space is converted, the languages of all of them before any keys.ts', async () => {
  const files = twoSpaces();
  const result = await migrate(files);
  assert.deepEqual(result.converted, [...CONVERTED, 'ui/client/i18n/en.json', 'ui/client/i18n/fr.json']);
  assert.deepEqual(files.writes, ['ui/i18n/en.ts', 'ui/i18n/fr.ts', 'ui/client/i18n/en.ts', 'ui/client/i18n/fr.ts', 'ui/i18n/keys.ts', 'ui/client/i18n/keys.ts']);
});

test('one unreadable file in one space converts no space', async () => {
  const files = twoSpaces();
  files.files.set('ui/client/i18n/fr.json', NOT_UTF8);
  const result = await migrate(files);
  assert.deepEqual([result.converted, result.problems, files.writes], [[], [notUtf8('ui/client/i18n/fr.json')], []]);
});

test('the files that stay as JSON are said and kept, and are not read', async () => {
  const files = jsonDesign({
    'design.json': json({ languages: ['en', 'fr'], defaultLanguage: 'en', spaces: [{ id: 'client' }] }),
    'i18n/de.json': NOT_UTF8,
    'ui/client/i18n/keys.ts': keys(),
    'ui/client/i18n/en.json': '{}',
  });
  const left = 'ui/i18n/de.json, ui/client/i18n/en.json';
  const preview = await migrate(files, true);
  assert.equal(preview.failed, false);
  assert.equal(preview.lines.includes(`Would stay as JSON, not converted: ${left}`), true);
  const run = await migrate(files);
  assert.equal(run.failed, false);
  assert.equal(run.lines.includes(`Left as JSON, not converted: ${left}`), true);
  assert.deepEqual([files.files.has('ui/i18n/de.json'), files.files.has('ui/client/i18n/en.json')], [true, true]);
});

test('typed texts left at the old place are seen before the move: nothing is converted', async () => {
  const files = jsonDesign({ 'i18n/keys.ts': keys(), 'i18n/en.ts': texts('en', {}) });
  const result = await migrate(files);
  assert.deepEqual([result.converted, result.lines.at(-2)], [[], 'Left as JSON, not converted: ui/i18n/en.json, ui/i18n/fr.json']);
});

test('the conversion is planned before the first move: a read that fails moves nothing', async () => {
  const files = jsonDesign();
  const before = contentsOf(files);
  const read = files.readToEdit.bind(files);
  files.readToEdit = async (path) => {
    if (path === 'i18n/en.json') throw new Error('EACCES');
    return read(path);
  };
  await assert.rejects(migrate(files), { message: 'EACCES' });
  assert.deepEqual(contentsOf(files), before);
});

test('a file whose name differs from a typed file by its case is in the way, in the dry run and in the run', async () => {
  const cases: [string, string][] = [['ui/i18n/EN.ts', 'ui/i18n/en.ts'], ['ui/i18n/Keys.ts', 'ui/i18n/keys.ts']];
  assert.equal(cases.length, 2);
  for (const [there, path] of cases) {
    const files = new MemoryDesignFiles({ ...jsonTexts, [there]: 'mine' });
    const before = contentsOf(files);
    for (const dryRun of [true, false]) assert.deepEqual((await migrate(files, dryRun)).problems, [linkTaken(path)[1]]);
    assert.deepEqual([contentsOf(files), files.writes], [before, []]);
  }
});

test('a roll-back removes only what was not listed, in any case', async () => {
  const files = new MemoryDesignFiles({ 'ui/i18n/EN.ts': 'mine' });
  const removed: string[] = [];
  // widened: this stand-in resolves the count that `push` gives, and no caller reads it
  (files as { removeFile: (path: string) => Promise<unknown> }).removeFile = async (path) => removed.push(path);
  const writes = [{ path: 'ui/i18n/en.ts', text: 'a' }, { path: 'ui/i18n/fr.ts', text: 'b' }];
  const check = async () => {
    throw new Error('stop');
  };
  await assert.rejects(writeTexts(files, writes, { check }), { message: 'stop' });
  assert.deepEqual(removed, ['ui/i18n/fr.ts']);
});

const unreadableRefusal = (path: string): [string, string, { path: string }] => ['text-file-unreadable', `${path} cannot be read (a folder or a file in its place, or a link that leads nowhere or outside the design): fix or remove it`, { path }];
const jsonSource = { 'ui/client/pages/login/index.html': '', 'ui/client/i18n/en.json': '{"login.a":"A"}' };
const typedSource: Record<string, string> = { ...source };
delete typedSource['ui/client/i18n/fr.ts'];
const obstacles: [string, MemoryDesignFiles, [string, string, { path: string }]][] = [
  ['a broken link for the i18n folder of the target', new LinkedDesignFiles({ 'design.json': DESIGN, ...source }, ['ui/shop/i18n']), linkTaken('ui/shop/i18n')],
  ['a file for the i18n folder of the target', new MemoryDesignFiles({ 'design.json': DESIGN, ...source, 'ui/shop/i18n': 'mine' }), linkTaken('ui/shop/i18n')],
  ['a broken link for a typed file of the source', new LinkedDesignFiles({ 'design.json': DESIGN, ...typedSource }, ['ui/client/i18n/fr.ts']), unreadableRefusal('ui/client/i18n/fr.ts')],
  ['a broken link for a JSON file of the source', new LinkedDesignFiles({ 'design.json': DESIGN, ...jsonSource }, ['ui/client/i18n/fr.json']), unreadableRefusal('ui/client/i18n/fr.json')],
  ['a broken link for keys.ts of the source', new LinkedDesignFiles({ 'design.json': DESIGN, ...jsonSource }, ['ui/client/i18n/keys.ts']), unreadableRefusal('ui/client/i18n/keys.ts')],
];
for (const [name, files, refusal] of obstacles) {
  test(`a move with ${name} is refused before the page moves`, async () => {
    const before = contentsOf(files);
    await refusedLater(() => move(files, 'shop'), ...refusal);
    assert.deepEqual([contentsOf(files), files.writes], [before, []]);
  });
}

test('a link to a folder of the design for the i18n folder is not in the way', async () => {
  const files = new LinkedDesignFiles({ 'design.json': DESIGN, 'ui/client/pages/login/index.html': '' }, [], ['ui/shop/i18n']);
  assert.deepEqual(await move(files, 'shop'), { id: 'login', space: 'shop', texts: 0, kept: [] });
});

// ui/<space>/i18n/keys.ts is 16 characters longer than the space, ui/i18n/<lang>.ts 11 longer than the language
test('a dictionary whose files are too long for the port is not a typed one', async () => {
  const space = 'a'.repeat(4080);
  const files = typedDesign({ [`ui/${space}/i18n/keys.ts`]: keys() });
  const read = new ReadDictionaryUseCase({ files });
  assert.deepEqual(await read.execute({ space, lang: 'en' }), { typed: true, dictionary: null });
  const longer = typedDesign({ [`ui/${space}a/i18n/keys.ts`]: keys() });
  assert.deepEqual(await new ReadDictionaryUseCase({ files: longer }).execute({ space: `${space}a`, lang: 'en' }), { typed: false });
  assert.deepEqual(await read.execute({ lang: 'a'.repeat(4085) }), { typed: true, dictionary: null });
  assert.deepEqual(await read.execute({ lang: 'a'.repeat(4086) }), { typed: false });
});

test('a migration stops on a refusal of a read that is not a matter of encoding', async () => {
  const files = new MemoryDesignFiles({ 'design.json': '{"languages":["en"]}', 'ui/i18n/en.json': '{}' });
  files.readToEdit = async (path) => {
    throw fileMissingError(path);
  };
  await assert.rejects(readTextsToConvert(files, '', ['en'], (path) => path), { code: 'file-missing' });
});

test('a private level is not typed, in any case, whatever texts it holds; its neighbor is', async () => {
  const level = (folder: string) => ({ [`ui/${folder}/i18n/keys.ts`]: keys('x.a'), [`ui/${folder}/i18n/en.ts`]: texts('en', { 'x.a': 'A' }) });
  const files = typedDesign({ ...level('.dezaign-s'), ...level('a/.Dezaign-S'), ...level('dezaign-s') });
  const read = new ReadDictionaryUseCase({ files });
  for (const space of ['.dezaign-s', 'a/.Dezaign-S']) assert.deepEqual(await read.execute({ space, lang: 'en' }), { typed: false }, space);
  assert.deepEqual(await read.execute({ space: 'dezaign-s', lang: 'en' }), { typed: true, dictionary: { 'x.a': 'A' } });
});
