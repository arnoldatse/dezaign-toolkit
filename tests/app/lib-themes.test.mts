// The themes screen: the use cases and the ViewModel, on fakes of their ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadTokensUseCase } from '../../dist/toolkit/lib/app/design/use-cases.js';
import { CreateThemeUseCase, ReadThemeLevelsUseCase, SetApplicationThemeUseCase, SetThemeTokenUseCase } from '../../dist/toolkit/lib/app/themes/use-cases.js';
import { newThemeFile, ThemesViewModel } from '../../dist/toolkit/lib/app/themes/view-model.js';
import type { ThemesContext } from '../../dist/toolkit/lib/app/themes/view-model.js';
import type { ThemeAddress, ThemePage } from '../../dist/toolkit/lib/app/themes/ports.js';
import type { Notice } from '../../dist/toolkit/lib/app/shared/ports.js';
import { FakeDesignSource, FakePreferences, FakeThemeRepository, type Server } from './helpers/front-fakes.mts';
import { themeRepositoryContract } from './helpers/theme-repository-contract.mts';
import { refused } from './helpers/request-failures.mts';

const themesOf = (server: Server) => Object.assign(new FakeThemeRepository(), { server });
themeRepositoryContract('the fake themes', async () => ({
  repository: themesOf('up'), refused: themesOf('refusing'), unreachable: themesOf('down'), unreadable: themesOf('unreadable'), token: '--space-md', space: 'client',
}));

/** The fields, the preview and the address: what each holds, and what was asked, in order. */
class Page implements ThemePage, ThemeAddress {
  readonly did: unknown[][] = [];
  readonly fields = new Map<string, string>();
  readonly previewed = new Map<string, string>();

  shows(name: string, value: string) { return this.fields.get(name) === value; }
  setField(name: string, value: string) { this.did.push(['field', name, value]); this.fields.set(name, value); }
  preview(name: string, value: string) { this.did.push(['preview', name, value]); this.previewed.set(name, value); }
  resolve() { this.did.push(['resolve']); }
  markOwn(name: string) { this.did.push(['own', name]); }
  showPreviewing(on: boolean) { this.did.push(['previewing', on]); }
  reload() { this.did.push(['reload']); }
  open(query: string) { this.did.push(['open', query]); }
}

const SHEET = ':root {\n  --space-md: 8px;\n  --space-lg: 16px;\n  --note: ;\n}\n';

function screen(context: Partial<ThemesContext> = {}) {
  const source = new FakeDesignSource();
  source.sheets = { '': SHEET, client: ':root { --space-lg: 20px; }' };
  source.spaces = [{ id: 'client', files: { tokens: true, themes: [], styles: [], i18n: [], components: false, spec: true } }];
  const themes = new FakeThemeRepository();
  themes.themes.add('night');
  themes.sheets.set('|night', ':root { --space-md: 9px; }');
  const preferences = new FakePreferences();
  const page = new Page();
  const person = { official: false, name: null as string | null, asked: [] as string[][] };
  const notices: Notice[] = [];
  const make = () => new ThemesViewModel(
    {
      config: {
        themes: [{ id: 'night', title: 'Night' }],
        pages: [{ id: 'home', title: 'Home', status: 'draft' }, { id: 'welcome', title: 'Welcome', space: 'client', status: 'draft' }],
      },
      spaces: [{ id: '', title: 'Shared', files: {} }, { id: 'client', title: 'Client', files: { spec: true } }, { id: 'admin', title: 'Admin', files: {} }],
      baseTitle: 'Base',
      askedTheme: null,
      askedSpace: null,
      designLanguage: () => 'fr',
      ...context,
    },
    {
      tokens: new ReadTokensUseCase(source),
      levels: new ReadThemeLevelsUseCase(themes),
      setToken: new SetThemeTokenUseCase(themes),
      create: new CreateThemeUseCase(themes),
      setApplication: new SetApplicationThemeUseCase(themes),
      preferences,
      page,
      address: page,
      questions: {
        confirmOfficial: async (title) => (person.asked.push(['official', title]), person.official),
        askName: async (title) => (person.asked.push(['name', title]), person.name),
      },
      notifier: { say: (notice) => notices.push(notice) },
    },
  );
  return { make, source, themes, preferences, page, person, notices };
}

/** A screen whose tokens are read, its fields filled as the view fills them. */
async function loaded(context: Partial<ThemesContext> = {}) {
  const world = screen(context);
  const model = world.make();
  await model.load();
  for (const token of model.groups.flatMap((group) => group.tokens)) world.page.fields.set(token.name, model.valueOf(token));
  return { ...world, model };
}

const written = (themes: FakeThemeRepository) => themes.writes.map(([, token]) => (token as { value: string }).value);
const saved = (name: string, file: string) => ({ key: 'themes.saved', params: { name, file } });

test('a use case passes the refusal of its repository on', async () => {
  await assert.rejects(new SetApplicationThemeUseCase(themesOf('refusing')).execute('base'), refused);
});

test('the theme shown is the one asked, else the one previewed, else the application\'s; an unknown one is the base', () => {
  const { make, preferences } = screen({ config: { theme: 'night', themes: [{ id: 'night', title: 'Night' }], pages: [] } });
  assert.deepEqual([make().current, make().official, make().title], ['night', 'night', 'Night']);
  preferences.setPreviewTheme('base');
  assert.deepEqual([make().current, make().previewing, make().title], ['base', true, 'Base']);
  preferences.setPreviewTheme('gone');
  assert.deepEqual([make().current, make().previewing], ['base', false]);
  // asked wins over previewed
  const chosen = screen({ askedTheme: 'night' });
  chosen.preferences.setPreviewTheme('base');
  assert.equal(chosen.make().current, 'night');
  // an empty one is asked all the same, and unknown
  const empty = screen({ askedTheme: '' });
  empty.preferences.setPreviewTheme('night');
  assert.equal(empty.make().current, 'base');
  const asked = screen({ askedTheme: 'night' }).make();
  assert.deepEqual([asked.current, asked.official, asked.themes.map((theme) => theme.id)], ['night', 'base', ['base', 'night']]);
  assert.equal(screen({ config: { pages: [] } }).make().themes.length, 1);
});

test('the space shown is the one asked when the design has it; it names the file and follows the theme', () => {
  const unknown = screen({ askedSpace: 'gone' }).make();
  assert.deepEqual([unknown.space, unknown.spaceQuery, unknown.file], ['', '', 'tokens/tokens.css']);
  const spaced = screen({ askedSpace: 'client', askedTheme: 'night' }).make();
  assert.deepEqual([spaced.space, spaced.spaceQuery, spaced.file], ['client', '&space=client', 'client/tokens/themes/night.css']);
});

test('the levels of a theme are read down the chain of a space, each with its own values; the base theme reads none', async () => {
  const themes = new FakeThemeRepository();
  themes.sheets.set('|night', ':root { --a: 1px; }');
  themes.sheets.set('client|night', ':root { --a: 2px; }');
  const levels = new ReadThemeLevelsUseCase(themes);
  assert.deepEqual(await levels.execute('client', 'base'), []);
  assert.deepEqual(themes.reads, []);
  assert.deepEqual(await levels.execute('client', 'night'), [{ space: '', values: new Map([['--a', '1px']]) }, { space: 'client', values: new Map([['--a', '2px']]) }]);
  assert.deepEqual(themes.reads, ['|night', 'client|night']);
});

test('the base theme reads no theme file; a space\'s own tokens are those it gives', async () => {
  const { model, themes } = await loaded({ askedSpace: 'client' });
  assert.deepEqual(model.groups.flatMap((group) => group.tokens).map((token) => [token.name, model.valueOf(token)]), [['--space-md', '8px'], ['--space-lg', '20px'], ['--note', '']]);
  assert.deepEqual([themes.reads, [...model.mine], [...model.own]], [[], ['--space-lg'], []]);
});

test('another theme reads its files down the chain of the space', async () => {
  const { model, themes } = await loaded({ askedSpace: 'client', askedTheme: 'night' });
  assert.deepEqual(themes.reads, ['|night', 'client|night']);
  assert.deepEqual([[...model.own], [...model.mine]], [[['--space-md', '9px']], []]);
});

test('in a space, a change, its Undo and a Reset are written for the theme and the space shown', async () => {
  const world = screen({ askedTheme: 'night', askedSpace: 'client' });
  world.themes.sheets.set('client|night', ':root { --space-lg: 22px; }');
  const model = world.make();
  await model.load();
  for (const token of model.groups.flatMap((group) => group.tokens)) world.page.fields.set(token.name, model.valueOf(token));
  assert.deepEqual([[...model.own], [...model.mine]], [[['--space-md', '9px'], ['--space-lg', '22px']], ['--space-lg']]);
  await model.change('--space-lg', '30px', false);
  await world.notices[0]!.action!.run();
  await model.reset('--space-lg');
  const write = (value: string) => ['token', { theme: 'night', name: '--space-lg', value, space: 'client' }];
  assert.deepEqual(world.themes.writes, [write('30px'), write('22px'), write('')]);
  const { action: _undo, ...notice } = world.notices[0]!;
  assert.deepEqual(notice, saved('--space-lg', 'client/tokens/themes/night.css'));
});

test('today: Undo writes the inherited value as an own value (DT-71)', async () => {
  const { model, themes, notices } = await loaded({ askedTheme: 'night' });
  await model.change('--space-lg', '30px', false);
  await notices[0]!.action!.run();
  assert.deepEqual(themes.writes.at(-1), ['token', { theme: 'night', name: '--space-lg', value: '16px', space: '' }]);
});

test('a typed value loses the spaces around it, shows at once, is saved, and can be undone', async () => {
  const { model, page, themes, notices } = await loaded();
  const done = model.change('--space-md', ' 2rem ', false);
  assert.deepEqual(page.did, [['field', '--space-md', '2rem'], ['preview', '--space-md', '2rem']]);
  assert.deepEqual(themes.writes, []);
  await done;
  assert.deepEqual(themes.writes, [['token', { theme: 'base', name: '--space-md', value: '2rem', space: '' }]]);
  assert.deepEqual(page.did.slice(2), [['preview', '--space-md', '2rem'], ['resolve']]);
  const { action, ...notice } = notices[0]!;
  assert.deepEqual([notice, action!.key], [saved('--space-md', 'tokens/tokens.css'), 'common.undo']);
  page.did.length = 0;
  await action!.run();
  assert.deepEqual(page.did, [['field', '--space-md', '8px'], ['preview', '--space-md', '8px'], ['preview', '--space-md', '8px'], ['resolve']]);
  assert.deepEqual(written(themes), ['2rem', '8px']);
  // Undo offers no Undo of itself
  assert.equal(notices[1]!.action, undefined);
});

test('a picked value is taken as it is', async () => {
  const { model, themes } = await loaded();
  await model.change('--space-md', ' x ', true);
  assert.deepEqual(written(themes), [' x ']);
});

test('writes go one at a time, and Undo puts back the value saved before its change', async () => {
  const { model, page, themes, notices } = await loaded();
  const held = Promise.withResolvers<void>();
  const write = themes.setToken.bind(themes);
  let calls = 0;
  themes.setToken = async (token) => {
    calls += 1;
    if (calls === 1) await held.promise;
    return write(token);
  };
  const first = model.change('--space-md', '4rem', false);
  const second = model.change('--space-md', '5rem', false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  held.resolve();
  await first;
  // the first answer leaves the newer value in the preview
  assert.equal(page.previewed.get('--space-md'), '5rem');
  await second;
  await notices[1]!.action!.run();
  assert.deepEqual(written(themes), ['4rem', '5rem', '4rem']);
});

test('a refused or unreachable change is said, keeps the typed value, and is not a value Undo puts back', async () => {
  for (const [server, error] of [['refusing', 'No.'], ['down', 'fetch failed']] as const) {
    const { model, page, themes, notices } = await loaded();
    themes.server = server;
    await model.change('--space-md', '5rem', false);
    assert.deepEqual(notices, [{ key: 'themes.not-saved', params: { error }, tone: 'danger' }]);
    assert.equal(page.fields.get('--space-md'), '5rem');
    themes.server = 'up';
    await model.change('--space-md', '3rem', false);
    await notices[1]!.action!.run();
    assert.equal(written(themes).at(-1), '8px');
  }
});

test('a refused Undo puts the saved value back in the field and the preview, unless another was typed meanwhile', async () => {
  const { model, page, themes, notices } = await loaded();
  await model.change('--space-md', '6rem', false);
  themes.server = 'refusing';
  await notices[0]!.action!.run();
  assert.deepEqual([page.fields.get('--space-md'), page.previewed.get('--space-md')], ['6rem', '6rem']);
  const undone = notices[0]!.action!.run();
  page.fields.set('--space-md', '30px');
  page.did.length = 0;
  await undone;
  assert.deepEqual([page.fields.get('--space-md'), page.did.filter(([name]) => name === 'field')], ['30px', []]);
});

test('no Undo goes back to an empty value in the shared space, one does in a space, whose token is marked', async () => {
  const shared = await loaded();
  await shared.model.change('--note', '1px', false);
  assert.equal(shared.notices[0]!.action, undefined);
  assert.equal(shared.page.did.some(([name]) => name === 'own'), false);
  const spaced = await loaded({ askedSpace: 'client' });
  await spaced.model.change('--note', '1px', false);
  assert.deepEqual(spaced.page.did.at(-1), ['own', '--note']);
  await spaced.notices[0]!.action!.run();
  assert.deepEqual(written(spaced.themes), ['1px', '']);
});

test('a value kept on several lines is put back without its line breaks, as its field holds it', async () => {
  const world = screen();
  world.source.sheets[''] = ':root { --mask: url(a\r\nb); }';
  const model = world.make();
  await model.load();
  await model.change('--mask', 'none', false);
  await world.notices[0]!.action!.run();
  assert.equal(written(world.themes)[1], 'url(ab)');
});

test('today: a token declared twice keeps its last value, which Undo writes (DT-129)', async () => {
  const world = screen();
  world.source.sheets[''] = ':root { --a: 1px; --a: 2px; }';
  const model = world.make();
  await model.load();
  await model.change('--a', '3px', false);
  await world.notices[0]!.action!.run();
  assert.equal(written(world.themes)[1], '2px');
});

test('Reset removes the space\'s own value, then loads the screen again; a failure is said', async () => {
  const { model, page, themes, notices } = await loaded({ askedSpace: 'client' });
  await model.reset('--space-lg');
  assert.deepEqual(themes.writes, [['token', { theme: 'base', name: '--space-lg', value: '', space: 'client' }]]);
  assert.deepEqual([page.did, notices], [[['reload']], []]);
  themes.server = 'down';
  page.did.length = 0;
  await model.reset('--space-lg');
  assert.deepEqual([page.did, notices], [[], [{ key: 'themes.not-saved', params: { error: 'fetch failed' }, tone: 'danger' }]]);
});

test('preview everywhere is kept in this browser, and taken back', () => {
  const { make, preferences, page, notices } = screen({ askedTheme: 'night' });
  const model = make();
  model.togglePreview();
  assert.equal(preferences.previewTheme(), 'night');
  model.togglePreview();
  assert.equal(preferences.previewTheme(), null);
  assert.deepEqual(page.did, [['previewing', true], ['previewing', false]]);
  assert.deepEqual(notices, [{ key: 'themes.preview-done', params: { id: 'Night' }, tone: 'info' }, { key: 'themes.preview-off', params: { id: 'Night' }, tone: 'info' }]);
});

test('the theme of the application, previewed by nobody, is not previewed by a first click', () => {
  const { make, preferences, page, notices } = screen({ config: { theme: 'night', themes: [{ id: 'night', title: 'Night' }], pages: [] } });
  make().togglePreview();
  assert.equal(preferences.previewTheme(), null);
  assert.deepEqual(page.did, [['previewing', false]]);
  assert.deepEqual(notices, [{ key: 'themes.preview-off', params: { id: 'Night' }, tone: 'info' }]);
});

test('a reset, the official theme and a copy wait their turn behind a write', async () => {
  const world = await loaded({ askedTheme: 'night', askedSpace: 'client' });
  const { model, themes, person } = world;
  person.official = true;
  person.name = 'Dawn';
  const held = Promise.withResolvers<void>();
  const write = themes.setToken.bind(themes);
  let calls = 0;
  themes.setToken = async (token) => {
    calls += 1;
    if (calls === 1) await held.promise;
    return write(token);
  };
  const all = [model.change('--space-md', '1px', false), model.reset('--space-lg'), model.makeOfficial(), model.createTheme()];
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([calls, themes.writes], [1, []]);
  held.resolve();
  await Promise.all(all);
  assert.deepEqual(themes.writes.map((entry) => entry[0]), ['token', 'token', 'application', 'create']);
  assert.deepEqual(world.page.did.filter(([name]) => name === 'open').at(-1), ['open', '?theme=dawn&space=client']);
});

test('a theme is made the application\'s after a question, and the preview of this browser forgotten', async () => {
  const { make, preferences, page, person, themes, notices } = screen({ askedTheme: 'night', askedSpace: 'client' });
  preferences.setPreviewTheme('night');
  const model = make();
  await model.makeOfficial();
  assert.deepEqual([themes.writes, person.asked], [[], [['official', 'Night']]]);
  person.official = true;
  themes.server = 'refusing';
  await model.makeOfficial();
  assert.deepEqual(notices, [{ key: 'themes.not-changed', params: { error: 'No.' }, tone: 'danger' }]);
  assert.deepEqual([page.did, preferences.previewTheme()], [[], 'night']);
  themes.server = 'up';
  await model.makeOfficial();
  assert.deepEqual(themes.writes.at(-1), ['application', 'night']);
  assert.deepEqual([page.did, preferences.previewTheme()], [[['open', '?theme=night&space=client']], null]);
});

test('a copy of the theme shown is made under the name asked, and shown', async () => {
  const { make, page, person, themes, notices } = screen({ askedTheme: 'night' });
  const model = make();
  await model.createTheme();
  person.name = '';
  await model.createTheme();
  assert.deepEqual(themes.writes, []);
  person.name = 'Night';
  await model.createTheme();
  assert.deepEqual(notices, [{ key: 'themes.not-created', params: { error: 'The theme night exists' }, tone: 'danger' }]);
  person.name = 'Dawn Étoile!';
  await model.createTheme();
  assert.deepEqual(themes.writes.at(-1), ['create', { id: 'dawn-etoile', title: 'Dawn Étoile!', from: 'night' }]);
  assert.deepEqual(page.did, [['open', '?theme=dawn-etoile']]);
  assert.equal(person.asked[0]![1], 'Night');
});

test('the file of a theme being named', () => {
  assert.equal(newThemeFile('Dawn Étoile!'), 'tokens/themes/dawn-etoile.css');
  assert.equal(newThemeFile(' '), 'tokens/themes/….css');
});

test('the address of another space, and the search by name', () => {
  const model = screen().make();
  assert.equal(model.spaceAddress('http://x/themes/?theme=night', 'client/web'), 'http://x/themes/?theme=night&space=client%2Fweb');
  assert.equal(model.spaceAddress('http://x/themes/?theme=night&space=client', ''), 'http://x/themes/?theme=night');
  const matches = model.matcher('  SPACE-m ');
  assert.deepEqual([matches('--space-md'), matches('--radius-md')], [true, false]);
});

test('the pages previewed are those that get the space\'s values, with the spec of the space when it has one', () => {
  assert.deepEqual(screen().make().previewPages(), { pages: [{ path: '/pages/home/', label: 'Home' }, { path: '/client/pages/welcome/', label: 'Welcome · client' }], spec: '/spec/' });
  assert.deepEqual(screen({ askedSpace: 'client' }).make().previewPages(), { pages: [{ path: '/client/pages/welcome/', label: 'Welcome · client' }], spec: '/client/spec/' });
  assert.deepEqual(screen({ askedSpace: 'admin' }).make().previewPages(), { pages: [], spec: '/spec/' });
  // a page of a space under the one shown gets its values
  const under = { config: { themes: [], pages: [{ id: 'deep', title: 'Deep', space: 'client/web', status: 'draft' as const }] } };
  assert.deepEqual(screen({ ...under, askedSpace: 'client' }).make().previewPages().pages, [{ path: '/client/web/pages/deep/', label: 'Deep · client/web' }]);
  assert.deepEqual(screen({ ...under, askedSpace: 'admin' }).make().previewPages().pages, []);
});

test('a page is previewed in the theme shown, in the design\'s language, without the toolbar', () => {
  const model = screen({ askedTheme: 'night' }).make();
  assert.equal(model.previewAddress('/pages/home/?state=empty', 'http://127.0.0.1:1'), '/pages/home/?state=empty&theme=night&lang=fr&toolbar=none');
});

test('a write that fails for another reason does not hold up the next one', async () => {
  const { model, page, themes } = await loaded();
  page.resolve = () => {
    throw new Error('no preview');
  };
  await assert.rejects(model.change('--space-md', '1px', false), { message: 'no preview' });
  page.resolve = () => {};
  await model.change('--space-md', '2px', false);
  assert.deepEqual(written(themes), ['1px', '2px']);
});
