// The use cases of the texts, on the in-memory design (behavior of the texts store of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReadTextUseCase, SetTextUseCase } from '../../dist/toolkit/tools/app/texts/use-cases.mjs';
import { LinkedDesignFiles } from './helpers/linked-design-files.mts';
import { MemoryDesignFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';

const DESIGN = '{"languages":["en","fr"],"defaultLanguage":"en","spaces":[{"id":"client","title":"Client"}]}';
const EN = '{"home.greet":"Hello {name}","home.list.count.one":"{count} item","home.list.count.other":"{count} items","home.title":"Home"}';
const FR = '{"home.list.count.one":"{count} élément","home.list.count.other":"{count} éléments","home.only":"Seulement","home.title":"Accueil"}';
const FIXTURE = {
  'design.json': DESIGN,
  'ui/i18n/en.json': EN,
  'ui/i18n/fr.json': FR,
  'ui/client/i18n/en.json': '{"client.cta":"Buy"}',
  'ui/client/pages/shop/index.html': '<p data-i18n="client.cta">home.title</p>',
  'ui/components/card/card.js': "t('home.title.long')",
  'ui/pages/home/index.html': '<h1 data-i18n="home.title"></h1>',
  'ui/pages/home/notes.md': 'home.title',
  'ui/screenshots/pages/home.html': 'home.title',
};
/** A dictionary as it was saved. */
const textsIn = (files: MemoryDesignFiles, path: string): Record<string, string> => JSON.parse(files.files.get(path) as string);
const setup = (files: Record<string, string | Uint8Array> = FIXTURE) => {
  const design = new MemoryDesignFiles(files);
  return { design, read: new ReadTextUseCase({ files: design }), set: new SetTextUseCase({ files: design }) };
};

test('a key is read in every language, with the level that has it and the pages and components that use its exact name', async () => {
  const expected = {
    key: 'home.title',
    forms: ['home.title'],
    languages: ['en', 'fr'],
    defaultLanguage: 'en',
    values: { 'home.title': { en: 'Home', fr: 'Accueil' } },
    level: '',
    uses: ['client/pages/shop/index.html', 'pages/home/index.html'],
  };
  assert.deepEqual(await setup().read.execute({ key: 'home.title' }), expected);
  assert.deepEqual(await setup().read.execute({ key: 'home.title', space: '' }), expected);
  assert.deepEqual(await setup().read.execute({ key: 'home.title', space: 'client' }), expected);
});

test('a key of a lower space wins: read and written at the client level from the client space, the shared one from the shared space', async () => {
  const CLIENT_EN = '{"client.cta":"Buy","home.title":"Client home"}';
  const { design, read, set } = setup({ ...FIXTURE, 'ui/client/i18n/en.json': CLIENT_EN });
  const reading = (en: string, level: string) => ({ key: 'home.title', forms: ['home.title'], languages: ['en', 'fr'], defaultLanguage: 'en', values: { 'home.title': { en, fr: 'Accueil' } }, level, uses: ['client/pages/shop/index.html', 'pages/home/index.html'] });
  assert.deepEqual(await read.execute({ key: 'home.title', space: 'client' }), reading('Client home', 'client'));
  assert.deepEqual(await read.execute({ key: 'home.title' }), reading('Home', ''));
  assert.deepEqual(await set.execute({ lang: 'en', key: 'home.title', value: 'Shop home', space: 'client' }), { lang: 'en', key: 'home.title', value: 'Shop home', before: 'Client home', level: 'client' });
  assert.equal(design.files.get('ui/client/i18n/en.json'), '{\n  "client.cta": "Buy",\n  "home.title": "Shop home"\n}\n');
  assert.equal(design.files.get('ui/i18n/en.json'), EN);
});

test('a count is read as its plural forms', async () => {
  assert.deepEqual(await setup().read.execute({ key: 'home.list.count' }), {
    key: 'home.list.count',
    forms: ['home.list.count.one', 'home.list.count.other'],
    languages: ['en', 'fr'],
    defaultLanguage: 'en',
    values: { 'home.list.count.one': { en: '{count} item', fr: '{count} élément' }, 'home.list.count.other': { en: '{count} items', fr: '{count} éléments' } },
    level: '',
    uses: [],
  });
});

test('a key of a space is seen from that space only, at its level; a language without it gives null', async () => {
  assert.deepEqual(await setup().read.execute({ key: 'client.cta', space: 'client' }), {
    key: 'client.cta',
    forms: ['client.cta'],
    languages: ['en', 'fr'],
    defaultLanguage: 'en',
    values: { 'client.cta': { en: 'Buy', fr: null } },
    level: 'client',
    uses: ['client/pages/shop/index.html'],
  });
  await refusedLater(() => setup().read.execute({ key: 'client.cta' }), 'text-unknown', 'Unknown text key: client.cta', { key: 'client.cta' });
});

test('a read with a bad key or space is refused before design.json is read; a design without design.json is refused', async () => {
  const { read } = setup({});
  // @ts-expect-error: no key at all is given
  await refusedLater(() => read.execute({ key: null }), 'text-key', 'Not a text key: null', { key: null });
  await refusedLater(() => read.execute({ key: 'home', space: 'Bad' }), 'text-key', 'Not a text key: home', { key: 'home' });
  await refusedLater(() => read.execute({ key: 'home.title', space: 'Bad' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad', { space: 'Bad' });
  await refusedLater(() => read.execute({ key: 'home.title', space: 'client/pages' }), 'space-name-reserved', '"pages" is a folder of the design, not a space name', { space: 'client/pages', reserved: 'pages' });
  await refusedLater(() => read.execute({ key: 'home.title' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
});

test('a text is written where the page gets it from, keys sorted, and the text before is returned', async () => {
  const { design, set } = setup();
  assert.deepEqual(await set.execute({ lang: 'fr', key: 'home.title', value: 'Page d’accueil' }), { lang: 'fr', key: 'home.title', value: 'Page d’accueil', before: 'Accueil', level: '' });
  assert.equal(design.files.get('ui/i18n/fr.json'), '{\n  "home.list.count.one": "{count} élément",\n  "home.list.count.other": "{count} éléments",\n  "home.only": "Seulement",\n  "home.title": "Page d’accueil"\n}\n');
});

test('a text of a space is written in the space, its file made when the language has none', async () => {
  const { design, set } = setup();
  assert.deepEqual(await set.execute({ lang: 'en', key: 'client.cta', value: 'Shop', space: 'client' }), { lang: 'en', key: 'client.cta', value: 'Shop', before: 'Buy', level: 'client' });
  assert.equal(design.files.get('ui/client/i18n/en.json'), '{\n  "client.cta": "Shop"\n}\n');
  assert.deepEqual(await set.execute({ lang: 'fr', key: 'client.cta', value: 'Acheter', space: 'client' }), { lang: 'fr', key: 'client.cta', value: 'Acheter', before: null, level: 'client' });
  assert.equal(design.files.get('ui/client/i18n/fr.json'), '{\n  "client.cta": "Acheter"\n}\n');
  assert.equal(design.files.get('ui/i18n/fr.json'), FR);
});

test('a key the default language does not have is written when the language has it; its own placeholders are the model', async () => {
  const { design, set } = setup();
  assert.deepEqual(await set.execute({ lang: 'fr', key: 'home.only', value: 'Rien que ça' }), { lang: 'fr', key: 'home.only', value: 'Rien que ça', before: 'Seulement', level: '' });
  assert.equal(textsIn(design, 'ui/i18n/fr.json')['home.only'], 'Rien que ça');
  // the model of the placeholders is then the language's own text: a key with a placeholder in fr only keeps it
  const placeholder = setup({ ...FIXTURE, 'ui/i18n/fr.json': '{"home.hi":"Salut {nom}"}' });
  await refusedLater(() => placeholder.set.execute({ lang: 'fr', key: 'home.hi', value: 'Salut' }), 'text-placeholders', 'The placeholders must stay {nom}', { expected: ['nom'], unknown: [] });
  assert.equal(placeholder.design.files.get('ui/i18n/fr.json'), '{"home.hi":"Salut {nom}"}');
});

test('a default language outside the languages finds no level: the text goes to the shared space', async () => {
  const { design, set } = setup({
    'design.json': '{"languages":["en"],"defaultLanguage":"de"}',
    'ui/i18n/de.json': '{"home.title":"Start"}',
  });
  assert.deepEqual(await set.execute({ lang: 'en', key: 'home.title', value: 'Home' }), { lang: 'en', key: 'home.title', value: 'Home', before: null, level: '' });
  assert.equal(design.files.get('ui/i18n/en.json'), '{\n  "home.title": "Home"\n}\n');
});

test('a text whose level has no i18n folder yet gets its folder made (the default language is only in a space)', async () => {
  const { design, set } = setup({
    'design.json': '{"languages":["en"],"defaultLanguage":"de","spaces":[{"id":"client","title":"Client"}]}',
    'ui/client/i18n/de.json': '{"home.title":"Start"}',
  });
  assert.equal(await design.kind('ui/i18n'), null);
  assert.deepEqual(await set.execute({ lang: 'en', key: 'home.title', value: 'Home', space: 'client' }), { lang: 'en', key: 'home.title', value: 'Home', before: null, level: '' });
  assert.equal(design.files.get('ui/i18n/en.json'), '{\n  "home.title": "Home"\n}\n');
});

test('a dictionary written with CRLF keeps CRLF', async () => {
  const { design, set } = setup({ ...FIXTURE, 'ui/i18n/en.json': '{\r\n  "home.title": "Home"\r\n}\r\n' });
  await set.execute({ lang: 'en', key: 'home.title', value: 'Start' });
  assert.equal(design.files.get('ui/i18n/en.json'), '{\r\n  "home.title": "Start"\r\n}\r\n');
});

test('the placeholders of the default language are kept, except that a plural form may drop one', async () => {
  const { design, set } = setup();
  await refusedLater(() => set.execute({ lang: 'en', key: 'home.greet', value: 'Hello' }), 'text-placeholders', 'The placeholders must stay {name}', { expected: ['name'], unknown: [] });
  await refusedLater(() => set.execute({ lang: 'fr', key: 'home.greet', value: 'Bonjour {name} {x}' }), 'text-placeholders', 'The placeholders must stay {name} (unknown: {x})', { expected: ['name'], unknown: ['x'] });
  assert.deepEqual(await set.execute({ lang: 'fr', key: 'home.list.count.one', value: 'Un élément' }), { lang: 'fr', key: 'home.list.count.one', value: 'Un élément', before: '{count} élément', level: '' });
  assert.equal(design.files.get('ui/i18n/en.json'), EN);
});

test('a write is refused in the order of 0.1.x: space, design.json, language, key, value, unknown key', async () => {
  await refusedLater(() => setup({}).set.execute({ lang: 'xx', key: 'bad', value: '', space: 'Bad' }), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad', { space: 'Bad' });
  await refusedLater(() => setup({}).set.execute({ lang: 'xx', key: 'bad', value: '' }), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  const { design, set } = setup();
  await refusedLater(() => set.execute({ lang: 'de', key: 'bad', value: '' }), 'text-language', 'Not a language of the design: de', { lang: 'de' });
  await refusedLater(() => set.execute({ lang: 'en', key: 'bad', value: '' }), 'text-key', 'Not a text key: bad', { key: 'bad' });
  const valueError: [string, string, Record<string, unknown>] = ['text-value', 'A text cannot be empty, longer than 2000 characters, or hold control characters', {}];
  await refusedLater(() => set.execute({ lang: 'en', key: 'home.nope', value: ' ' }), ...valueError);
  await refusedLater(() => set.execute({ lang: 'en', key: 'home.title', value: 'x'.repeat(2001) }), ...valueError);
  await refusedLater(() => set.execute({ lang: 'en', key: 'home.nope', value: 'Nope' }), 'text-new-key', 'Unknown text key: home.nope (an agent adds new keys)', { key: 'home.nope' });
  await refusedLater(() => set.execute({ lang: 'fr', key: 'client.cta', value: 'Acheter' }), 'text-new-key', 'Unknown text key: client.cta (an agent adds new keys)', { key: 'client.cta' });
  assert.deepEqual([design.files.get('ui/i18n/en.json'), design.files.get('ui/i18n/fr.json')], [EN, FR]);
  assert.deepEqual(await set.execute({ lang: 'en', key: 'home.title', value: 'x'.repeat(2000) }), { lang: 'en', key: 'home.title', value: 'x'.repeat(2000), before: 'Home', level: '' });
});

test('a link that cannot be reached or leads to a folder is no use of a key, and the key is still read', async () => {
  const design = new LinkedDesignFiles(FIXTURE, ['ui/pages/home/out.js'], ['ui/pages/home/folder.html']);
  const { uses } = await new ReadTextUseCase({ files: design }).execute({ key: 'home.title' });
  assert.deepEqual(uses, (await setup().read.execute({ key: 'home.title' })).uses);
  assert.deepEqual(uses, ['client/pages/shop/index.html', 'pages/home/index.html']);
});

test('a private file is no use of a key', async () => {
  const { read } = setup({ ...FIXTURE, 'ui/pages/home/.dezaign-note.html': 'home.title', 'ui/pages/.Dezaign-d/index.html': 'home.title' });
  assert.deepEqual((await read.execute({ key: 'home.title' })).uses.filter((path) => /dezaign/i.test(path)), []);
});
