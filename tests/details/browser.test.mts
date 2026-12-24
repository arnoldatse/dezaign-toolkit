// The browser, preview server, screenshots, design checker and fingerprint adapters. The browser is driven with a fake playwright
// (no browser is needed); what runs in the page is run here on a fake document. The screenshots and preview server ports are run
// against the in-memory fakes of the app layer too (CR-27).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PlaywrightAnchorBrowser, PlaywrightShotBrowser, launchChromium } from '../../dist/toolkit/tools/details/browser/playwright.mjs';
import { FsScreenshots } from '../../dist/toolkit/tools/details/fs/screenshots.mjs';
import { HttpPreviewServer } from '../../dist/toolkit/tools/details/http/preview-server.mjs';
import { ProcessDesignChecker } from '../../dist/toolkit/tools/details/system/design-checker.mjs';
import { sha1Fingerprint } from '../../dist/toolkit/tools/details/system/fingerprint.mjs';
import { FakeAnchorBrowser, FakePreviewServer, FakeShotBrowser, MemoryScreenshots } from '../app/helpers/fake-browser.mts';
import { FakeDesignChecker } from '../app/helpers/fake-design-checker.mts';
import { MemoryDesignFiles } from '../app/helpers/memory-design-files.mts';
import type { ServerResponse } from 'node:http';
import type { BrowserType, ConsoleMessage } from 'playwright-core';
import type { AnchorBrowser } from '../../dist/toolkit/tools/app/anchors/ports.mjs';
import type { CheckOutcome, DesignChecker } from '../../dist/toolkit/tools/app/deliver/ports.mjs';
import type { Screenshots, ShotBrowser } from '../../dist/toolkit/tools/app/shoot/ports.mjs';
import type { PreviewServer, ProcessResult, ProcessRunner } from '../../dist/toolkit/tools/app/ports.mjs';
import type { Answer } from '../../dist/toolkit/tools/details/http/server.mjs';
import type { Anchor } from '../../dist/toolkit/tools/core/comments.mjs';
import type { ShownPage } from '../app/helpers/fake-browser.mts';

// the module the pages import for the anchors is served by the design's server; here it is a fake
const ANCHOR_MODULE = 'export const elementOf = ({ anchor }) => globalThis.fakeElementOf(anchor); export const anchorOf = (element) => ({ selector: element.selector });';
const HOOKS = `export async function resolve(specifier, context, next) {
  if (specifier === '/lib/anchor.js') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(ANCHOR_MODULE)}), shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(HOOKS)}`);

/** Runs a function of the page with these globals, as the page would. */
async function inPage<Result>(globals: Record<string, unknown>, fn: () => Result) {
  const before = new Map(Object.keys(globals).map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
  Object.assign(globalThis, globals);
  try {
    return await fn();
  } finally {
    for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value;
  }
}

type Listener = (message: Pick<ConsoleMessage, 'type' | 'text'>) => void;
type ChromiumScript = {
  channels?: string[];
  failOn?: Record<string, Error>;
  globals?: Record<string, unknown>;
  warnings?: string[] | undefined;
  bytes?: boolean;
};

/** A fake of playwright's chromium: `events` gets every call, `globals` is the page's document and window. */
function fakeChromium({ channels = ['chrome'], failOn = {}, globals = {}, warnings = [], bytes = false }: ChromiumScript = {}) {
  const events: string[] = [];
  const note = (name: string, value?: unknown) => {
    events.push(value === undefined ? name : `${name} ${JSON.stringify(value)}`);
    if (failOn[name]) throw failOn[name];
  };
  const elements: Record<string, object> = { '.there': { id: 'there' } };
  const page = () => {
    const listeners: [string, Listener][] = [];
    return {
      listeners,
      on: (name: string, listener: Listener) => listeners.push([name, listener]),
      goto: async (url: string) => {
        note('goto', url);
        for (const text of warnings) listeners.forEach(([, listener]) => listener({ type: () => 'warning', text: () => text }));
      },
      waitForSelector: async (selector: string, options: unknown) => note('waitForSelector', [selector, options]),
      evaluate: (fn: (argument: unknown) => unknown, argument: unknown) => inPage(globals, async () => (note('evaluate'), fn(argument))),
      setContent: async (html: string) => note('setContent', html),
      click: async (selector: string) => note('click', selector),
      hover: async (selector: string) => note('hover', selector),
      fill: async (selector: string, text: string) => note('fill', [selector, text]),
      keyboard: { press: async (key: string) => note('press', key) },
      waitForTimeout: async (time: number) => note('wait', time),
      locator: (selector: string) => ({
        scrollIntoViewIfNeeded: async () => note('scroll', selector),
        evaluate: (fn: (element: unknown) => unknown) => inPage(globals, async () => fn(elements[selector])),
        screenshot: async () => (note('screenshot locator', selector), bytes ? new Uint8Array([1]) : 'element picture'),
      }),
      screenshot: async (options: unknown) => (note('screenshot', options), bytes ? new Uint8Array([2]) : 'page picture'),
      close: async () => note('page close'),
    };
  };
  const pages: ReturnType<typeof page>[] = [];
  const newPage = async () => {
    const one = page();
    pages.push(one);
    return one;
  };
  // only what the adapter calls of playwright's chromium is there
  const chromium = {
    launch: async (options: { channel?: string; executablePath?: string }) => {
      note('launch', options);
      if (options.channel && !channels.includes(options.channel)) throw new Error(`no ${options.channel}`);
      return {
        newContext: async (context: unknown) => {
          note('newContext', context);
          return { newPage, close: async () => note('context close') };
        },
        newPage,
        close: async () => note('browser close'),
      };
    },
  } as unknown as BrowserType;
  return { chromium, events, pages, elements };
}

describe('launchChromium', () => {
  test('DESIGN_BROWSER is the executable launched', async () => {
    const { chromium, events } = fakeChromium();
    await launchChromium(chromium, { DESIGN_BROWSER: '/opt/x' });
    assert.deepEqual(events, ['launch {"executablePath":"/opt/x"}']);
  });

  test('else the installed Chrome, else Edge, else the browser-missing error', async () => {
    const chrome = fakeChromium();
    await launchChromium(chrome.chromium, {});
    assert.deepEqual(chrome.events, ['launch {"channel":"chrome"}']);
    const edge = fakeChromium({ channels: ['msedge'] });
    await launchChromium(edge.chromium, {});
    assert.deepEqual(edge.events, ['launch {"channel":"chrome"}', 'launch {"channel":"msedge"}']);
    await assert.rejects(launchChromium(fakeChromium({ channels: [] }).chromium, {}), { name: 'DesignError', code: 'browser-missing', message: 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser' });
  });
});

describe('the shot browser', () => {
  const request = { url: 'http://localhost:1/pages/home/', viewport: { width: 375, height: 812 }, language: 'fr', onWarning: () => {} };

  test('a page asked with no viewport opens a context with no viewport key; a null one, malformed, is passed on', async () => {
    const contextOf = async (viewport: unknown) => {
      const fake = fakeChromium({ globals: { document: { fonts: { ready: Promise.resolve() } } } });
      const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
      // `as`: design.json is not checked for this, so what it holds reaches the adapter
      await session.openPage({ ...request, viewport: viewport as typeof request.viewport | undefined });
      return fake.events[1];
    };
    assert.equal(await contextOf(undefined), 'newContext {"reducedMotion":"reduce","locale":"fr"}');
    assert.equal(await contextOf(null), 'newContext {"viewport":null,"reducedMotion":"reduce","locale":"fr"}');
  });

  test('a page is opened in its own context, waited for, and its warnings told', async () => {
    const fonts = { ready: Promise.resolve() };
    const fake = fakeChromium({ globals: { document: { fonts } } });
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    const warnings: string[] = [];
    const page = await session.openPage({ ...request, onWarning: (text) => warnings.push(text) });
    assert.deepEqual(fake.events.slice(1), [
      'newContext {"viewport":{"width":375,"height":812},"reducedMotion":"reduce","locale":"fr"}',
      'goto "http://localhost:1/pages/home/"',
      'waitForSelector ["html[data-ready=\\"true\\"]",{"timeout":10000}]',
      'evaluate',
    ]);
    // `!`: one page was opened; it listens to one event
    const [[, console]] = fake.pages[0]!.listeners as [[string, Listener]];
    console({ type: () => 'log', text: () => 'no' });
    console({ type: () => 'warning', text: () => 'careful' });
    assert.deepEqual(warnings, ['careful']);
    await page.close();
    await session.close();
    assert.deepEqual(fake.events.slice(5), ['context close', 'browser close']);
  });

  test('a page that is not ready closes its context and fails', async () => {
    const fake = fakeChromium({ failOn: { waitForSelector: new Error('timeout') } });
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    await assert.rejects(session.openPage(request), { message: 'timeout' });
    assert.equal(fake.events.at(-1), 'context close');
  });

  test('a page is given only once its fonts are loaded', async () => {
    let loaded: () => void;
    const fonts = { ready: new Promise<void>((done) => {
      loaded = done;
    }) };
    const fake = fakeChromium({ globals: { document: { fonts } } });
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    let given = false;
    const opening = session.openPage(request).then((page) => {
      given = true;
      return page;
    });
    while (!fake.events.includes('evaluate')) await new Promise((done) => setImmediate(done));
    await new Promise((done) => setImmediate(done));
    assert.equal(given, false);
    // `!`: the promise's executor, run at once, set it
    loaded!();
    await opening;
    assert.equal(given, true);
  });

  test('a page that fails to open and then fails to close gives the failure of the opening first', async () => {
    const fake = fakeChromium({ failOn: { goto: new Error('refused'), 'context close': new Error('cannot close') } });
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    await assert.rejects(session.openPage(request), (error) => error instanceof AggregateError && error.errors[0].message === 'refused' && error.errors[1].message === 'cannot close');
  });

  test('each step of a scenario', async () => {
    const measured: string[] = [];
    const window = { designMeasure: (selector: string) => measured.push(selector) };
    const fake = fakeChromium({ globals: { window, document: { fonts: { ready: null } } } });
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    const page = await session.openPage(request);
    fake.events.length = 0;
    for (const [kind, value] of [['click', '.a'], ['hover', '.b'], ['measure', '.c'], ['fill', ['.d', 'text']], ['press', 'Tab'], ['scroll', '.e'], ['wait', 20]] as const) await page.perform(kind, value);
    assert.deepEqual(fake.events, ['click ".a"', 'hover ".b"', 'evaluate', 'fill [".d","text"]', 'press "Tab"', 'scroll ".e"', 'wait 20']);
    assert.deepEqual(measured, ['.c']);
    // a page with no overlay to pin does nothing
    await inPage({ window: {} }, () => page.perform('measure', '.z'));
  });

  test('focus, overflow and the picture', async () => {
    const element = {};
    const document: { activeElement: object | null; documentElement: object; fonts: object } = { activeElement: null, documentElement: { scrollWidth: 500 }, fonts: { ready: null } };
    const fake = fakeChromium({ globals: { document, innerWidth: 375 } });
    fake.elements['.f'] = element;
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    const page = await session.openPage(request);
    assert.equal(await page.hasFocus('.f'), false);
    document.activeElement = element;
    assert.equal(await page.hasFocus('.f'), true);
    assert.equal(await page.overflow(), 125);
    assert.equal(await page.screenshot({ fullPage: false }), 'page picture');
    assert.equal(fake.events.at(-1), 'screenshot {"fullPage":false,"animations":"disabled"}');
  });

  test('an SVG image is drawn alone, at its size and pixel ratio, its context closed even on a failure', async () => {
    const fake = fakeChromium();
    const session = await new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }).launch();
    assert.equal(await session.renderSvg({ svg: '<svg/>', width: 4, height: 3, scale: 2 }), 'element picture');
    assert.deepEqual(fake.events.slice(1), [
      'newContext {"viewport":{"width":4,"height":3},"deviceScaleFactor":2}',
      'setContent "<!doctype html><html><body style=\\"margin:0\\"><svg/></body></html>"',
      'screenshot locator "body > svg"',
      'context close',
    ]);
    const broken = fakeChromium({ failOn: { setContent: new Error('bad') } });
    const other = await new PlaywrightShotBrowser({ chromium: broken.chromium, environment: {} }).launch();
    await assert.rejects(other.renderSvg({ svg: '<svg/>', width: 4, height: 3, scale: 2 }), { message: 'bad' });
    assert.equal(broken.events.at(-1), 'context close');
  });
});

// a fake anchor: the fakes read only its `id`
type NamedAnchor = Anchor & { id: string };

describe('the anchor browser', () => {
  test('a page answers about the element of an anchor and the anchor of a selector', async () => {
    const element = { textContent: `  Add \n  an ${'x'.repeat(130)}`, getClientRects: () => [1] };
    const hidden = { textContent: 'gone', getClientRects: () => [] };
    const found = { selector: '.css' };
    const document = { querySelector: (css: string) => (css === '.css' ? found : null) };
    const fake = fakeChromium({ globals: { document, fakeElementOf: (anchor: { id: 'one' | 'two' }) => ({ one: element, two: hidden }[anchor.id] ?? null) } });
    const session = await new PlaywrightAnchorBrowser({ chromium: fake.chromium, environment: {} }).launch();
    const page = await session.openPage('http://localhost:1/x');
    assert.deepEqual(fake.events.slice(1), ['goto "http://localhost:1/x"', 'waitForSelector ["html[data-ready=\\"true\\"]",{"state":"attached","timeout":15000}]']);
    assert.deepEqual(await page.elementAt({ id: 'one' } as NamedAnchor), { text: `Add an ${'x'.repeat(113)}`, visible: true });
    assert.deepEqual(await page.elementAt({ id: 'two' } as NamedAnchor), { text: 'gone', visible: false });
    assert.equal(await page.elementAt({ id: 'none' } as NamedAnchor), null);
    assert.deepEqual(await page.anchorOf('.css'), { selector: '.css' });
    assert.equal(await page.anchorOf('.nothing'), null);
    await page.close();
    await session.close();
    assert.deepEqual(fake.events.slice(-2), ['page close', 'browser close']);
  });

  test('a page that is not ready is closed and fails', async () => {
    const fake = fakeChromium({ failOn: { goto: new Error('refused') } });
    const session = await new PlaywrightAnchorBrowser({ chromium: fake.chromium, environment: {} }).launch();
    await assert.rejects(session.openPage('http://localhost:1/x'), { message: 'refused' });
    assert.equal(fake.events.at(-1), 'page close');
  });
});

// The browser ports and the checker port: the same cases on the fake of the app layer and on the adapter (CR-16)
describe('the ShotBrowser port', () => {
  const request = { url: 'http://localhost:1/x', viewport: { width: 1, height: 1 }, language: 'en' };
  const globals = () => ({ document: { fonts: { ready: null }, activeElement: null, documentElement: { scrollWidth: 0 } }, innerWidth: 1 });
  type Opening = ShownPage & { openError?: Error; warnings?: string[] };
  type Made = { browser: ShotBrowser; fake?: ReturnType<typeof fakeChromium>; openFails?: () => Error | undefined };
  const kinds: [string, (open: Opening) => Made][] = [
    ['the fake', (open) => ({ browser: new FakeShotBrowser([], { pages: { [request.url]: open } }), openFails: () => open.openError })],
    ['the adapter', ({ openError, warnings }) => {
      const fake = fakeChromium({ globals: globals(), warnings, bytes: true, failOn: openError ? { goto: openError } : {} });
      return { browser: new PlaywrightShotBrowser({ chromium: fake.chromium, environment: {} }), fake };
    }],
  ];
  for (const [name, make] of kinds) {
    test(`${name}: a page opens with its warnings told, does its steps, gives its picture, closes; an SVG is drawn`, async () => {
      const { browser } = make({ warnings: ['careful'] });
      const session = await browser.launch();
      const told: string[] = [];
      const page = await session.openPage({ ...request, onWarning: (text) => told.push(text) });
      assert.deepEqual(told, ['careful']);
      await page.perform('click', '.a');
      assert.equal(typeof (await page.hasFocus('.a')), 'boolean');
      assert.equal(typeof (await page.overflow()), 'number');
      assert.equal((await page.screenshot({ fullPage: true })) instanceof Uint8Array, true);
      await page.close();
      assert.equal((await session.renderSvg({ svg: '<svg/>', width: 1, height: 1, scale: 1 })) instanceof Uint8Array, true);
      await session.close();
    });

    test(`${name}: a page that cannot be opened rejects, and the browser still closes`, async () => {
      const { browser, fake } = make({ openError: new Error('refused') });
      const session = await browser.launch();
      await assert.rejects(session.openPage({ ...request, onWarning: () => {} }), { message: 'refused' });
      // the adapter leaves no context open behind the failure
      if (fake) assert.equal(fake.events.at(-1), 'context close');
      await session.close();
    });
  }
});

describe('the AnchorBrowser port', () => {
  const url = 'http://localhost:1/x';
  const found = { text: 'Hi', visible: true };
  const anchor = { selector: '.a' } as Anchor;
  const kinds: [string, () => AnchorBrowser][] = [
    ['the fake', () => new FakeAnchorBrowser([], { pages: { [url]: { elements: { a: found }, anchors: { '.a': anchor } } } })],
    ['the adapter', () => {
      const element = { textContent: 'Hi', getClientRects: () => [1], selector: '.a' };
      const fake = fakeChromium({ globals: { document: { querySelector: (css: string) => (css === '.a' ? element : null) }, fakeElementOf: ({ id }: { id: string }) => (id === 'a' ? element : null) } });
      return new PlaywrightAnchorBrowser({ chromium: fake.chromium, environment: {} });
    }],
  ];
  for (const [name, make] of kinds) {
    test(`${name}: a page answers about an element and an anchor, or null`, async () => {
      const session = await make().launch();
      const page = await session.openPage(url);
      assert.deepEqual([await page.elementAt({ id: 'a' } as NamedAnchor), await page.elementAt({ id: 'no' } as NamedAnchor)], [found, null]);
      assert.deepEqual([await page.anchorOf('.a'), await page.anchorOf('.no')], [anchor, null]);
      await page.close();
      await session.close();
    });
  }
});

describe('the DesignChecker port', () => {
  const kinds: [string, (result: CheckOutcome) => DesignChecker][] = [
    ['the fake', (result) => new FakeDesignChecker(result)],
    // a runner that answers only what the checker reads: no stderr
    ['the adapter', ({ passed, output }) => new ProcessDesignChecker({ runner: { run: async () => ({ status: passed ? 0 : 1, stdout: output }) as ProcessResult }, script: '/check.mjs' })],
  ];
  for (const [name, make] of kinds) {
    test(`${name}: run gives the verdict and what was printed, of a success and of a failure`, async () => {
      for (const result of [{ passed: true, output: 'OK\n' }, { passed: false, output: 'error: x\n' }]) assert.deepEqual(await make(result).run(), result);
    });
  }
});

describe('the Screenshots port', () => {
  const picture = new Uint8Array([1, 2, 3]);
  const REFUSED = ['/a.png', 'ui//a.png', './a.png', '../a.png', 'ui/../a.png', 'ui\\a.png'];
  const kinds: [string, () => { pictures: Screenshots; read: () => number[]; cleanup: () => void }][] = [
    ['the fake', () => {
      const files = new MemoryDesignFiles({ 'ui/keep': '' });
      const pictures = new MemoryScreenshots(files);
      // `!`: the case just wrote it
      return { pictures, read: () => [...pictures.pictures.get('ui/a.png')!], cleanup: () => {} };
    }],
    ['the adapter', () => {
      const root = mkdtempSync(join(tmpdir(), 'dezaign-shots-'));
      mkdirSync(join(root, 'ui'));
      return { pictures: new FsScreenshots(root), read: () => [...readFileSync(join(root, 'ui', 'a.png'))], cleanup: () => rmSync(root, { recursive: true, force: true }) };
    }],
  ];
  for (const [name, make] of kinds) {
    test(`${name}: writes into a folder that exists, refuses a path out of the grammar, rejects a missing folder`, async () => {
      const made = make();
      try {
        await made.pictures.write('ui/a.png', picture);
        assert.deepEqual(made.read(), [1, 2, 3]);
        for (const path of REFUSED) await assert.rejects(made.pictures.write(path, picture), { message: `Path not allowed: ${path}` });
        await assert.rejects(made.pictures.write('nope/a.png', picture), /ENOENT/);
      } finally {
        made.cleanup();
      }
    });
  }

  test('the adapter writes nothing outside its root', async () => {
    const base = mkdtempSync(join(tmpdir(), 'dezaign-shots-'));
    mkdirSync(join(base, 'root'));
    try {
      await assert.rejects(new FsScreenshots(join(base, 'root')).write('../out.png', picture), { message: 'Path not allowed: ../out.png' });
      assert.equal(existsSync(join(base, 'out.png')), false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('the PreviewServer port', () => {
  // `end` gives the response back, an `Answer` gives nothing: what is returned is not read
  const answer = (async (_request: unknown, response: ServerResponse) => response.end('hello')) as unknown as Answer;
  for (const [name, server] of [['the fake', new FakePreviewServer([])], ['the adapter', new HttpPreviewServer(() => ({ answer, close: async () => {} }))]] satisfies [string, PreviewServer][]) {
    test(`${name}: start gives an origin with no final slash, stop resolves`, async () => {
      const preview = await server.start();
      assert.match(preview.url, /^http:\/\/localhost:\d+$/);
      await preview.stop();
    });
  }

  test('stop does not wait for a request whose answer never ends', { timeout: 5000 }, async (context) => {
    // should stop() wait after all, the request is dropped when the test times out, so that the process ends
    const client = new AbortController();
    context.after(() => client.abort());
    let asked: () => void;
    const arrived = new Promise<void>((done) => {
      asked = done;
    });
    const preview = await new HttpPreviewServer(() => ({ answer: async () => asked(), close: async () => {} })).start();
    const failed = assert.rejects(fetch(preview.url, { signal: client.signal }), { message: 'fetch failed' });
    await arrived;
    await preview.stop();
    await failed;
  });

  test('the adapter serves its answer on a free port, two at once, until stopped', async () => {
    const one = await new HttpPreviewServer(() => ({ answer, close: async () => {} })).start();
    const two = await new HttpPreviewServer(() => ({ answer, close: async () => {} })).start();
    try {
      assert.notEqual(one.url, two.url);
      assert.equal(await (await fetch(one.url)).text(), 'hello');
    } finally {
      await one.stop();
      await two.stop();
    }
    await assert.rejects(fetch(one.url), { message: 'fetch failed' });
  });
});

test('the design checker runs the script with node and gives its verdict and what it printed', async () => {
  const calls: [string, string[]][] = [];
  const answers = [{ status: 0, stdout: 'Design check: OK\n' }, { status: 1, stdout: 'error: x\n' }, { status: null, stdout: '' }];
  // the answers hold only what the checker reads: no stderr
  const runner: ProcessRunner = { run: async (command, args) => (calls.push([command, args]), answers.shift() as ProcessResult) };
  const checker = new ProcessDesignChecker({ runner, script: '/check.mjs' });
  assert.deepEqual(await checker.run(), { passed: true, output: 'Design check: OK\n' });
  assert.deepEqual(await checker.run(), { passed: false, output: 'error: x\n' });
  assert.deepEqual(await checker.run(), { passed: false, output: '' });
  assert.deepEqual(calls[0], [process.execPath, ['/check.mjs']]);
});

test('the fingerprint is the SHA-1 of a text or of bytes', () => {
  assert.equal(sha1Fingerprint.sha1('abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(sha1Fingerprint.sha1(new Uint8Array([97, 98, 99])), 'a9993e364706816aba3e25717850c26c9cd0d89d');
});
