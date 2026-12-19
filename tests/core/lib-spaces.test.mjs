// Characterization of toolkit/lib/core/spaces.js (behavior of 0.1.x, to keep through the refactor).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSpaceId, chainOf, dirOf, parentOf, pagePath, componentPath, specPath, refOf, spaceOfPath, entryOfPath, splitRef, spacesOf } from '../../toolkit/lib/core/spaces.js';

test('checkSpaceId cleans kebab-case ids and rejects the others', () => {
  assert.equal(checkSpaceId('/client/web/'), 'client/web');
  assert.throws(() => checkSpaceId('Client'), /kebab-case names separated by \//);
  assert.throws(() => checkSpaceId(''), /kebab-case names separated by \//);
  assert.throws(() => checkSpaceId('pages'), /folder of the design/);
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
  const config = { pages: [{ id: 'home', space: 'client' }], components: [] };
  assert.deepEqual(entryOfPath(config, '/client/pages/home/index.html'), { kind: 'page', entry: config.pages[0] });
  assert.equal(entryOfPath(config, '/pages/home/'), null);
});

test('splitRef finds the page of a reference', () => {
  const config = { pages: [{ id: 'home', space: 'client' }] };
  const { space, id, entry } = splitRef(config, 'client/home');
  assert.deepEqual([space, id, entry], ['client', 'home', config.pages[0]]);
  assert.equal(splitRef(config, 'nope').entry, null);
});

test('spacesOf lists the shared space then the declared ones', () => {
  const list = spacesOf({ spaces: [{ id: 'client', title: 'Client' }] }, 'Shared');
  assert.equal(list[0].id, '');
  assert.ok(list.some((space) => space.id === 'client'));
  assert.deepEqual(spacesOf({}).map((space) => space.id), ['']);
});

test('helpers return null or no entry for unknown input', () => {
  assert.equal(entryOfPath({}, '/pages/home/'), null);
  assert.equal(splitRef({}, 'home').entry, null);
  assert.equal(spaceOfPath(undefined), null);
});
