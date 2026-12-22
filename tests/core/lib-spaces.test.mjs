// Characterization of toolkit/lib/core/spaces.ts (behavior of 0.1.x, to keep through the refactor).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spaceIdProblem, checkSpaceId, chainOf, dirOf, parentOf, pagePath, componentPath, specPath, refOf, spaceOfPath, entryOfPath, splitRef, spacesOf } from '../../dist/toolkit/lib/core/spaces.js';

test('checkSpaceId cleans kebab-case ids and rejects the others, with the exact message', () => {
  assert.equal(checkSpaceId('/client/web/'), 'client/web');
  for (const id of ['Client', '', 'a//b', undefined]) {
    assert.throws(() => checkSpaceId(id), { name: 'Error', message: `A space is kebab-case names separated by / (client, client/web): ${id}` });
  }
  for (const id of ['pages', 'a/pages']) assert.throws(() => checkSpaceId(id), { name: 'Error', message: '"pages" is a folder of the design, not a space name' });
});

test('chain, dir and parent of a space', () => {
  assert.deepEqual(chainOf('client/web'), ['', 'client', 'client/web']);
  assert.deepEqual(chainOf(), ['']);
  assert.equal(dirOf('a/b'), 'a/b/');
  assert.equal(dirOf(''), '');
  assert.equal(parentOf('a/b'), 'a');
});

test('paths and refs of pages and components', () => {
  assert.equal(pagePath({ id: 'home', space: 'client/web' }), '/client/web/pages/home/');
  assert.equal(componentPath({ id: 'button' }), '/components/button/demo.html');
  assert.equal(specPath('client'), '/client/spec/');
  assert.equal(refOf({ id: 'home', space: 'client' }), 'client/home');
});

test('spaceOfPath and entryOfPath read a URL', () => {
  assert.equal(spaceOfPath('/client/web/pages/home/'), 'client/web');
  assert.equal(spaceOfPath('/pages/home/'), '');
  assert.equal(spaceOfPath('/lib/x.js'), null);
  assert.equal(spaceOfPath('/client/components/button/demo.html'), 'client');
  assert.equal(spaceOfPath('/client/spec/'), 'client');
  const config = { pages: [{ id: 'home', space: 'client' }], components: [] };
  assert.deepEqual(entryOfPath(config, '/client/pages/home/index.html'), { kind: 'page', entry: config.pages[0] });
  assert.equal(entryOfPath(config, '/pages/home/'), null);
  const shared = { pages: [{ id: 'home' }], components: [] };
  assert.deepEqual(entryOfPath(shared, '/pages/home/'), { kind: 'page', entry: shared.pages[0] });
  const withComponent = { pages: [], components: [{ id: 'btn', space: 'client' }] };
  assert.deepEqual(entryOfPath(withComponent, '/client/components/btn/demo.html'), { kind: 'component', entry: withComponent.components[0] });
});

test('splitRef finds the page of a reference', () => {
  const config = { pages: [{ id: 'home', space: 'client' }] };
  const { space, id, entry } = splitRef(config, 'client/home');
  assert.deepEqual([space, id, entry], ['client', 'home', config.pages[0]]);
  assert.equal(splitRef(config, 'nope').entry, null);
  assert.deepEqual(splitRef({ pages: [{ id: 'home' }] }, 'home'), { space: '', id: 'home', entry: { id: 'home' } });
});

test('spacesOf lists the shared space then the declared ones', () => {
  const list = spacesOf({ spaces: [{ id: 'client', title: 'Client' }] }, 'Shared');
  assert.equal(list[0].id, '');
  assert.deepEqual(list, [{ id: '', title: 'Shared' }, { id: 'client', title: 'Client' }]);
  assert.deepEqual(spacesOf({}), [{ id: '', title: 'Shared' }]);
});

test('helpers return null or no entry for unknown input', () => {
  assert.equal(entryOfPath({}, '/pages/home/'), null);
  assert.equal(splitRef({}, 'home').entry, null);
  assert.equal(spaceOfPath(undefined), null);
});

test('entryOfPath reads no entry from a URL without pages or components, spacesOf sorts the declared spaces', () => {
  const config = { pages: [{ id: 'home' }], components: [], spaces: [{ id: 'zeta', title: 'Z' }, { id: 'alpha', title: 'A' }] };
  assert.equal(entryOfPath(config, '/'), null);
  assert.equal(entryOfPath(config, '/spec/'), null);
  assert.deepEqual(spacesOf(config), [{ id: '', title: 'Shared' }, { id: 'alpha', title: 'A' }, { id: 'zeta', title: 'Z' }]);
});

test('splitRef finds a page only when its id and its space both match', () => {
  const config = { pages: [{ id: 'home', space: 'a' }, { id: 'other', space: '' }] };
  assert.deepEqual(splitRef(config, 'a/other'), { space: 'a', id: 'other', entry: null });
  assert.deepEqual(splitRef(config, 'a/home'), { space: 'a', id: 'home', entry: config.pages[0] });
});

test('spaceIdProblem says what is wrong with an id: not kebab-case, or a reserved folder name', () => {
  assert.equal(spaceIdProblem('client/web'), null);
  assert.deepEqual(spaceIdProblem('Bad Id'), { code: 'space-id', message: 'A space is kebab-case names separated by / (client, client/web): Bad Id' });
  assert.deepEqual(spaceIdProblem(undefined), { code: 'space-id', message: 'A space is kebab-case names separated by / (client, client/web): undefined' });
  assert.deepEqual(spaceIdProblem('client/pages'), { code: 'space-name-reserved', message: '"pages" is a folder of the design, not a space name', reserved: 'pages' });
});
