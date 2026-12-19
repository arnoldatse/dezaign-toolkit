// Characterization of `dezaign shoot` of 0.1.x (toolkit/tools/shoot.mjs): screenshots of a wireframe, a diagram and one
// scenario of a page, written in the design copy. Needs Chrome or Edge (or DESIGN_BROWSER); without one the tests are
// skipped with that reason.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listFiles, makeDesignCopy, runCli } from './helpers/design-fixture.mjs';

const PNG = '89504e470d0a1a0a';
const SUMMARY = '1 screenshot(s) in content/ui/screenshots/ and content/architecture/screenshots/\n';
const signature = (path) => readFileSync(path).subarray(0, 8).toString('hex');

describe('shoot', () => {
  const state = {};
  before(() => { Object.assign(state, makeDesignCopy()); });
  after(() => state.cleanup());
  const shoot = (...args) => runCli(['shoot', ...args], { content: state.dir });

  test('a wireframe is one picture in ui/screenshots/wireframes/', (t) => {
    const result = shoot('wireframes/home');
    if (result.status !== 0 && result.stderr.includes('No Chrome or Edge found')) return t.skip('no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)');
    assert.deepEqual(result, { status: 0, stdout: SUMMARY, stderr: '' });
    assert.deepEqual(listFiles(join(state.dir, 'ui', 'screenshots')), ['wireframes/home.png']);
    assert.equal(signature(join(state.dir, 'ui', 'screenshots', 'wireframes', 'home.png')), PNG);
  });

  test('a diagram is one picture in architecture/screenshots/diagrams/', (t) => {
    const result = shoot('diagrams/overview');
    if (result.status !== 0 && result.stderr.includes('No Chrome or Edge found')) return t.skip('no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)');
    assert.deepEqual(result, { status: 0, stdout: SUMMARY, stderr: '' });
    assert.deepEqual(listFiles(join(state.dir, 'architecture', 'screenshots')), ['diagrams/overview.png']);
    assert.equal(signature(join(state.dir, 'architecture', 'screenshots', 'diagrams', 'overview.png')), PNG);
  });

  test('a page with --lang and --viewport is one picture per scenario, named scenario.lang.viewport.png', (t) => {
    const result = shoot('pages/home', '--lang', 'en', '--viewport', 'mobile');
    if (result.status !== 0 && result.stderr.includes('No Chrome or Edge found')) return t.skip('no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)');
    assert.deepEqual(result, { status: 0, stdout: '3 screenshot(s) in content/ui/screenshots/ and content/architecture/screenshots/\n', stderr: '' });
    assert.deepEqual(listFiles(join(state.dir, 'ui', 'screenshots', 'pages')), ['home/default.en.mobile.png', 'home/empty.en.mobile.png', 'home/measure-card.en.mobile.png']);
    assert.equal(signature(join(state.dir, 'ui', 'screenshots', 'pages', 'home', 'default.en.mobile.png')), PNG);
  });

  test('a target that does not exist stops the command with the list of targets', (t) => {
    const result = shoot('nope/zz');
    if (result.stderr.includes('No Chrome or Edge found')) return t.skip('no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)');
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /\nError: Unknown target nope\/zz: use \[<space>\/\]pages\/<id>, \[<space>\/\]components\/<id>, \[<space>\/\]spec, a space, wireframes, wireframes\/<id>, diagrams or diagrams\/<id>\r?\n/);
    assert.deepEqual(listFiles(join(state.dir, 'ui', 'screenshots')), ['pages/home/default.en.mobile.png', 'pages/home/empty.en.mobile.png', 'pages/home/measure-card.en.mobile.png', 'wireframes/home.png']);
  });
});
