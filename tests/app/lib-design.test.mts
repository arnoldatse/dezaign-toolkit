// What the screens read of the design before they draw: the session and the tokens of a space.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LoadDesignSessionUseCase, ReadDesignConfigUseCase, ReadTokensUseCase } from '../../dist/toolkit/lib/app/design/use-cases.js';
import { designSourceContract } from './helpers/design-source-contract.mts';
import { FakeDesignSource, FakeNavigation, FakePreferences } from './helpers/front-fakes.mts';

const FILES = { tokens: true, themes: [], styles: [], i18n: [], components: false, spec: true };

designSourceContract('the fake design source', async () => {
  const text = ':root{--a:red}';
  const sheets = { '': text };
  const design = (server: 'up' | 'refusing' | 'down' | 'unreadable') => Object.assign(new FakeDesignSource(), { server, spaces: [{ id: 'client', files: FILES }], sheets });
  const source = design('up');
  const rewrite = async (next: string) => void (sheets[''] = next);
  return { source, refused: design('refusing'), unreachable: design('down'), unreadable: design('unreadable'), config: source.config, comments: [], spaces: source.spaces, sheet: { space: '', text, rewrite } };
});

function session() {
  const source = new FakeDesignSource();
  const preferences = new FakePreferences();
  const navigation = new FakeNavigation();
  const load = new LoadDesignSessionUseCase(source, preferences, navigation);
  const execute = (path = '/frame/') => load.execute({ path, sharedTitle: 'Shared', specTitle: (space) => `Spec ${space.title}` });
  return { source, preferences, navigation, execute };
}

test('the session: design.json, the comments, then the spaces, and the lists the screens show', async () => {
  const { source, navigation, execute } = session();
  source.config = {
    ...source.config,
    spaces: [{ id: 'client', title: 'Client' }, { id: 'admin', title: 'Admin' }],
    pages: [{ id: 'home', title: 'Home', status: 'draft', space: 'client' }],
    components: [{ id: 'button', status: 'validated' }],
  };
  source.spaces = [{ id: 'client', files: FILES }];
  const loaded = await execute('/');
  assert.deepEqual(source.reads, ['/design.json', '/__comments', '/__spaces']);
  assert.deepEqual(navigation.went, []);
  assert.equal(loaded.config, source.config);
  assert.equal(loaded.comments, source.comments);
  assert.deepEqual(loaded.spaces, [
    { id: '', title: 'Shared', files: {} },
    { id: 'admin', title: 'Admin', files: {} },
    { id: 'client', title: 'Client', files: FILES },
  ]);
  assert.deepEqual(loaded.items.map((item) => [item.kind, item.id, item.path]), [['page', 'home', '/client/pages/home/'], ['component', 'button', '/components/button/demo.html']]);
  assert.deepEqual(loaded.specs, [{ space: '', title: 'Spec Shared', path: '/spec/' }, { space: 'client', title: 'Spec Client', path: '/client/spec/' }]);
});

test('the home page of a design without its board sends the person on, and the reads go on', async () => {
  const { source, preferences, navigation, execute } = session();
  preferences.setHiddenParts(['ui']);
  await execute('/');
  assert.deepEqual(navigation.went, ['/wireframes/']);
  assert.deepEqual(source.reads, ['/design.json', '/__comments', '/__spaces']);
});

test('any other page stays, and does not ask what is hidden', async () => {
  const { preferences, navigation, execute } = session();
  preferences.hiddenParts = () => {
    throw new Error('asked');
  };
  await execute('/frame/');
  assert.deepEqual(navigation.went, []);
  await assert.rejects(execute('/'), { message: 'asked' });
});

/** Notes the start and the end of each read, and where the person is sent, in one journal; each read ends a turn later. */
test('the session does one step after the other: design.json, the redirect, the comments, then the spaces', async () => {
  const journal: string[] = [];
  const source = new FakeDesignSource();
  const slow = <Value,>(name: string, value: () => Promise<Value>) => async () => {
    journal.push(`${name} asked`);
    await new Promise((resolve) => setImmediate(resolve));
    const result = await value();
    journal.push(`${name} read`);
    return result;
  };
  source.readConfig = slow('design.json', FakeDesignSource.prototype.readConfig.bind(source));
  source.readComments = slow('comments', FakeDesignSource.prototype.readComments.bind(source));
  source.readSpaces = slow('spaces', FakeDesignSource.prototype.readSpaces.bind(source));
  const preferences = new FakePreferences();
  preferences.setHiddenParts(['ui']);
  const load = new LoadDesignSessionUseCase(source, preferences, { replace: (href) => void journal.push(`to ${href}`) });
  await load.execute({ path: '/', sharedTitle: 'Shared', specTitle: () => 'Spec' });
  assert.deepEqual(journal, ['design.json asked', 'design.json read', 'to /wireframes/', 'comments asked', 'comments read', 'spaces asked', 'spaces read']);
});

test('kept hidden parts that are no list fail on the home page under the same name as before (DT-132)', async () => {
  const { source, preferences, execute } = session();
  preferences.values.set('hidden', {});
  await assert.rejects(execute('/'), { name: 'TypeError', message: 'hiddenParts(...).includes is not a function' });
  assert.deepEqual(source.reads, ['/design.json']);
});

test('design.json out of reach stops the session before the other reads', async () => {
  const { source, execute } = session();
  source.server = 'down';
  await assert.rejects(execute(), { message: 'fetch failed' });
  assert.deepEqual(source.reads, ['/design.json']);
});

test('the shared tokens alone read one sheet and no space', async () => {
  const source = new FakeDesignSource();
  source.sheets[''] = '/* Colors */\n:root{--a:red;}';
  assert.deepEqual(await new ReadTokensUseCase(source).execute(''), [{ name: 'Colors', tokens: [{ name: '--a', value: 'red' }] }]);
  assert.deepEqual(source.reads, ['sheet ']);
});

test('the tokens of a space: each level of its chain that has some, the lower one winning', async () => {
  const source = new FakeDesignSource();
  source.spaces = [{ id: 'client', files: { ...FILES, tokens: false } }, { id: 'client/web', files: FILES }];
  source.sheets = { '': ':root{--a:red;}', client: ':root{--a:green;}', 'client/web': ':root{--a:blue;}' };
  assert.deepEqual(await new ReadTokensUseCase(source).execute('client/web'), [{ name: 'Tokens', tokens: [{ name: '--a', value: 'blue', from: 'client/web' }] }]);
  assert.deepEqual(source.reads, ['sheet ', '/__spaces', 'sheet client/web']);
});

test('a level that is not described has no tokens of its own', async () => {
  const source = new FakeDesignSource();
  source.sheets = { '': ':root{--a:red;}', client: ':root{--a:green;}' };
  assert.deepEqual(await new ReadTokensUseCase(source).execute('client/web'), [{ name: 'Tokens', tokens: [{ name: '--a', value: 'red' }] }]);
  assert.deepEqual(source.reads, ['sheet ', '/__spaces']);
});

test('design.json read on its own, as served, and its failure left to the caller', async () => {
  const source = new FakeDesignSource();
  assert.equal(await new ReadDesignConfigUseCase(source).execute(), source.config);
  assert.deepEqual(source.reads, ['/design.json']);
  source.server = 'down';
  await assert.rejects(new ReadDesignConfigUseCase(source).execute(), { message: 'fetch failed' });
});
