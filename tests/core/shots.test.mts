// Rules of `npm run shoot` (toolkit/tools/core/shots.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../../dist/toolkit/tools/core/shots.mjs';
import type { Scenario, ShootOptions } from '../../dist/toolkit/tools/core/shots.mjs';
import type { DesignConfig, DesignEntry } from '../../dist/toolkit/lib/core/design-config.js';
import { designError, refused } from './helpers/refused.mts';

const config = {
  languages: ['en', 'fr'],
  viewports: { desktop: { width: 1280, height: 800 }, mobile: { width: 375, height: 812 } },
  pages: [{ id: 'home' }, { id: 'login', space: 'client/web' }] as DesignEntry[],
  components: [{ id: 'button' }, { id: 'chip', space: 'client' }] as DesignEntry[],
  spaces: [{ id: 'client' }, { id: 'client/web' }],
};
const all = s.allTargets(config, ['client/web'], ['home', 'flow'], ['overview']);

test('the options: --lang and --viewport take the next word, the other word is the target without its trailing slash', () => {
  assert.deepEqual(s.parseShootArguments([]), { only: null, lang: null, viewport: null });
  assert.deepEqual(s.parseShootArguments(['pages/home/', '--lang', 'fr', '--viewport', 'mobile']), { only: 'pages/home', lang: 'fr', viewport: 'mobile' });
  assert.deepEqual(s.parseShootArguments(['--viewport', 'desktop', 'a', 'b/']), { only: 'b', lang: null, viewport: 'desktop' });
  assert.deepEqual(s.parseShootArguments(['--lang', '', '--viewport', '']), { only: null, lang: '', viewport: '' });
  refused(() => s.parseShootArguments(['pages/home', '--lang']), 'missing-value', '--lang needs a value, for example --lang fr', { option: '--lang' });
  refused(() => s.parseShootArguments(['--viewport', '--lang', 'fr']), 'missing-value', '--viewport needs a value, for example --viewport mobile', { option: '--viewport' });
  refused(() => s.parseShootArguments(['--foo']), 'unknown-argument', 'unknown argument "--foo" (options: --lang <code>, --viewport <name>)', { arg: '--foo' });
});

test('every target, in the order they are shot', () => {
  assert.deepEqual(all, ['pages/home', 'client/web/pages/login', 'components/button', 'client/components/chip', 'spec', 'client/web/spec', 'wireframes/home', 'wireframes/flow', 'diagrams/overview']);
  assert.deepEqual(s.allTargets({ pages: [], components: [] }, [], [], []), ['spec']);
});

test('the targets asked: all, one, or everything below wireframes, diagrams or a space', () => {
  const spaces = ['client', 'client/web'];
  assert.deepEqual(s.chooseTargets(all, null, spaces), all);
  assert.deepEqual(s.chooseTargets(all, '', spaces), all);
  assert.deepEqual(s.chooseTargets(all, 'pages/home', spaces), ['pages/home']);
  assert.deepEqual(s.chooseTargets(all, 'spec', spaces), ['spec']);
  assert.deepEqual(s.chooseTargets(all, 'wireframes', spaces), ['wireframes/home', 'wireframes/flow']);
  assert.deepEqual(s.chooseTargets(all, 'diagrams', spaces), ['diagrams/overview']);
  assert.deepEqual(s.chooseTargets(all, 'client', spaces), ['client/web/pages/login', 'client/components/chip', 'client/web/spec']);
  assert.deepEqual(s.chooseTargets(all, 'client/web', spaces), ['client/web/pages/login', 'client/web/spec']);
  refused(() => s.chooseTargets(all, 'pages', spaces), 'shoot-unknown-target', 'Unknown target pages: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>', { target: 'pages' });
  refused(() => s.chooseTargets(all, 'client', []), 'shoot-unknown-target', 'Unknown target client: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>', { target: 'client' });
  refused(() => s.chooseTargets([], null, spaces), 'shoot-unknown-target', 'Unknown target null: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>', { target: null });
});

test('a list or the one value asked', () => {
  assert.deepEqual([s.pick(['a', 'b'], undefined), s.pick(['a', 'b'], null), s.pick(['a', 'b'], ''), s.pick(['a', 'b'], 'b'), s.pick(['a', 'b'], 'c')], [['a', 'b'], ['a', 'b'], ['a', 'b'], ['b'], []]);
});

test('a full run is one without --lang nor --viewport', () => {
  assert.deepEqual([s.isFullRun({} as ShootOptions), s.isFullRun({ lang: null, viewport: null }), s.isFullRun({ lang: 'fr' } as ShootOptions), s.isFullRun({ viewport: 'mobile' } as ShootOptions), s.isFullRun({ lang: 'fr', viewport: 'mobile' })], [true, true, false, false, false]);
});

test('a component is a target below a components folder (a component page is shot in demo.html)', () => {
  assert.equal(s.DEMO_PAGE, 'demo.html');
  assert.deepEqual(['components/button', 'client/components/chip', 'client/web/components/x'].map(s.isComponentTarget), [true, true, true]);
  assert.deepEqual(['pages/home', 'mycomponents/x', 'components', 'spec', 'client/web/pages/components', 'wireframes/components'].map(s.isComponentTarget), [false, false, false, false, false, false]);
});

test('the pictures of a target: each scenario, each language, each viewport', () => {
  const scenarios = [{ name: 'default' }, { name: 'wide', viewports: ['desktop'] }];
  assert.deepEqual([...s.shotJobs(scenarios, config, { lang: null, viewport: null } as ShootOptions)], [
    { scenario: scenarios[0], lang: 'en', viewport: 'desktop' },
    { scenario: scenarios[0], lang: 'en', viewport: 'mobile' },
    { scenario: scenarios[0], lang: 'fr', viewport: 'desktop' },
    { scenario: scenarios[0], lang: 'fr', viewport: 'mobile' },
    { scenario: scenarios[1], lang: 'en', viewport: 'desktop' },
    { scenario: scenarios[1], lang: 'fr', viewport: 'desktop' },
  ]);
  assert.deepEqual([...s.shotJobs(scenarios, config, { lang: 'fr', viewport: 'mobile' } as ShootOptions)], [{ scenario: scenarios[0], lang: 'fr', viewport: 'mobile' }]);
  assert.deepEqual([...s.shotJobs(scenarios, config, { lang: 'de', viewport: null } as ShootOptions)], []);
});

test('the pictures are listed one at a time: a scenario is read when its turn comes (0.1.x made the earlier ones before it failed)', () => {
  // @ts-expect-error: a hole in the scenarios, viewports with no size
  const jobs = s.shotJobs([{ name: 'first', viewports: ['desktop'] }, null, { name: 'never' }], { languages: ['en'], viewports: { desktop: {} } }, { lang: null, viewport: null });
  assert.equal(typeof jobs.next, 'function');
  assert.deepEqual(jobs.next(), { done: false, value: { scenario: { name: 'first', viewports: ['desktop'] }, lang: 'en', viewport: 'desktop' } });
  assert.throws(() => jobs.next(), { name: 'TypeError', message: "Cannot read properties of null (reading 'viewports')" });
  assert.deepEqual(jobs.next(), { done: true, value: undefined });
});

test('the folders and the file names of the pictures', () => {
  assert.equal(s.shotFolder('client/web/pages/login'), 'ui/screenshots/client/web/pages/login');
  assert.equal(s.shotFileName({ name: 'empty' }, 'fr', 'mobile'), 'empty.fr.mobile.png');
  assert.equal(s.imageFile('wireframes', 'home'), 'ui/screenshots/wireframes/home.png');
  assert.equal(s.imageFile('diagrams', 'overview'), 'architecture/screenshots/diagrams/overview.png');
  assert.deepEqual(s.pictureNames(['a.png', '.gitkeep', 'b.png.bak', 'c.PNG', 'd.png']), ['a.png', 'd.png']);
});

test('the address of a scenario: language, state (default), toolbar off, measure only when asked', () => {
  const origin = 'http://localhost:5001';
  assert.equal(s.shotUrl(origin, 'pages/home', { name: 'a' } as Scenario, 'en'), 'http://localhost:5001/pages/home/?lang=en&state=default&shot=1');
  assert.equal(s.shotUrl(origin, 'components/button', { url: 'demo.html', state: 'hover', measure: true }, 'fr'), 'http://localhost:5001/components/button/demo.html?lang=fr&state=hover&shot=1&measure=1');
  assert.equal(s.shotUrl(origin, 'spec', { state: 'x', measure: false }, 'en'), 'http://localhost:5001/spec/?lang=en&state=x&shot=1');
});

test('an image: its size from the SVG width and height', () => {
  assert.deepEqual(s.imageSize('<svg width="320" height="240" viewBox="0 0 320 240"></svg>'), [320, 240]);
});

test('a step is its first kind set; none is an error with the step in it', () => {
  assert.deepEqual(s.stepOf({ click: '.a', hover: '.b' }), { kind: 'click', value: '.a' });
  assert.deepEqual(s.stepOf({ wait: 200, press: 'Enter' }), { kind: 'press', value: 'Enter' });
  assert.deepEqual(s.stepOf({ fill: ['#x', 'text'] }), { kind: 'fill', value: ['#x', 'text'] });
  const kinds = ['click', 'hover', 'focus', 'measure', 'fill', 'press', 'scroll', 'wait'];
  for (const kind of kinds) assert.deepEqual(s.stepOf({ [kind]: 'v' }), { kind, value: 'v' });
  // the order of the list decides: of two kinds set, the earlier one wins, whichever way the step is written
  kinds.forEach((first, index) => kinds.slice(index + 1).forEach((second) => {
    assert.equal(s.stepOf({ [second]: 'b', [first]: 'a' }).kind, first, `${first} before ${second}`);
  }));
  assert.deepEqual(s.stepOf({ wait: 1, scroll: 'a', press: 'k', fill: ['a', 'b'], measure: 'm', focus: 'f', hover: 'h', click: 'c' }), { kind: 'click', value: 'c' });
  assert.deepEqual(s.stepOf({ measure: 'm', focus: 'f' }), { kind: 'focus', value: 'f' });
  assert.deepEqual(s.stepOf({ click: '', hover: '.b' }), { kind: 'hover', value: '.b' });
  refused(() => s.stepOf({ wait: 0 }), 'shoot-unknown-step', 'Unknown step {"wait":0}', { step: { wait: 0 } });
  refused(() => s.stepOf({}), 'shoot-unknown-step', 'Unknown step {}', { step: {} });
});

test('the errors and the lines of the report', () => {
  designError(s.cannotFocusError('.btn'), 'shoot-cannot-focus', 'Could not reach .btn with Tab', { selector: '.btn' });
  assert.equal(s.warningLine('pages/home', 'a warning'), '  pages/home: a warning');
  assert.equal(s.overflowLine('pages/home', { name: 'default' }, 'en', 'mobile', 12), '  OVERFLOW pages/home default en mobile: 12px wider than the viewport');
  assert.equal(s.summaryLine(3, 'content'), '3 screenshot(s) in content/ui/screenshots/ and content/architecture/screenshots/');
  assert.equal(s.summaryLine(0, 'design'), '0 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/');
});

test('a target is the picture of a canvas (its kind and its id) or the scenarios of a page, a component or a spec', () => {
  assert.deepEqual(s.shotTarget('wireframes/mobile/home'), { kind: 'wireframes', id: 'mobile/home' });
  assert.deepEqual(s.shotTarget('diagrams/flow'), { kind: 'diagrams', id: 'flow' });
  assert.deepEqual(s.shotTarget('pages/home'), { kind: 'screens', id: 'pages/home' });
  assert.deepEqual(s.shotTarget('web/components/button'), { kind: 'screens', id: 'web/components/button' });
  assert.deepEqual(s.shotTarget('spec'), { kind: 'screens', id: 'spec' });
  // a space named like a kind is not a canvas: only the folders of the design itself are
  assert.deepEqual(s.shotTarget('wireframes'), { kind: 'screens', id: 'wireframes' });
});

test('the address of a scenario never leads to another site (DT-39)', () => {
  for (const path of ['/h', '\\h', '\t/h', '/']) assert.throws(() => s.shotUrl('http://localhost:4300', path, {}, 'en'), { code: 'page-outside' }, path);
  assert.equal(s.shotUrl('http://localhost:4300', 'pages/home', { url: '/a//b' }, 'en'), 'http://localhost:4300/pages/home//a//b?lang=en&state=default&shot=1');
});
