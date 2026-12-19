// Rules of the delivery (toolkit/tools/core/delivery.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../../toolkit/tools/core/delivery.mjs';
import { refused } from './helpers/refused.mjs';

const delivery = { repository: '../dev', base: 'main', folder: 'design/', parts: { documents: { repository: 'https://x/y.git', base: 'develop', path: 'docs/', host: 'github' } } };

test('the parts, frozen', () => {
  assert.deepEqual([[...d.DESIGN_PARTS], [...d.PARTS]], [['ui', 'architecture', 'documents'], ['ui', 'architecture', 'documents', 'toolkit']]);
  assert.deepEqual([Object.isFrozen(d.DESIGN_PARTS), Object.isFrozen(d.PARTS)], [true, true]);
});

test('the arguments: flags, message, pull, parts split on commas', () => {
  const parsed = d.parseArguments(['pull', 'ui,documents', 'architecture', '--yes', '--message', 'hello world', '--dry-run']);
  assert.deepEqual([...parsed.flags], ['--yes', '--dry-run']);
  assert.deepEqual([parsed.customMessage, parsed.pulling, parsed.asked], ['hello world', true, ['ui', 'documents', 'architecture']]);
  assert.deepEqual(d.parseArguments(['all']).asked, ['all']);
  assert.deepEqual(d.parseArguments(['ui', ' , documents']).asked, ['ui', 'documents']);
  assert.deepEqual([d.parseArguments([]).customMessage, d.parseArguments([]).pulling], [null, false]);
  assert.equal(d.parseArguments(['ui', 'pull']).pulling, false);
});

test('the request is checked in order against the configuration', () => {
  const ok = { delivery, asked: ['ui'], pulling: false, packaged: false };
  d.checkRequest(ok);
  d.checkRequest({ ...ok, asked: ['all'] });
  d.checkRequest({ ...ok, asked: ['toolkit'] });
  const config = 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")';
  refused(() => d.checkRequest({ ...ok, delivery: {} }), 'delivery-config', config);
  refused(() => d.checkRequest({ ...ok, delivery: undefined }), 'delivery-config', config);
  d.checkRequest({ ...ok, delivery: { parts: { ui: { repository: 'r' } } } });
  refused(() => d.checkRequest({ ...ok, asked: [] }), 'delivery-nothing-asked', 'say what to deliver: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: [], pulling: true }), 'delivery-nothing-asked', 'say what to pull: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: ['ui', 'x'] }), 'delivery-unknown-part', 'unknown part: x (ui, architecture, documents, toolkit, all)');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit', 'ui'] }), 'delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit'], packaged: true }), 'delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm update dezaign), it is not delivered');
});

test('the parts considered, and what is said about a part with nothing here', () => {
  assert.deepEqual(d.candidateParts(['all'], { architecture: false }), ['ui', 'documents']);
  assert.deepEqual(d.candidateParts(['all'], { ui: true, documents: false }), ['ui', 'architecture']);
  assert.deepEqual(d.candidateParts(['all', 'toolkit'], undefined), ['ui', 'architecture', 'documents', 'toolkit']);
  assert.deepEqual(d.candidateParts(['ui', 'ui'], undefined), ['ui']);
  assert.equal(d.noLocalPart('ui', false), 'there is no content/ui/ here: nothing to deliver');
  assert.equal(d.noLocalPart('ui', true), 'there is no content/ui/ here: nothing to pull into (create the folder first)');
  assert.equal(d.skippedPart('ui', false), 'ui: no content/ui/ here, not sent.');
  assert.equal(d.skippedPart('ui', true), 'ui: no content/ui/ here, not pulled.');
});

test('where a part goes: its own settings first, then the top level, then the defaults', () => {
  assert.deepEqual(d.targetOf(delivery, 'ui'), { repository: '../dev', local: true, base: 'main', folder: 'design', host: null, path: 'design/content/ui' });
  assert.deepEqual(d.targetOf(delivery, 'documents'), { repository: 'https://x/y.git', local: false, base: 'develop', folder: 'design', host: 'github', path: 'docs' });
  assert.deepEqual(d.targetOf({ repository: 'r', host: 'gitlab' }, 'ui'), { repository: 'r', local: false, base: 'main', folder: 'design', host: 'gitlab', path: 'design/content/ui' });
  assert.equal(d.targetOf({ ...delivery, layout: 'package' }, 'ui').path, 'design/ui');
  assert.equal(d.targetOf({ ...delivery, parts: { ui: { layout: 'package', folder: 'x/' } } }, 'ui').path, 'x/ui');
  assert.equal(d.targetOf({ ...delivery, paths: { ui: 'front/ui/' } }, 'ui').path, 'front/ui');
  refused(() => d.targetOf({}, 'ui'), 'delivery-no-repository', 'ui: no repository for it in design.json "delivery" (nor "parts.ui.repository")', { part: 'ui' });
  assert.deepEqual(['./a', '/a', 'C:\\a', 'C:/a', 'git@h:a.git', 'https://h/a'].map(d.isLocal), [true, true, true, true, false, false]);
  assert.deepEqual([d.designFolder({ folder: 'x/' }, {}), d.designFolder({ folder: 'x' }, { layout: 'package' }), d.designFolder({}, {})], ['x/content', 'x', 'design/content']);
});

test('parts to the same repository and branch travel together; another repository or branch is another group', () => {
  const targets = { ui: { url: 'u', base: 'main' }, architecture: { url: 'u', base: 'main' }, documents: { url: 'u', base: 'develop' }, toolkit: { url: 'v', base: 'main' } };
  assert.deepEqual(d.groupParts(['ui', 'architecture', 'documents', 'toolkit'], (part) => targets[part]), [
    { target: targets.ui, parts: ['ui', 'architecture'] },
    { target: targets.documents, parts: ['documents'] },
    { target: targets.toolkit, parts: ['toolkit'] },
  ]);
});

test('two maps are the same only when both exist with the same entries', () => {
  assert.deepEqual([d.same({ a: '1' }, { a: '1' }), d.same({ a: '1' }, { a: '2' }), d.same({ a: '1' }, { a: '1', b: '2' }), d.same({ a: '1', b: '2' }, { a: '1' }), d.same(null, {}), d.same({}, undefined), d.same({}, {})], [true, false, false, false, false, false, true]);
});

test('parseArguments: --message as the first argument, its text is not a part', () => {
  assert.deepEqual(d.parseArguments(['--message', 'hello', 'pull', 'a']), { flags: new Set(), customMessage: 'hello', pulling: true, asked: ['a'] });
  assert.deepEqual(d.parseArguments(['--message', 'hi', 'x,y']), { flags: new Set(), customMessage: 'hi', pulling: false, asked: ['x', 'y'] });
});
