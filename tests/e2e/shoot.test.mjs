// Characterization of `dezaign shoot` of 0.1.x (toolkit/tools/shoot.mjs): screenshots of a wireframe, a diagram and one
// scenario of a page, written in the design copy. Needs Chrome or Edge (or DESIGN_BROWSER); without one the tests are
// skipped with that reason.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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

describe('shoot with a screens.json that is not a list of scenarios (the 0.1.x behavior, kept)', () => {
  const NO_BROWSER = 'no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)';
  const shootWith = (t, target, screens, ...args) => {
    const copy = makeDesignCopy();
    try {
      writeFileSync(join(copy.dir, 'ui', target, 'screens.json'), screens);
      const result = runCli(['shoot', target, ...args], { content: copy.dir });
      if (result.stderr.includes('No Chrome or Edge found')) return t.skip(NO_BROWSER) ?? null;
      const folder = join(copy.dir, 'ui', 'screenshots');
      return { result, pictures: existsSync(folder) ? listFiles(folder).filter((path) => path.startsWith(target)) : [] };
    } finally {
      copy.cleanup();
    }
  };
  const stops = (shot, message) => {
    assert.equal(shot.result.status, 1);
    assert.equal(shot.result.stdout, '');
    assert.match(shot.result.stderr, new RegExp(`\\nTypeError: ${message}\\r?\\n`));
  };

  test('a component whose scenarios are an object, a text, a number or null stops on the assignment of its demo page, with no picture', (t) => {
    for (const [screens, message] of [['{"name":"x"}', 'scenarios\\.forEach is not a function'], ['["abc"]', "Cannot create property 'url' on string 'abc'"], ['[5]', "Cannot create property 'url' on number '5'"], ['[null]', "Cannot read properties of null \\(reading 'url'\\)"]]) {
      const shot = shootWith(t, 'components/button', screens);
      if (!shot) return;
      stops(shot, message);
      assert.deepEqual(shot.pictures, [], screens);
    }
  });

  test('a page whose scenarios are an object stops, with no picture', (t) => {
    const shot = shootWith(t, 'pages/home', '{"name":"x"}');
    if (shot) {
      stops(shot, 'scenarios is not iterable');
      assert.deepEqual(shot.pictures, []);
    }
  });

  test('a page with a null scenario second: the pictures of the first are made before the command stops', (t) => {
    const shot = shootWith(t, 'pages/home', '[{"name":"one","viewports":["desktop"]},null]', '--lang', 'en');
    if (shot) {
      stops(shot, "Cannot read properties of null \\(reading 'viewports'\\)");
      assert.deepEqual(shot.pictures, ['pages/home/one.en.desktop.png']);
    }
  });
});

describe('comments check and anchor (the pages opened in a browser)', () => {
  const state = {};
  before(() => {
    Object.assign(state, makeDesignCopy());
    const comment = { id: 'C-001', status: 'open', page: '/pages/home/', state: 'default', lang: 'en', anchor: { selector: 'h1', marker: '', component: '', i18n: '', text: 'Home', tag: 'h1' }, body: 'b', createdOn: '2026-01-02', history: [] };
    writeFileSync(join(state.dir, 'comments.json'), JSON.stringify({ comments: [comment] }));
  });
  after(() => state.cleanup());
  const comments = (...args) => runCli(['comments', ...args], { content: state.dir });

  test('check says the comment still points at its element, then anchor moves it onto the heading', (t) => {
    const check = comments('check');
    if (check.status !== 0 && check.stderr.includes('No Chrome or Edge found')) return t.skip('no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)');
    assert.deepEqual(check, { status: 0, stdout: 'Every comment still points at its element.\n', stderr: '' });
    assert.deepEqual(comments('anchor', 'C-001', 'main h1'), { status: 0, stdout: 'C-001 now points at body > ds-app-shell > div > main > header > h1 ("Home")\n', stderr: '' });
  });
});
