// The Edit mode: its use cases, the contracts of its repositories on their fakes, and its ViewModel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadDesignConfigUseCase, ReadTokensUseCase } from '../../dist/toolkit/lib/app/design/use-cases.js';
import type { EditQuestions, StyleChange, TextChange } from '../../dist/toolkit/lib/app/edit/ports.js';
import { ReadTextUseCase, SetStyleUseCase, SetTextUseCase } from '../../dist/toolkit/lib/app/edit/use-cases.js';
import { EditViewModel } from '../../dist/toolkit/lib/app/edit/view-model.js';
import { FakeDesignSource, FakeNotifier, FakeStyleRepository, FakeTabMemory, FakeTextRepository } from './helpers/front-fakes.mts';
import type { Server } from './helpers/front-fakes.mts';
import { styleRepositoryContract } from './helpers/style-repository-contract.mts';
import { textRepositoryContract } from './helpers/text-repository-contract.mts';

const stylesOf = (server: Server) => Object.assign(new FakeStyleRepository(), { server });
styleRepositoryContract('the fake styles', async () => {
  const repository = stylesOf('up');
  return {
    repository,
    unreachable: stylesOf('down'),
    unreadable: stylesOf('unreadable'),
    declaration: { file: 'styles/base.css', selector: '.card', property: 'gap', value: '4px' },
    declared: async ({ file, selector, property }) => repository.declarations.get(`${file}|${selector}|${property}`) ?? null,
  };
});

const textsOf = (server: Server) => {
  const texts = Object.assign(new FakeTextRepository(), { server });
  texts.values['home.title'] = { en: 'Home' };
  return texts;
};
const contractTexts = (server: Server) => {
  const texts = textsOf(server);
  texts.values['home.count.other'] = { en: '{count} items', fr: '{count} articles' };
  texts.values['home.count.one'] = { en: '{count} item' };
  texts.values['home.subtitle'] = { en: 'Welcome' };
  return texts;
};
textRepositoryContract('the fake texts', async () => ({
  repository: contractTexts('up'),
  unreachable: contractTexts('down'),
  unreadable: contractTexts('unreadable'),
  key: 'home.title',
  lang: 'en',
  plural: { key: 'home.count', values: { 'home.count.one': { en: '{count} item', fr: null }, 'home.count.other': { en: '{count} items', fr: '{count} articles' } } },
  untranslated: { key: 'home.subtitle', values: { en: 'Welcome', fr: null } },
}));

const PAGE = '/pages/home/';
const HEADER = { file: 'pages/home/page.css', cls: 'home__header' };
const CARD = { file: 'styles/base.css', cls: 'card' };
const GAP = 'pages/home/page.css|.home__header|gap';

function edit(path = PAGE, tab = new FakeTabMemory()) {
  const source = new FakeDesignSource();
  source.config.components = [{ id: 'button' }, { id: 'badge', space: 'client' }] as typeof source.config.components;
  source.sheets[''] = ':root {\n  --space-md: 16px;\n  --color-text: #000;\n}\n';
  const styles = new FakeStyleRepository();
  const texts = textsOf('up');
  texts.values['home.title'] = { en: 'Home', fr: 'Accueil' };
  texts.values['home.list.count.one'] = { en: '{count} item' };
  texts.values['home.list.count.other'] = { en: '{count} items' };
  texts.values['app.name'] = { en: 'Shop', fr: 'Boutique' };
  texts.uses['home.title'] = ['pages/home/index.html'];
  texts.uses['app.name'] = ['pages/home/index.html', 'components/shell/shell.js'];
  const notifier = new FakeNotifier();
  const asked: [readonly StyleChange[], readonly TextChange[]][] = [];
  const answers = { sure: true };
  const questions: EditQuestions = {
    async confirmSpread(spreading, shared) {
      asked.push([spreading, shared]);
      return answers.sure;
    },
  };
  const model = new EditViewModel({ path, language: 'en' }, {
    readTokens: new ReadTokensUseCase(source),
    readConfig: new ReadDesignConfigUseCase(source),
    setStyle: new SetStyleUseCase(styles),
    readText: new ReadTextUseCase(texts),
    setText: new SetTextUseCase(texts),
    tab,
    questions,
    notifier,
  });
  const log: unknown[] = [];
  model.shown.on(() => log.push(['shown', model.editing, model.tokens.length]));
  model.changed.on(() => log.push(['changed', model.unsaved]));
  model.styled.on(({ id, value }) => log.push(['styled', id, value]));
  model.typed.on(({ id, value }) => log.push(['typed', id, value, model.hasTextChange(id), model.unsaved]));
  model.texted.on(({ lang, key, value }) => log.push(['texted', lang, key, value]));
  model.reread.on(() => log.push(['reread', model.textEntry('home.title') === undefined]));
  model.filtered.on(() => log.push(['filtered', model.query]));
  const said = () => notifier.notices.map(({ key, params, tone, action }) => [key, params, tone, action?.key]);
  const act = () => notifier.notices.at(-1)!.action!.run();
  // one change of each kind, the text first
  async function changeBoth() {
    await model.loadTexts(['home.title']);
    model.typeText('home.title', 'en', 'home.title', 'Start');
    model.applyStyle(HEADER, 'gap', '8px', '4px');
    log.length = 0;
  }
  return { model, source, styles, texts, tab, notifier, asked, answers, log, said, act, changeBoth };
}

test('entering the mode reads the tokens and the design once; leaving shows nothing to read', async () => {
  const { model, source, log } = edit();
  assert.deepEqual([model.editing, [...model.tokens]], [false, []]);
  await model.setEditing(true);
  assert.deepEqual([model.isComponent('button'), model.isComponent('card'), [...model.tokens]], [true, false, ['--space-md', '--color-text']]);
  await model.setEditing(false);
  await model.setEditing(true);
  assert.deepEqual(source.reads, ['sheet ', '/design.json']);
  assert.deepEqual(log, [['shown', true, 2], ['shown', false, 2], ['shown', true, 2]]);
});

test('a mode left while the tokens load is not entered', async () => {
  const { model, log } = edit();
  const entering = model.setEditing(true);
  await model.setEditing(false);
  await entering;
  assert.deepEqual([model.editing, log], [false, [['shown', false, 0]]]);
});

test('today: a design that cannot be read keeps the tokens, so the next entry does not read again (DT-141)', async () => {
  const { model, source } = edit();
  source.readConfig = async () => {
    throw new SyntaxError('Unexpected token');
  };
  await assert.rejects(model.setEditing(true), SyntaxError);
  assert.equal(model.editing, false);
  await model.setEditing(true);
  assert.deepEqual([model.editing, model.isComponent('button'), source.reads], [true, false, ['sheet ']]);
});

test('the tokens are read and a text is written with the space of the page', async () => {
  const { model, source, texts } = edit('/client/web/pages/welcome/');
  source.spaces = [{ id: 'client', files: { tokens: true, themes: [], styles: [], i18n: [], components: false, spec: false } }];
  source.sheets.client = ':root {\n  --space-client: 2px;\n}\n';
  await model.setEditing(true);
  assert.deepEqual(source.reads, ['sheet ', '/__spaces', 'sheet client', '/design.json']);
  assert.ok(model.tokens.includes('--space-client'));
  await model.loadTexts(['home.title']);
  model.typeText('home.title', 'en', 'home.title', 'Start');
  await model.save();
  assert.deepEqual(texts.writes, [{ lang: 'en', key: 'home.title', value: 'Start', space: 'client/web' }]);
});

test('today: a second entry while design.json loads is made without the components (DT-168)', async () => {
  const { model, source, log } = edit();
  const read = source.readConfig.bind(source);
  let release = () => {};
  source.readConfig = () => new Promise((done) => (release = () => done(read())));
  model.shown.on(() => log.push(['components', model.isComponent('button')]));
  const first = model.setEditing(true);
  await new Promise(setImmediate);
  await model.setEditing(false);
  await model.setEditing(true);
  release();
  await first;
  assert.deepEqual(log, [
    ['shown', false, 2], ['components', false],
    ['shown', true, 2], ['components', false],
    ['shown', true, 2], ['components', true],
  ]);
});

test('today: a change made while a save is on its way is dropped, not written (DT-166)', async () => {
  const { model, styles, texts } = edit();
  await model.loadTexts(['home.title']);
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  const write = styles.write.bind(styles);
  let release = () => {};
  styles.write = async (declaration) => {
    await new Promise<void>((done) => (release = done));
    return write(declaration);
  };
  const saving = model.save();
  model.applyStyle(HEADER, 'gap', '12px', '8px');
  model.typeText('home.title', 'en', 'home.title', 'Start');
  release();
  await saving;
  assert.deepEqual([model.unsaved, styles.writes.map((declaration) => declaration.value), texts.writes], [0, ['8px'], []]);
});

test('a path that is no page has the shared space', async () => {
  const { model, texts } = edit('/themes/');
  await model.loadTexts(['home.title']);
  assert.deepEqual(texts.reads, [['home.title', '']]);
});

test('where a change goes is asked with the components and the space of the page', async () => {
  const { model } = edit('/client/pages/welcome/');
  await model.setEditing(true);
  assert.deepEqual(model.targetOf('badge', [], null), { file: 'client/components/badge/badge.css', overrides: [] });
  assert.deepEqual(model.targetOf('welcome__title', [], null), { file: 'client/pages/welcome/page.css', overrides: [] });
  assert.deepEqual(model.targetOf('inner', [], 'button'), { file: 'components/button/button.css', overrides: [] });
  assert.deepEqual(model.targetOf('card', [{ file: 'styles/base.css' }, { file: 'pages/x/page.css' }], null), { file: 'styles/base.css', overrides: ['pages/x/page.css'] });
});

test('a change keeps the value from before the first one, and going back to it takes the change off', () => {
  const { model, log } = edit();
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  model.applyStyle(HEADER, 'gap', '12px', '8px');
  assert.deepEqual([model.isChanged(HEADER, 'gap'), model.isChanged(HEADER, 'margin'), model.isChanged(CARD, 'gap'), model.hasStyleChanges], [true, false, false, true]);
  model.applyStyle(HEADER, 'gap', '4px', '12px');
  assert.deepEqual([model.unsaved, model.hasStyleChanges], [0, false]);
  assert.deepEqual(log, [
    ['styled', GAP, '8px'], ['changed', 1],
    ['styled', GAP, '12px'], ['changed', 1],
    ['styled', GAP, '4px'], ['changed', 0],
  ]);
});

test('a stylesheet the page does not load is said', () => {
  const { model, said } = edit();
  model.refuseMissingSheet('client/pages/a/page.css');
  model.refuseMissingSheet(undefined);
  assert.deepEqual(said(), [
    ['edit.no-sheet', { file: 'client/pages/a/page.css' }, 'danger', undefined],
    ['edit.no-sheet', { file: '?' }, 'danger', undefined],
  ]);
});

test('Ctrl Z takes back the property changed last for the first time', () => {
  const { model, log } = edit();
  model.undoLast();
  assert.deepEqual(log, []);
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  model.applyStyle(HEADER, 'margin', '0', '');
  model.applyStyle(HEADER, 'gap', '12px', '8px');
  log.length = 0;
  model.undoLast();
  model.undoLast();
  assert.deepEqual(log, [
    ['styled', 'pages/home/page.css|.home__header|margin', ''], ['changed', 1],
    ['styled', GAP, '4px'], ['changed', 0],
  ]);
});

test('Discard takes every style and text back, and writes nothing', async () => {
  const { model, styles, texts, log, changeBoth } = edit();
  await changeBoth();
  model.applyStyle(HEADER, 'margin', '0', '');
  await model.loadTexts(['home.list.count']);
  model.typeText('home.list.count', 'fr', 'home.list.count.one', 'un');
  log.length = 0;
  model.discard();
  assert.deepEqual(log, [
    ['styled', GAP, '4px'], ['styled', 'pages/home/page.css|.home__header|margin', ''],
    ['texted', 'en', 'home.title', 'Home'], ['texted', 'fr', 'home.list.count.one', null], ['changed', 0],
  ]);
  assert.deepEqual([styles.writes, texts.writes, model.unsaved], [[], [], 0]);
});

test('a save with nothing to save does nothing', async () => {
  const { model, notifier, log } = edit();
  await model.save();
  assert.deepEqual([notifier.notices, log], [[], []]);
});

test('a change of the page alone is saved without question, styles then texts, and Undo writes what was before', async () => {
  const { model, styles, texts, asked, log, said, act, changeBoth } = edit();
  await changeBoth();
  await model.save();
  assert.deepEqual(asked, []);
  assert.deepEqual(styles.writes, [{ file: 'pages/home/page.css', selector: '.home__header', property: 'gap', value: '8px' }]);
  assert.deepEqual(texts.writes, [{ lang: 'en', key: 'home.title', value: 'Start', space: '' }]);
  assert.deepEqual(log, [['changed', 0], ['reread', true]]);
  const files = 'pages/home/page.css, i18n/en';
  assert.deepEqual(said(), [['edit.saved.other', { n: 2, files }, undefined, 'common.undo']]);
  log.length = 0;
  await act();
  assert.equal(styles.writes.at(-1)!.value, '4px');
  assert.equal(texts.values['home.title']!.en, 'Home');
  assert.deepEqual(log, [['styled', GAP, '4px'], ['texted', 'en', 'home.title', 'Home'], ['changed', 0], ['reread', true]]);
  assert.deepEqual(said().at(-1), ['edit.undone', { files }, 'info', undefined]);
});

test('one change is said as one', async () => {
  const { model, said } = edit();
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  await model.save();
  assert.deepEqual(said(), [['edit.saved.one', { n: 1, files: 'pages/home/page.css' }, undefined, 'common.undo']]);
});

test('several changes are counted each, their files said once', async () => {
  const { model, said } = edit();
  await model.loadTexts(['home.title', 'home.list.count']);
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  model.applyStyle(HEADER, 'margin', '0', '');
  model.typeText('home.title', 'en', 'home.title', 'Start');
  model.typeText('home.list.count', 'en', 'home.list.count.one', 'One');
  // the key of a plural is used nowhere in this design, so nothing is asked
  await model.save();
  assert.deepEqual(said(), [['edit.saved.other', { n: 4, files: 'pages/home/page.css, i18n/en' }, undefined, 'common.undo']]);
});

test('a change beyond the page asks first: cancelled nothing is written, accepted it is', async () => {
  const { model, styles, texts, asked, answers } = edit();
  await model.loadTexts(['app.name']);
  model.applyStyle(HEADER, 'gap', '8px', '4px');
  model.applyStyle(CARD, 'padding', '8px', '4px');
  model.applyStyle({ file: 'components/button/button.css', cls: 'button' }, 'gap', '8px', '');
  model.typeText('app.name', 'en', 'app.name', 'Ours');
  answers.sure = false;
  await model.save();
  assert.deepEqual([styles.writes, texts.writes, model.unsaved], [[], [], 4]);
  assert.deepEqual(asked[0], [
    [
      { file: 'styles/base.css', selector: '.card', property: 'padding', value: '8px', before: '4px' },
      { file: 'components/button/button.css', selector: '.button', property: 'gap', value: '8px', before: '' },
    ],
    [{ lang: 'en', key: 'app.name', value: 'Ours', before: 'Shop', shared: true, uses: ['pages/home/index.html', 'components/shell/shell.js'] }],
  ]);
  answers.sure = true;
  await model.save();
  assert.deepEqual([styles.writes.length, texts.writes.length, model.unsaved], [3, 1, 0]);
});

test('a shared style alone, or a shared text alone, asks too', async () => {
  const styled = edit();
  styled.model.applyStyle(CARD, 'padding', '8px', '4px');
  await styled.model.save();
  const typed = edit();
  await typed.model.loadTexts(['app.name']);
  typed.model.typeText('app.name', 'en', 'app.name', 'Ours');
  await typed.model.save();
  assert.deepEqual([styled.asked.length, typed.asked.length], [1, 1]);
});

for (const [name, server, message] of [['refused', 'refusing', 'No.'], ['unreachable', 'down', 'fetch failed']] as const) {
  test(`a ${name} save of a style keeps the changes, and Retry saves them`, async () => {
    const { model, styles, texts, said, act, changeBoth, log } = edit();
    await changeBoth();
    styles.server = server;
    await model.save();
    assert.deepEqual([model.unsaved, texts.writes, log], [2, [], []]);
    assert.deepEqual(said(), [['edit.not-saved', { error: message }, 'danger', 'common.retry']]);
    styles.server = 'up';
    await act();
    assert.deepEqual([model.unsaved, styles.writes.length, texts.writes.length], [0, 2, 1]);
  });

  test(`a ${name} Undo is said, with no action, and nothing is taken back`, async () => {
    const { model, styles, said, act, changeBoth, log } = edit();
    await changeBoth();
    await model.save();
    styles.server = server;
    log.length = 0;
    await act();
    assert.deepEqual(log, []);
    assert.deepEqual(said().at(-1), ['edit.not-saved', { error: message }, 'danger', undefined]);
  });
}

test('a refused text is named, a text out of reach is not', async () => {
  for (const [server, error] of [['refusing', 'home.title (en): No.'], ['down', 'fetch failed']] as const) {
    const { model, texts, said, changeBoth } = edit();
    await changeBoth();
    texts.server = server;
    await model.save();
    assert.deepEqual(said(), [['edit.not-saved', { error }, 'danger', 'common.retry']]);
    assert.equal(model.unsaved, 2);
  }
});

test('the keys not read yet are read once, with the space of the page, then drawn', async () => {
  const { model, texts, log } = edit('/client/web/pages/welcome/');
  await model.loadTexts(['home.title', 'app.name']);
  await model.loadTexts(['home.title']);
  await model.loadTexts([]);
  assert.deepEqual(texts.reads, [['home.title', 'client/web'], ['app.name', 'client/web']]);
  assert.deepEqual(log, [['changed', 0]]);
});

test('a key refused or out of reach says why in its place; an unreadable answer rejects and draws nothing', async () => {
  for (const [server, entry] of [['refusing', { error: 'No.' }], ['down', { unreachable: true }]] as const) {
    const { model, texts, log } = edit();
    texts.server = server;
    await model.loadTexts(['home.title']);
    assert.deepEqual([model.textEntry('home.title'), log], [entry, [['changed', 0]]]);
  }
  const { model, texts, log } = edit();
  texts.server = 'unreadable';
  await assert.rejects(model.loadTexts(['home.title']), SyntaxError);
  assert.deepEqual([model.textEntry('home.title'), log], [undefined, []]);
});

test('a typed text waits for Save, and typing the text it had takes the change off', async () => {
  const { model, log } = edit();
  await model.loadTexts(['home.title', 'home.list.count']);
  log.length = 0;
  model.typeText('home.title', 'en', 'home.title', 'Start');
  model.typeText('home.title', 'en', 'home.title', '');
  model.typeText('home.title', 'en', 'home.title', 'Home');
  // the language had no text: nothing typed is no change, and the page is given ''
  model.typeText('home.list.count', 'fr', 'home.list.count.one', 'un');
  assert.deepEqual([model.isKeyChanged('home.list.count'), model.isKeyChanged('home.list'), model.isKeyChanged('home.list.count.one'), model.isKeyChanged('home.title')], [true, true, true, false]);
  model.typeText('home.list.count', 'fr', 'home.list.count.one', '');
  assert.deepEqual(log, [
    ['typed', 'en|home.title', 'Start', true, 1],
    ['typed', 'en|home.title', 'Home', true, 1],
    ['typed', 'en|home.title', 'Home', false, 0],
    ['typed', 'fr|home.list.count.one', 'un', true, 1],
    ['typed', 'fr|home.list.count.one', '', false, 0],
  ]);
});

test('what a field holds: the change, else the text read, else nothing, and whether it is missing', async () => {
  const { model } = edit();
  await model.loadTexts(['home.list.count']);
  const info = model.textEntry('home.list.count') as Parameters<typeof model.textValue>[0];
  const field = (lang: string) => [model.textValue(info, 'home.list.count.one', lang), model.isMissing(info, 'home.list.count.one', lang)];
  assert.deepEqual([field('en'), field('fr')], [['{count} item', false], ['', true]]);
  model.typeText('home.list.count', 'fr', 'home.list.count.one', 'un');
  assert.deepEqual(field('fr'), ['un', false]);
  // a prefix of the name is not the key
  assert.equal(model.isKeyChanged('home.list.coun'), false);
});

test('an emptied field stays empty, and a text that is empty is not missing', async () => {
  const { model, texts } = edit();
  texts.values['home.title'] = { en: 'Home', fr: '' };
  await model.loadTexts(['home.title']);
  const info = model.textEntry('home.title') as Parameters<typeof model.textValue>[0];
  assert.equal(model.isMissing(info, 'home.title', 'fr'), false);
  model.typeText('home.title', 'en', 'home.title', '');
  assert.equal(model.textValue(info, 'home.title', 'en'), '');
});

test('Undo writes nothing for a text a language did not have (DT-151)', async () => {
  const { model, texts, act, log } = edit();
  await model.loadTexts(['home.list.count']);
  model.typeText('home.list.count', 'fr', 'home.list.count.one', 'un');
  await model.save();
  texts.writes.length = 0;
  log.length = 0;
  await act();
  assert.deepEqual(texts.writes, []);
  assert.deepEqual(log, [['texted', 'fr', 'home.list.count.one', null], ['changed', 0], ['reread', true]]);
});

test('a key is shared when a file outside the folder of the page uses it', () => {
  const { model } = edit();
  assert.deepEqual([model.isShared(['pages/home/index.html']), model.isShared(['pages/home/index.html', 'components/a/a.js']), model.isShared([])], [false, true, false]);
  assert.equal(edit('/components/button/demo.html').model.isShared(['components/button/button.js']), false);
  assert.equal(edit('/pages/sign-in/').model.isShared(['components/a/a.js']), true);
});

test('today: on a page of a space no text is said shared, so Save does not ask (DT-167)', async () => {
  const { model, texts, asked } = edit('/client/web/pages/welcome/');
  await model.loadTexts(['app.name']);
  model.typeText('app.name', 'en', 'app.name', 'Ours');
  await model.save();
  assert.deepEqual([model.isShared(['components/a/a.js']), asked, texts.writes.length], [false, [], 1]);
});

test('the language shown comes first, when the design has it', () => {
  const { model } = edit();
  assert.equal(model.language, 'en');
  assert.deepEqual(model.languagesOf({ languages: ['fr', 'en', 'es'] }), ['en', 'fr', 'es']);
  assert.deepEqual(model.languagesOf({ languages: ['fr', 'es'] }), ['fr', 'es']);
});

test('the groups open at first, those the tab kept, and each one opened or closed is kept', () => {
  const groups = ['texts', 'layout', 'spacing', 'fill', 'text', 'size', 'effects', 'position'];
  const { model, tab } = edit();
  assert.deepEqual(groups.filter((group) => model.isGroupOpen(group)), ['texts', 'layout', 'spacing', 'fill']);
  model.setGroupOpen('size', true);
  model.setGroupOpen('layout', false);
  assert.deepEqual(tab.editGroups(), new Set(['texts', 'spacing', 'fill', 'size']));
  const again = edit(PAGE, tab).model;
  assert.deepEqual(groups.filter((group) => again.isGroupOpen(group)), ['texts', 'spacing', 'fill', 'size']);
  const unreadable = Object.assign(new FakeTabMemory(), { unreadable: true });
  assert.throws(() => edit(PAGE, unreadable), SyntaxError);
});

test('the filter keeps the properties that hold what was typed, spaces and capitals aside', () => {
  const { model, log } = edit();
  assert.equal(model.hides('gap'), false);
  model.filter(' GAP ');
  assert.deepEqual([model.hides('gap'), model.hides('row-gap'), model.hides('margin')], [false, false, true]);
  assert.deepEqual(log, [['filtered', 'gap']]);
});
