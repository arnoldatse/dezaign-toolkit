// The use case of `npm run shoot`, on the in-memory design, the fake server, browser and pictures (behavior of shoot.mjs of 0.1.x),
// with the real use cases of the wireframes, the diagrams and their shapes wired in (CR-14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShootUseCase } from '../../dist/toolkit/tools/app/shoot/use-cases.mjs';
import { ListDiagramsUseCase, ListShapesUseCase, ReadDiagramUseCase } from '../../dist/toolkit/tools/app/diagrams/use-cases.mjs';
import { ListWireframesUseCase, ReadWireframeUseCase } from '../../dist/toolkit/tools/app/wireframes/use-cases.mjs';
import { FakePreviewServer, FakeShotBrowser, MemoryOutput, MemoryScreenshots } from './helpers/fake-browser.mts';
import { FixedClock, MemoryDesignFiles, MemoryToolkitFiles } from './helpers/memory-design-files.mts';
import { refusedLater } from './helpers/refused.mts';
// Each `!` below: the test builds or reads that element just above, so it is there.

const ORIGIN = 'http://localhost:4100';
const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 700 };
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const DESIGN = {
  languages: ['en', 'fr'],
  viewports: { desktop: DESKTOP, mobile: MOBILE },
  pages: [{ id: 'home' }, { id: 'shop', space: 'web' }],
  components: [{ id: 'button' }],
  spaces: [{ id: 'web' }, { id: 'api' }],
};
const HOME = [{ name: 'default' }, { name: 'open', state: 'open', viewports: ['desktop'], fullPage: false }];
const urlOf = (path: string, { lang = 'en', state = 'default', file = '' } = {}) => `${ORIGIN}/${path}/${file}?lang=${lang}&state=${state}&shot=1`;
const WIREFRAME = { id: 'w', title: 'W', width: 320, height: 240, elements: [] };
const DIAGRAM = { id: 'd', title: 'D', width: 320, height: 240, nodes: [], links: [] };
const SVG_OF_WIREFRAME = /^png of <svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="360" height="318" viewBox="0 0 360 318">\n<title>Wireframe: W<\/title>/;
const SVG_OF_DIAGRAM = /^png of <svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="480" height="318" viewBox="0 0 480 318">\n<title>Diagram: D<\/title>/;

/** The use case on a design; `events` lists, in order, the server, the browser, the pages, the pictures and the lines said. */
function setup(contents: Record<string, string>, browserOptions?: ConstructorParameters<typeof FakeShotBrowser>[1]) {
  const events: string[] = [];
  const files = new MemoryDesignFiles(contents);
  const clock = new FixedClock();
  const toolkit = new MemoryToolkitFiles({});
  const output = new MemoryOutput(events);
  const pictures = new MemoryScreenshots(files, events);
  const shoot = new ShootUseCase({
    files,
    server: new FakePreviewServer(events),
    browser: new FakeShotBrowser(events, browserOptions),
    pictures,
    output,
    listWireframes: new ListWireframesUseCase({ files, clock }),
    readWireframe: new ReadWireframeUseCase({ files, clock }),
    listDiagrams: new ListDiagramsUseCase({ files, toolkit, clock }),
    readDiagram: new ReadDiagramUseCase({ files, clock }),
    listShapes: new ListShapesUseCase({ files, toolkit }),
  });
  return { events, files, output, pictures, run: (args: string[] = [], designDir = 'design') => shoot.execute({ args, designDir }) };
}
const withHome = (extra: Record<string, string> = {}, design = DESIGN) => ({ 'design.json': json(design), 'ui/pages/home/screens.json': json(HOME), ...extra });

test('a page is shot in every scenario, language and viewport, in that order, and its old pictures are replaced', async () => {
  const { events, files, output, pictures, run } = setup(withHome({ 'ui/screenshots/pages/home/old.en.desktop.png': 'old', 'ui/screenshots/pages/home/notes.txt': 'kept' }), {});
  // only the page of the design is asked
  assert.deepEqual(await run(['pages/home']), { count: 6 });
  const open = (lang: string, viewport: object, state = 'default') => `open ${urlOf('pages/home', { lang, state })} ${JSON.stringify(viewport)} ${lang}`;
  const shot = (lang: string, state = 'default') => `page close ${urlOf('pages/home', { lang, state })}`;
  assert.deepEqual(events, [
    'server start', 'browser launch',
    open('en', DESKTOP), 'overflow', 'screenshot fullPage=true', 'picture ui/screenshots/pages/home/default.en.desktop.png', shot('en'),
    open('en', MOBILE), 'overflow', 'screenshot fullPage=true', 'picture ui/screenshots/pages/home/default.en.mobile.png', shot('en'),
    open('fr', DESKTOP), 'overflow', 'screenshot fullPage=true', 'picture ui/screenshots/pages/home/default.fr.desktop.png', shot('fr'),
    open('fr', MOBILE), 'overflow', 'screenshot fullPage=true', 'picture ui/screenshots/pages/home/default.fr.mobile.png', shot('fr'),
    open('en', DESKTOP, 'open'), 'overflow', 'screenshot fullPage=false', 'picture ui/screenshots/pages/home/open.en.desktop.png', shot('en', 'open'),
    open('fr', DESKTOP, 'open'), 'overflow', 'screenshot fullPage=false', 'picture ui/screenshots/pages/home/open.fr.desktop.png', shot('fr', 'open'),
    'say 6 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/',
    'browser close', 'server stop',
  ]);
  assert.deepEqual(output.lines, ['6 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/']);
  // the old picture is gone, what is not a picture stays, the new ones hold what the pages showed
  assert.deepEqual([...files.files.keys()].filter((path) => path.startsWith('ui/screenshots/')).sort(), ['ui/screenshots/pages/home/notes.txt']);
  assert.deepEqual(Object.keys(pictures.texts()), [
    'ui/screenshots/pages/home/default.en.desktop.png', 'ui/screenshots/pages/home/default.en.mobile.png',
    'ui/screenshots/pages/home/default.fr.desktop.png', 'ui/screenshots/pages/home/default.fr.mobile.png',
    'ui/screenshots/pages/home/open.en.desktop.png', 'ui/screenshots/pages/home/open.fr.desktop.png',
  ]);
  assert.equal(pictures.texts()['ui/screenshots/pages/home/open.fr.desktop.png'], `png ${urlOf('pages/home', { lang: 'fr', state: 'open' })} fullPage=false`);
});

const SMALL = { languages: ['en'], viewports: { desktop: DESKTOP }, pages: [{ id: 'home' }, { id: 'shop', space: 'web' }], components: [{ id: 'button' }], spaces: [{ id: 'web' }, { id: 'api' }] };
const ONE = json([{ name: 'a' }]);
const EVERYTHING = {
  'ui/pages/home/screens.json': ONE,
  'ui/web/pages/shop/screens.json': ONE,
  'ui/components/button/screens.json': json([{ name: 'on', url: 'other.html' }, { name: 'off' }]),
  'ui/spec/screens.json': ONE,
  'ui/web/spec/screens.json': ONE,
  'ui/wireframes/w.json': json(WIREFRAME),
  'architecture/diagrams/d.json': json(DIAGRAM),
};

test('with no target, every page, component, spec (of a space that has one), wireframe and diagram is shot, in that order, with its own address', async () => {
  const { events, run, pictures } = setup({ 'design.json': json(SMALL), ...EVERYTHING }, {});
  assert.deepEqual(await run([]), { count: 8 });
  assert.deepEqual(events.filter((event) => /^(open|renderSvg|picture)/.test(event)), [
    `open ${urlOf('pages/home')} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/pages/home/a.en.desktop.png',
    `open ${urlOf('web/pages/shop')} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/web/pages/shop/a.en.desktop.png',
    // a component is shot in its demo page unless the scenario names another file
    `open ${urlOf('components/button', { file: 'other.html' })} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/components/button/on.en.desktop.png',
    `open ${urlOf('components/button', { file: 'demo.html' })} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/components/button/off.en.desktop.png',
    `open ${urlOf('spec')} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/spec/a.en.desktop.png',
    `open ${urlOf('web/spec')} ${JSON.stringify(DESKTOP)} en`, 'picture ui/screenshots/web/spec/a.en.desktop.png',
    'renderSvg 360x318 x2', 'picture ui/screenshots/wireframes/w.png',
    'renderSvg 480x318 x2', 'picture architecture/screenshots/diagrams/d.png',
  ]);
  const texts = pictures.texts();
  assert.match(texts['ui/screenshots/wireframes/w.png']!, SVG_OF_WIREFRAME);
  assert.match(texts['architecture/screenshots/diagrams/d.png']!, SVG_OF_DIAGRAM);
  assert.equal(Object.keys(texts).length, 8);
});

test('a target is one page, one space, wireframes, diagrams or one of each; the pictures of a canvas are made on a full run only', async () => {
  const run = async (args: string[]) => {
    const given = setup({ 'design.json': json(SMALL), ...EVERYTHING }, {});
    const result = await given.run(args);
    return { result, pictures: Object.keys(given.pictures.texts()) };
  };
  assert.deepEqual(await run(['web']), { result: { count: 2 }, pictures: ['ui/screenshots/web/pages/shop/a.en.desktop.png', 'ui/screenshots/web/spec/a.en.desktop.png'] });
  assert.deepEqual(await run(['wireframes/']), { result: { count: 1 }, pictures: ['ui/screenshots/wireframes/w.png'] });
  assert.deepEqual(await run(['wireframes']), { result: { count: 1 }, pictures: ['ui/screenshots/wireframes/w.png'] });
  assert.deepEqual(await run(['diagrams']), { result: { count: 1 }, pictures: ['architecture/screenshots/diagrams/d.png'] });
  assert.deepEqual(await run(['diagrams/d']), { result: { count: 1 }, pictures: ['architecture/screenshots/diagrams/d.png'] });
  assert.deepEqual(await run(['spec']), { result: { count: 1 }, pictures: ['ui/screenshots/spec/a.en.desktop.png'] });
  // a canvas is not drawn when a language or a viewport is asked; the page is
  assert.deepEqual(await run(['wireframes/w', '--lang', 'en']), { result: { count: 0 }, pictures: [] });
  assert.deepEqual(await run(['diagrams', '--viewport', 'desktop']), { result: { count: 0 }, pictures: [] });
  assert.deepEqual(await run(['--viewport', 'desktop', 'pages/home']), { result: { count: 1 }, pictures: ['ui/screenshots/pages/home/a.en.desktop.png'] });
});

test('a language or a viewport asked shoots only those and keeps the old pictures of the page', async () => {
  const { files, run, pictures } = setup(withHome({ 'ui/screenshots/pages/home/old.en.desktop.png': 'old' }), {});
  assert.deepEqual(await run(['pages/home', '--lang', 'fr', '--viewport', 'desktop']), { count: 2 });
  assert.deepEqual(Object.keys(pictures.texts()), ['ui/screenshots/pages/home/default.fr.desktop.png', 'ui/screenshots/pages/home/open.fr.desktop.png']);
  assert.equal(files.files.get('ui/screenshots/pages/home/old.en.desktop.png'), 'old');
  // a viewport the scenario does not shoot gives no picture of it
  const mobile = setup(withHome(), {});
  assert.deepEqual(await mobile.run(['pages/home', '--viewport', 'mobile']), { count: 2 });
  assert.deepEqual(Object.keys(mobile.pictures.texts()), ['ui/screenshots/pages/home/default.en.mobile.png', 'ui/screenshots/pages/home/default.fr.mobile.png']);
});

test('--lang as the last word is refused, nothing is shot', async () => {
  const { events, run } = setup(withHome(), {});
  await assert.rejects(run(['pages/home', '--lang']), { code: 'missing-value', message: '--lang needs a value, for example --lang fr' });
  assert.deepEqual(events, []);
});

test('the steps of a scenario are done in order, between the opening of the page and its picture', async () => {
  const steps = [{ click: '#a' }, { hover: '.b' }, { measure: '.c' }, { fill: ['#f', 'text'] }, { press: 'Enter' }, { scroll: '#s' }, { wait: 250 }];
  const { events, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json([{ name: 'a', steps }]) }, {});
  assert.deepEqual(await run(['pages/home']), { count: 1 });
  assert.deepEqual(events.slice(2, -3), [
    `open ${urlOf('pages/home')} ${JSON.stringify(DESKTOP)} en`,
    'perform click "#a"', 'perform hover ".b"', 'perform measure ".c"', 'perform fill ["#f","text"]', 'perform press "Enter"', 'perform scroll "#s"', 'perform wait 250',
    'overflow', 'screenshot fullPage=true', 'picture ui/screenshots/pages/home/a.en.desktop.png', `page close ${urlOf('pages/home')}`,
  ]);
});

test('a focus step presses Tab until the element has the focus', async () => {
  const given = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json([{ name: 'a', steps: [{ focus: '#f' }, { click: '#after' }] }]) }, { pages: { [urlOf('pages/home')]: { focusAfter: 3 } } });
  await given.run(['pages/home']);
  assert.deepEqual(given.events.slice(3, 11), [
    'perform press "Tab"', 'hasFocus #f after 1', 'perform press "Tab"', 'hasFocus #f after 2', 'perform press "Tab"', 'hasFocus #f after 3', 'perform click "#after"', 'overflow',
  ]);
});

test('an element the keyboard cannot reach in 50 Tabs is the shoot-cannot-focus error, and everything is closed', async () => {
  const { events, run, pictures } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json([{ name: 'a', steps: [{ focus: '#f' }] }]) }, {});
  await refusedLater(() => run(['pages/home']), 'shoot-cannot-focus', 'Could not reach #f with Tab', { selector: '#f' });
  assert.equal(events.filter((event) => event === 'perform press "Tab"').length, 50);
  assert.equal(events.filter((event) => event.startsWith('hasFocus')).length, 50);
  assert.deepEqual(events.slice(-3), [`page close ${urlOf('pages/home')}`, 'browser close', 'server stop']);
  assert.equal(pictures.pictures.size, 0);
});

test('a step that is none of the known ones is the shoot-unknown-step error, after the pictures before it', async () => {
  const scenarios = [{ name: 'good' }, { name: 'bad', steps: [{ dance: true }] }, { name: 'never' }];
  const { events, run, pictures } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json(scenarios) }, {});
  await refusedLater(() => run(['pages/home']), 'shoot-unknown-step', 'Unknown step {"dance":true}', { step: { dance: true } });
  assert.deepEqual(Object.keys(pictures.texts()), ['ui/screenshots/pages/home/good.en.desktop.png']);
  assert.deepEqual(events.slice(-3), [`page close ${urlOf('pages/home')}`, 'browser close', 'server stop']);
});

test('the warnings of a page and its overflow are said as they happen, before its picture, and the page is not stopped by them', async () => {
  const url = urlOf('pages/home');
  const { events, output, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': ONE }, { pages: { [url]: { warnings: ['font missing', 'slow'], overflow: 37 } } });
  assert.deepEqual(await run(['pages/home']), { count: 1 });
  assert.deepEqual(events.slice(2, -3), [
    `open ${url} ${JSON.stringify(DESKTOP)} en`,
    'say   pages/home: font missing', 'say   pages/home: slow',
    'overflow', 'say   OVERFLOW pages/home a en desktop: 37px wider than the viewport',
    'screenshot fullPage=true', 'picture ui/screenshots/pages/home/a.en.desktop.png', `page close ${url}`,
  ]);
  assert.deepEqual(output.lines, ['  pages/home: font missing', '  pages/home: slow', '  OVERFLOW pages/home a en desktop: 37px wider than the viewport', '1 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/']);
  // 1 pixel wider is one
  const one = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': ONE }, { pages: { [url]: { overflow: 1 } } });
  await one.run(['pages/home']);
  assert.deepEqual(one.output.lines, ['  OVERFLOW pages/home a en desktop: 1px wider than the viewport', '1 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/']);
  // exactly 0 pixels wider is not an overflow
  const none = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': ONE }, { pages: { [url]: { overflow: 0 } } });
  await none.run(['pages/home']);
  assert.deepEqual(none.output.lines, ['1 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/']);
});

test('the lines said before a failure are said all the same, and the summary is not', async () => {
  const url = urlOf('pages/home');
  const { output, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': ONE }, { pages: { [url]: { warnings: ['before'], shotError: new Error('screenshot failed') } } });
  await assert.rejects(run(['pages/home']), { message: 'screenshot failed' });
  assert.deepEqual(output.lines, ['  pages/home: before']);
});

test('a page that cannot be opened stops the run with the browser and the server closed', async () => {
  const url = urlOf('pages/home');
  const { events, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': ONE }, { pages: { [url]: { openError: new Error('not ready') } } });
  await assert.rejects(run(['pages/home']), { message: 'not ready' });
  assert.deepEqual(events.slice(-3), [`open ${url} ${JSON.stringify(DESKTOP)} en`, 'browser close', 'server stop']);
});

test('a target that is not in the design is the shoot-unknown-target error, once the server and the browser are started, and both are closed', async () => {
  const { events, run } = setup(withHome(), {});
  await refusedLater(
    () => run(['pages/gone']),
    'shoot-unknown-target',
    'Unknown target pages/gone: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>',
    { target: 'pages/gone' },
  );
  assert.deepEqual(events, ['server start', 'browser launch', 'browser close', 'server stop']);
});

test('a spec whose screens.json is empty is a target (0.1.x tested the Buffer, not its text): the run stops on its JSON after the earlier pictures', async () => {
  const design = json({ languages: ['en'], viewports: { desktop: DESKTOP }, pages: [{ id: 'home' }], components: [], spaces: [{ id: 'web' }] });
  const { events, run } = setup({ 'design.json': design, 'ui/pages/home/screens.json': ONE, 'ui/spec/screens.json': ONE, 'ui/web/spec/screens.json': '' }, {});
  await assert.rejects(() => run([]), (error) => error instanceof SyntaxError && error.message === 'Unexpected end of JSON input');
  assert.deepEqual(events.filter((event) => event.startsWith('picture')), ['picture ui/screenshots/pages/home/a.en.desktop.png', 'picture ui/screenshots/spec/a.en.desktop.png']);
  assert.deepEqual(events.slice(-2), ['browser close', 'server stop']);
});

test('a design without design.json, or a target without screens.json, is the file-missing error', async () => {
  const none = setup({}, {});
  await refusedLater(() => none.run([]), 'file-missing', 'No such file: design.json', { path: 'design.json' });
  assert.deepEqual(none.events, []);
  const noScreens = setup({ 'design.json': json(SMALL) }, {});
  await refusedLater(() => noScreens.run(['pages/home']), 'file-missing', 'No such file: ui/pages/home/screens.json', { path: 'ui/pages/home/screens.json' });
  assert.deepEqual(noScreens.events, ['server start', 'browser launch', 'browser close', 'server stop']);
});

test('no browser: the browser-missing error is thrown and the server is stopped', async () => {
  const { DesignError } = await import('../../dist/toolkit/tools/core/errors.mjs');
  const { events, run } = setup(withHome(), { launchError: new DesignError('browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser') });
  await refusedLater(() => run([]), 'browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
  assert.deepEqual(events, ['server start', 'browser launch', 'server stop']);
});

test('0.1.x defect kept: an id of design.json is not checked before it makes a path (the port refuses the paths that leave the design)', async () => {
  const design = { ...SMALL, pages: [{ id: '../evil' }] };
  const { events, run, pictures } = setup({ 'design.json': json(design) }, {});
  await assert.rejects(run(['pages/../evil']), { message: 'Path not allowed: ui/pages/../evil/screens.json' });
  assert.equal(pictures.pictures.size, 0);
  assert.deepEqual(events.slice(-2), ['browser close', 'server stop']);
});

test('a folder named like a picture is refused by removeFile, and it stays', async () => {
  const { files, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json([]), 'ui/screenshots/pages/home/x.png/inner.txt': 'folder named like a picture' }, {});
  await assert.rejects(run(['pages/home']), { message: "EISDIR: illegal operation on a directory, rm 'ui/screenshots/pages/home/x.png'" });
  assert.equal(files.files.has('ui/screenshots/pages/home/x.png/inner.txt'), true);
});

test('a target with no scenario still gets its folder made, and says 0 screenshots', async () => {
  const { files, output, run } = setup({ 'design.json': json(SMALL), 'ui/pages/home/screens.json': json([]) }, {});
  assert.deepEqual(await run(['pages/home'], 'content'), { count: 0 });
  assert.equal(await files.kind('ui/screenshots/pages/home'), 'folder');
  assert.deepEqual(output.lines, ['0 screenshot(s) in content/ui/screenshots/ and content/architecture/screenshots/']);
});

test('a design with no spaces key has no space to ask for and no space spec', async () => {
  const { spaces: _spaces, ...plain } = SMALL;
  const { run, pictures } = setup({ 'design.json': json(plain), 'ui/pages/home/screens.json': ONE, 'ui/spec/screens.json': ONE }, {});
  assert.deepEqual(await run(['spec']), { count: 1 });
  assert.deepEqual(Object.keys(pictures.texts()), ['ui/screenshots/spec/a.en.desktop.png']);
});

test('a scenario name with a `/` makes the folder of its picture first (0.1.x: the browser made it)', async () => {
  const design = { languages: ['en'], viewports: { desktop: DESKTOP }, pages: [{ id: 'home' }], components: [] };
  const { files, pictures, run } = setup({ 'design.json': json(design), 'ui/pages/home/screens.json': json([{ name: 'menu/open' }]) });
  assert.deepEqual(await run(['pages/home', '--lang', 'en', '--viewport', 'desktop']), { count: 1 });
  assert.deepEqual(Object.keys(pictures.texts()), ['ui/screenshots/pages/home/menu/open.en.desktop.png']);
  assert.equal(await files.kind('ui/screenshots/pages/home/menu'), 'folder');
});

test('the `.` and empty segments of a page id, a space id and a scenario name are dropped where a path is made', async () => {
  const design = { ...DESIGN, pages: [{ id: './home' }], components: [], spaces: [{ id: './web' }] };
  const screens = [{ name: './a' }, { name: 'm//b' }];
  const options = ['--lang', 'en', '--viewport', 'mobile'];
  const { run, pictures, events } = setup({ 'design.json': json(design), 'ui/pages/home/screens.json': json(screens), 'ui/web/spec/screens.json': json([{ name: 'x' }]) });
  assert.deepEqual(await run(['pages/./home', ...options]), { count: 2 });
  assert.deepEqual(Object.keys(pictures.texts()), ['ui/screenshots/pages/home/a.en.mobile.png', 'ui/screenshots/pages/home/m/b.en.mobile.png']);
  assert.equal(events.at(-3), 'say 2 screenshot(s) in design/ui/screenshots/ and design/architecture/screenshots/');
  assert.deepEqual(await run(['./web', ...options]), { count: 1 });
  assert.equal(Object.keys(pictures.texts()).at(-1), 'ui/screenshots/web/spec/x.en.mobile.png');
});

test('a `..` in an id stays refused', async () => {
  const { run } = setup({ 'design.json': json({ ...DESIGN, pages: [{ id: 'a/../home' }] }) });
  await assert.rejects(run(['pages/a/../home']), { message: 'Path not allowed: ui/pages/a/../home/screens.json' });
});

test('a page that cannot be closed after a failed step does not hide the failure of the step', async () => {
  const { run, events } = setup(withHome(), { pages: {} });
  const browser = new FakeShotBrowser(events);
  const launch = browser.launch.bind(browser);
  browser.launch = async () => {
    const session = await launch();
    return { ...session, openPage: async (request) => ({ ...(await session.openPage(request)), overflow: async () => Promise.reject(new Error('the step')), close: async () => Promise.reject(new Error('the close')) }) };
  };
  const files = new MemoryDesignFiles(withHome());
  const clock = new FixedClock();
  const toolkit = new MemoryToolkitFiles({});
  const shoot = new ShootUseCase({
    files, server: new FakePreviewServer([]), browser, pictures: new MemoryScreenshots(files), output: new MemoryOutput(),
    listWireframes: new ListWireframesUseCase({ files, clock }), readWireframe: new ReadWireframeUseCase({ files, clock }),
    listDiagrams: new ListDiagramsUseCase({ files, toolkit, clock }), readDiagram: new ReadDiagramUseCase({ files, clock }), listShapes: new ListShapesUseCase({ files, toolkit }),
  });
  await assert.rejects(shoot.execute({ args: ['pages/home'], designDir: 'design' }), (error) => error instanceof AggregateError && error.errors[0].message === 'the step' && error.errors[1].message === 'the close');
});

test('a space whose spec would be on another site is the page-outside error, and no page is opened', async () => {
  const design = { ...DESIGN, pages: [], components: [], spaces: [{ id: '/host' }] };
  const { run, events } = setup({ 'design.json': json(design), 'ui/host/spec/screens.json': ONE });
  await refusedLater(() => run(['/host']), 'page-outside', 'Not a page of this design: //host/spec/', { path: '//host/spec/' });
  assert.deepEqual(events.filter((event) => event.startsWith('open ')), []);
});

// design.json is damaged: reading it first would stop with file-not-json instead (CR-17)
test('an unknown option is refused before design.json is read: no server, no browser, no picture', async () => {
  const { events, files, run } = setup({ 'design.json': '{x' });
  await refusedLater(() => run(['--foo']), 'unknown-argument', 'unknown argument "--foo" (options: --lang <code>, --viewport <name>)', { arg: '--foo' });
  assert.deepEqual([events, files.reads], [[], []]);
});
