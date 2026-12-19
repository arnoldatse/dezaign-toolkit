// Rules of the delivery (toolkit/tools/core/delivery.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../../toolkit/tools/core/delivery.mjs';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

const refused = (action, code, message) => assert.throws(action, (error) => error instanceof DesignError && error.code === code && error.message === message);
const delivery = { repository: '../dev', base: 'main', folder: 'design/', parts: { documents: { repository: 'https://x/y.git', base: 'develop', path: 'docs/' } } };

test('the arguments: flags, message, pull, parts split on commas', () => {
  const parsed = d.parseArguments(['pull', 'ui,documents', 'architecture', '--yes', '--message', 'hello world', '--dry-run']);
  assert.deepEqual([...parsed.flags], ['--yes', '--dry-run']);
  assert.deepEqual([parsed.customMessage, parsed.pulling, parsed.asked], ['hello world', true, ['ui', 'documents', 'architecture']]);
  assert.deepEqual(d.parseArguments(['all']).asked, ['all']);
  assert.equal(d.parseArguments([]).customMessage, null);
});

test('the request is checked in order against the configuration', () => {
  const ok = { delivery, asked: ['ui'], pulling: false, packaged: false };
  d.checkRequest(ok);
  refused(() => d.checkRequest({ ...ok, delivery: {} }), 'delivery-config', 'no "delivery" in design.json: set { "repository": "<git URL or local path>", "base": "main", "folder": "design" } (skill design-toolkit, "Delivering the design")');
  d.checkRequest({ ...ok, delivery: { parts: { ui: { repository: 'r' } } } });
  refused(() => d.checkRequest({ ...ok, asked: [] }), 'delivery-nothing-asked', 'say what to deliver: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: [], pulling: true }), 'delivery-nothing-asked', 'say what to pull: ui, architecture, documents, toolkit, all (several: ui documents)');
  refused(() => d.checkRequest({ ...ok, asked: ['ui', 'x'] }), 'delivery-unknown-part', 'unknown part: x (ui, architecture, documents, toolkit, all)');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit', 'ui'] }), 'delivery-toolkit-alone', 'the toolkit goes alone, in its own pull request: npm run deliver -- toolkit');
  refused(() => d.checkRequest({ ...ok, asked: ['toolkit'], packaged: true }), 'delivery-toolkit-packaged', 'the toolkit is installed as a package here: the developers update it with npm (npm update dezaign), it is not delivered');
});

test('the parts considered, and what is said about a part with nothing here', () => {
  assert.deepEqual(d.candidateParts(['all'], { architecture: false }), ['ui', 'documents']);
  assert.deepEqual(d.candidateParts(['all', 'toolkit'], undefined), ['ui', 'architecture', 'documents', 'toolkit']);
  assert.deepEqual(d.candidateParts(['ui', 'ui'], undefined), ['ui']);
  assert.equal(d.noLocalPart('ui', false), 'there is no content/ui/ here: nothing to deliver');
  assert.equal(d.noLocalPart('ui', true), 'there is no content/ui/ here: nothing to pull into (create the folder first)');
  assert.equal(d.skippedPart('ui', false), 'ui: no content/ui/ here, not sent.');
  assert.equal(d.skippedPart('ui', true), 'ui: no content/ui/ here, not pulled.');
});

test('where a part goes', () => {
  assert.deepEqual(d.targetOf(delivery, 'ui'), { repository: '../dev', local: true, base: 'main', folder: 'design', host: null, path: 'design/content/ui' });
  assert.deepEqual(d.targetOf(delivery, 'documents'), { repository: 'https://x/y.git', local: false, base: 'develop', folder: 'design', host: null, path: 'docs' });
  assert.equal(d.targetOf({ ...delivery, layout: 'package' }, 'ui').path, 'design/ui');
  assert.equal(d.targetOf({ ...delivery, paths: { ui: 'front/ui/' } }, 'ui').path, 'front/ui');
  refused(() => d.targetOf({}, 'ui'), 'delivery-no-repository', 'ui: no repository for it in design.json "delivery" (nor "parts.ui.repository")');
  assert.deepEqual([d.isLocal('./a'), d.isLocal('/a'), d.isLocal('C:\\a'), d.isLocal('git@h:a.git'), d.isLocal('https://h/a')], [true, true, true, false, false]);
  assert.equal(d.designFolder({ folder: 'x' }, {}), 'x/content');
});

test('parts to the same repository and branch travel together', () => {
  const targets = { ui: { url: 'u', base: 'main' }, architecture: { url: 'u', base: 'main' }, documents: { url: 'u', base: 'develop' } };
  assert.deepEqual(d.groupParts(['ui', 'architecture', 'documents'], (part) => targets[part]), [
    { target: targets.ui, parts: ['ui', 'architecture'] },
    { target: targets.documents, parts: ['documents'] },
  ]);
});

test('two maps are the same only when both exist with the same entries', () => {
  assert.deepEqual([d.same({ a: '1' }, { a: '1' }), d.same({ a: '1' }, { a: '2' }), d.same({ a: '1' }, { a: '1', b: '2' }), d.same(null, {}), d.same({}, {})], [true, false, false, false, true]);
});
