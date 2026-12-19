// Rules of the spaces in design.json (toolkit/tools/core/spaces-config.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../toolkit/tools/core/spaces-config.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);
const design = () => ({ languages: ['en'], spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Web', platform: 'web' }], pages: [{ id: 'home', space: 'client' }, { id: 'root' }], components: [{ id: 'btn' }] });

test('titles, platforms, known spaces', () => {
  assert.equal(s.cleanTitle('', 'client/web-app'), 'Web app');
  assert.equal(s.cleanTitle(` ${'x'.repeat(70)} `, 'a'), 'x'.repeat(60));
  s.checkPlatform('mobile');
  refused(() => s.checkPlatform('tv'), 'space-platform', 'A platform is web, mobile, desktop');
  assert.deepEqual([s.knownSpace(design(), ''), s.knownSpace(design(), 'client'), s.knownSpace(design(), 'x')], [true, true, false]);
  assert.deepEqual([s.inside('a/b', 'a'), s.inside('ab', 'a')], [true, false]);
});

test('adding a space adds the missing spaces above it, sorted', () => {
  const d = { spaces: [] };
  s.addSpace(d, 'admin/web', '', 'web');
  assert.deepEqual(d.spaces, [{ id: 'admin', title: 'Admin' }, { id: 'admin/web', title: 'Web', platform: 'web' }]);
  refused(() => s.checkNewSpace(design(), 'client'), 'space-exists', 'The space client already exists');
  assert.equal(s.holdsDesign('x').message, 'content/ui/x/ already holds a design: declare it in design.json instead');
});

test('changing a space: title, platform, removal of the platform, unknown space', () => {
  const d = design();
  assert.deepEqual(s.changeSpace(d, 'client/web', { title: 'Site', platform: '' }), { id: 'client/web', title: 'Site' });
  assert.equal(s.changeSpace(d, 'client', { platform: 'desktop' }).platform, 'desktop');
  refused(() => s.changeSpace(d, 'client', { platform: 'tv' }), 'space-platform', 'A platform is web, mobile, desktop');
  refused(() => s.changeSpace(d, 'zz', {}), 'space-unknown', 'No space zz');
});

test('rename: checks, then the design follows', () => {
  const d = design();
  refused(() => s.checkRename(d, 'client', 'client/x'), 'space-into-itself', 'A space cannot go into itself: client → client/x');
  refused(() => s.checkRename(d, 'zz', 'y'), 'space-unknown', 'No space zz');
  assert.equal(s.targetTaken('y').message, 'The space y already exists');
  assert.equal(s.movedSpace('client/web', 'client', 'app/main'), 'app/main/web');
  s.renameInDesign(d, 'client', 'app/main');
  assert.deepEqual(d.spaces.map((x) => x.id), ['app', 'app/main', 'app/main/web']);
  assert.equal(d.pages[0].space, 'app/main');
});

test('delete: not with spaces below it, nor with pages or components', () => {
  const d = design();
  refused(() => s.checkDelete(d, 'zz'), 'space-unknown', 'No space zz');
  refused(() => s.checkDelete(d, 'client'), 'space-has-spaces', 'The space client holds other spaces: client/web');
  refused(() => s.checkDelete({ ...d, spaces: [{ id: 'client' }] }, 'client'), 'space-not-empty', 'The space client is not empty: home');
  s.checkDelete(d, 'client/web');
  assert.equal(s.holdsFiles('a', 2).message, 'content/ui/a/ still holds 2 file(s) (tokens, styles, texts or spec): move or delete them first');
});

test('the spec page names the space and escapes the title', () => {
  const html = s.specPage('client/web', 'A<b>"');
  assert.equal(html.includes('<title>Design specification: Ab</title>'), true);
  assert.equal(html.includes('The specification of the space client/web:'), true);
  assert.equal(s.specSpace(design(), 'client').title, 'Client');
  refused(() => s.specSpace(design(), 'zz'), 'space-unknown', 'No space zz');
  assert.equal(s.specExists('a').message, 'The space a already has its spec');
  assert.equal(s.SPEC_SCREENS, '[{ "name": "spec", "viewports": ["desktop"] }]\n');
});

test('registering a component adds, removes and does not repeat its two lines', () => {
  const [scripts, styles] = s.withComponent(s.startScripts('client'), s.startStyles('client'), 'client', 'btn');
  assert.equal(scripts.endsWith("import './btn/btn.js';\n"), true);
  assert.equal(styles.endsWith("@import url('/client/components/btn/btn.css');\n"), true);
  assert.deepEqual(s.withComponent(scripts, styles, 'client', 'btn'), [scripts, styles]);
  assert.deepEqual(s.withoutComponent(scripts, styles, 'client', 'btn'), [s.startScripts('client'), s.startStyles('client')]);
  assert.equal(s.startScripts('').includes('(shared)'), true);
});

test('texts that start with the id move unless the new space has the key', () => {
  const sources = { en: { 'home.a': '1', 'home.b': '2', 'other.c': '3' }, fr: { 'home.a': 'un' } };
  const targets = { en: { 'home.b': 'x' }, fr: {} };
  assert.deepEqual(s.planTextMove('home', sources, targets, ['en', 'fr']), { free: ['home.a'], kept: ['home.b'] });
  assert.deepEqual(Object.keys(s.sortedKeys({ b: 1, a: 2 })), ['a', 'b']);
});

test('moving a page or a component: checks and placement', () => {
  const d = design();
  refused(() => s.checkMove(d, { kind: 'x', id: 'a', from: '', target: '' }), 'move-kind', 'Only a page or a component moves into another space');
  refused(() => s.checkMove(d, { kind: 'pages', id: 'home', from: '', target: 'zz' }), 'space-unknown', 'No space zz');
  refused(() => s.checkMove(d, { kind: 'pages', id: 'home', from: '', target: 'client' }), 'move-missing', 'No page home in the shared space');
  const entry = s.checkMove(d, { kind: 'pages', id: 'home', from: 'client', target: '' });
  refused(() => s.checkPageFree(d, 'root', ''), 'move-exists', 'The space shared already has a page root');
  assert.equal(s.moveTaken('client', 'pages', 'home').message, 'content/ui/client/pages/home already exists');
  entry.folder = 'f';
  s.placeEntry(entry, '');
  assert.deepEqual(entry, { id: 'home' });
  s.placeEntry(entry, 'client/web');
  assert.deepEqual(entry, { id: 'home', space: 'client/web' });
});

test('comment pages are rewritten, and the change is reported', () => {
  const comments = { comments: [{ page: '/a/' }, { page: '/b/' }] };
  assert.equal(s.rewriteCommentPages(comments, (path) => (path === '/a/' ? '/x/' : path)), true);
  assert.deepEqual(comments.comments.map((c) => c.page), ['/x/', '/b/']);
  assert.equal(s.rewriteCommentPages({}, (path) => path), false);
});
