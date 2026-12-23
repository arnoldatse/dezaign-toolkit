// Rules of the spaces in design.json (toolkit/tools/core/spaces-config.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../dist/toolkit/tools/core/spaces-config.mjs';
import type { DesignConfig, DesignEntry, Space } from '../../dist/toolkit/lib/core/design-config.js';
import { designError, refused } from './helpers/refused.mts';

// Each `!` below: the test builds or reads that element just above, so it is there.

const design = (): DesignConfig => ({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Web', platform: 'web' }], pages: [{ id: 'home', space: 'client' }, { id: 'root' }], components: [{ id: 'btn' }] }) as DesignConfig;

test('titles, platforms, known spaces', () => {
  assert.equal(s.cleanTitle('', 'client/web-app'), 'Web app');
  assert.equal(s.cleanTitle(undefined, 'admin'), 'Admin');
  assert.equal(s.cleanTitle(` ${'x'.repeat(70)} `, 'a'), 'x'.repeat(60));
  assert.equal(s.cleanTitle(' Mine ', 'a'), 'Mine');
  assert.deepEqual([...s.PLATFORMS], ['web', 'mobile', 'desktop']);
  assert.equal(Object.isFrozen(s.PLATFORMS), true);
  s.checkPlatform('mobile');
  refused(() => s.checkPlatform('tv'), 'space-platform', 'A platform is web, mobile, desktop', { platform: 'tv' });
  assert.deepEqual([s.knownSpace(design(), ''), s.knownSpace(design(), 'client'), s.knownSpace({}, 'client'), s.knownSpace(design(), 'x')], [true, true, false, false]);
  designError(s.unknownSpaceError('x'), 'space-unknown', 'No space x', { space: 'x' });
});

test('adding a space creates the missing spaces above it, and keeps the list sorted', () => {
  const d = { spaces: [] };
  s.addSpace(d, 'admin/web', '', 'web');
  assert.deepEqual(d.spaces, [{ id: 'admin', title: 'Admin' }, { id: 'admin/web', title: 'Web', platform: 'web' }]);
  const none = {};
  s.addSpace(none, 'zeta', 'Z', undefined);
  assert.deepEqual(none, { spaces: [{ id: 'zeta', title: 'Z' }] });
  const unsorted = { spaces: [{ id: 'zz', title: 'Zz' }] };
  s.addSpace(unsorted, 'aa', 'Aa', undefined);
  assert.deepEqual(unsorted.spaces.map((x) => x.id), ['aa', 'zz']);
  const known = { spaces: [{ id: 'client', title: 'Mine' }] };
  s.addSpace(known, 'client/web', '', undefined);
  assert.deepEqual(known.spaces, [{ id: 'client', title: 'Mine' }, { id: 'client/web', title: 'Web' }]);
  refused(() => s.checkNewSpace(design(), 'client'), 'space-exists', 'The space client already exists', { space: 'client' });
  s.checkNewSpace(design(), 'admin');
  designError(s.spaceHoldsDesignError('x'), 'space-holds-design', 'content/ui/x/ already holds a design: declare it in design.json instead', { space: 'x' });
});

test('changing a space: title, platform, removal of the platform, unknown space', () => {
  const d = design();
  assert.deepEqual(s.changeSpace(d, 'client/web', { title: 'Site', platform: '' }), { id: 'client/web', title: 'Site' });
  assert.equal(s.changeSpace(d, 'client', { platform: 'desktop' }).platform, 'desktop');
  assert.deepEqual(s.changeSpace(d, 'client', {}), { id: 'client', title: 'Client', platform: 'desktop' });
  refused(() => s.changeSpace(d, 'client', { platform: 'tv' }), 'space-platform', 'A platform is web, mobile, desktop', { platform: 'tv' });
  refused(() => s.changeSpace(d, 'zz', {}), 'space-unknown', 'No space zz', { space: 'zz' });
  refused(() => s.changeSpace({}, 'zz', {}), 'space-unknown', 'No space zz', { space: 'zz' });
});

test('rename: the checks, then the design follows (spaces, parents, pages and components)', () => {
  const d = design();
  s.checkNotInside('client', 'other');
  refused(() => s.checkNotInside('client', 'client/x'), 'space-into-itself', 'A space cannot go into itself: client → client/x', { source: 'client', target: 'client/x' });
  refused(() => s.checkNotInside('client', 'client'), 'space-into-itself', 'A space cannot go into itself: client → client', { source: 'client', target: 'client' });
  s.checkKnownSource(d, 'client');
  s.checkKnownSource(d, '');
  refused(() => s.checkKnownSource(d, 'zz'), 'space-unknown', 'No space zz', { space: 'zz' });
  designError(s.spaceTakenError('y'), 'space-exists', 'The space y already exists', { space: 'y' });
  d.components.push({ id: 'c2', space: 'client/web' } as DesignEntry, { id: 'c3', space: 'other' } as DesignEntry);
  s.renameInDesign(d, 'client', 'app/main');
  assert.deepEqual(d.spaces!.map((x) => x.id), ['app', 'app/main', 'app/main/web']);
  assert.deepEqual(d.spaces![0], { id: 'app', title: 'App' });
  assert.deepEqual([d.pages[0]!.space, d.pages[1]!.space, d.components[1]!.space, d.components[2]!.space], ['app/main', undefined, 'app/main/web', 'other']);
});

test('delete: not with spaces below it, nor with pages or components', () => {
  const d = design();
  refused(() => s.checkDelete(d, 'zz'), 'space-unknown', 'No space zz', { space: 'zz' });
  refused(() => s.checkDelete(d, 'client'), 'space-has-spaces', 'The space client holds other spaces: client/web', { space: 'client' });
  refused(() => s.checkDelete({ ...d, spaces: [{ id: 'client' }] as Space[] }, 'client'), 'space-not-empty', 'The space client is not empty: home', { space: 'client' });
  refused(() => s.checkDelete({ ...d, spaces: [{ id: 'client' }] as Space[], pages: [], components: [{ id: 'a', space: 'client' }, { id: 'b', space: 'client' }] as DesignEntry[] }, 'client'), 'space-not-empty', 'The space client is not empty: a, b', { space: 'client' });
  s.checkDelete(d, 'client/web');
  designError(s.spaceHoldsFilesError('a', 2), 'space-has-files', 'content/ui/a/ still holds 2 file(s) (tokens, styles, texts or spec): move or delete them first', { space: 'a', count: 2 });
});

test('the spec of a space: the listed space, and the error when it exists', () => {
  assert.equal(s.specSpace(design(), 'client').title, 'Client');
  refused(() => s.specSpace(design(), 'zz'), 'space-unknown', 'No space zz', { space: 'zz' });
  refused(() => s.specSpace({}, 'zz'), 'space-unknown', 'No space zz', { space: 'zz' });
  designError(s.specExistsError('a'), 'space-spec-exists', 'The space a already has its spec', { space: 'a' });
});

test('texts that start with the id move unless the new space has the key, in any language', () => {
  const sources = { en: { 'home.a': '1', 'home.b': '2', 'homey.c': '3', 'other.c': '3' }, fr: { 'home.a': 'un', 'home.d': 'd' } };
  const targets = { en: { 'home.b': 'x' }, fr: { 'home.d': 'y' } };
  assert.deepEqual(s.planTextMove('home', sources, targets, ['en', 'fr']), { free: ['home.a'], kept: ['home.b', 'home.d'] });
  assert.deepEqual(s.planTextMove('home', { en: {} }, { en: {} }, ['en']), { free: [], kept: [] });
});

test('moving a page or a component: the checks, in order, and the placement', () => {
  const d = design();
  refused(() => s.checkMove(d, { kind: 'x', id: 'a', from: '', target: '' }), 'move-kind', 'Only a page or a component moves into another space', { kind: 'x' });
  refused(() => s.checkMove(d, { kind: 'pages', id: 'home', from: '', target: 'zz' }), 'space-unknown', 'No space zz', { space: 'zz' });
  refused(() => s.checkMove(d, { kind: 'pages', id: 'home', from: '', target: 'client' }), 'move-missing', 'No page home in the shared space', { kind: 'pages', id: 'home', from: '' });
  refused(() => s.checkMove(d, { kind: 'components', id: 'x', from: 'client', target: '' }), 'move-missing', 'No component x in client', { kind: 'components', id: 'x', from: 'client' });
  const entry = s.checkMove(d, { kind: 'pages', id: 'home', from: 'client', target: '' });
  refused(() => s.checkPageFree(d, 'root', ''), 'move-exists', 'The space shared already has a page root', { id: 'root', space: '' });
  refused(() => s.checkPageFree({ pages: [{ id: 'a', space: 'client' }] as DesignEntry[] }, 'a', 'client'), 'move-exists', 'The space client already has a page a', { id: 'a', space: 'client' });
  s.checkPageFree(d, 'home', '');
  designError(s.moveTakenError('client', 'pages', 'home'), 'move-taken', 'content/ui/client/pages/home already exists', { target: 'client', kind: 'pages', id: 'home' });
  designError(s.moveTakenError('', 'components', 'btn'), 'move-taken', 'content/ui/components/btn already exists', { target: '', kind: 'components', id: 'btn' });
  entry.folder = 'f';
  s.placeEntry(entry, '');
  assert.deepEqual(entry, { id: 'home' });
  s.placeEntry(entry, 'client/web');
  assert.deepEqual(entry, { id: 'home', space: 'client/web' });
});

test('checkedSpaceId cleans an id or refuses it with the code, the text and the params of what is wrong', () => {
  assert.equal(s.checkedSpaceId('/client/web/'), 'client/web');
  refused(() => s.checkedSpaceId('Bad Id'), 'space-id', 'A space is kebab-case names separated by / (client, client/web): Bad Id', { space: 'Bad Id' });
  refused(() => s.checkedSpaceId('client/pages'), 'space-name-reserved', '"pages" is a folder of the design, not a space name', { space: 'client/pages', reserved: 'pages' });
  designError(s.moveKindError('menus'), 'move-kind', 'Only a page or a component moves into another space', { kind: 'menus' });
});

test('the kinds that move into another space are frozen, and checkMoveKind refuses any other', () => {
  assert.deepEqual([...s.MOVE_KINDS], ['pages', 'components']);
  assert.equal(Object.isFrozen(s.MOVE_KINDS), true);
  s.checkMoveKind('pages');
  s.checkMoveKind('components');
  refused(() => s.checkMoveKind('page'), 'move-kind', 'Only a page or a component moves into another space', { kind: 'page' });
});

test('textsFollowEntry: the texts follow unless the old space is the new one or above it', () => {
  assert.deepEqual(
    [s.textsFollowEntry('', 'client'), s.textsFollowEntry('client', 'client/web'), s.textsFollowEntry('client/web', 'client/web'), s.textsFollowEntry('client/web', 'client'), s.textsFollowEntry('client', ''), s.textsFollowEntry('admin', 'client/web'), s.textsFollowEntry('client/w', 'client/web')],
    [false, false, false, true, true, true, true],
  );
});

test('the folder of a space, cleaned as a path is; null when it cannot name one', () => {
  assert.deepEqual(['', 'client', 'client/', '/client', './client', 'Client_A', 'lib', '../x', 'a/../b', 'a\\b'].map(s.spaceFolder), ['', 'client', 'client', 'client', 'client', 'Client_A', 'lib', null, null, null]);
});

// DT-72: the limit of 60 units never leaves the first half of an emoji, which the spec page would write as U+FFFD
test('a title with an emoji across the 60 limit loses the whole emoji; one that ends on it keeps it', () => {
  assert.equal(s.cleanTitle(`${'x'.repeat(59)}\u{1F600}`, 'a'), 'x'.repeat(59));
  assert.equal(s.cleanTitle(`${'x'.repeat(58)}\u{1F600}y`, 'a'), `${'x'.repeat(58)}\u{1F600}`);
});
