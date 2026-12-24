// The characterization tests of the toolkit's screens (DT-19b, P0): one browser, one copy of a design and one server per
// test file, and each screen opened with what it asks, what goes wrong, and the tools to hold or refuse an answer.
//
// A file:
//   describe('the preferences screen', () => {
//     const world = useScreens(prepareDesign);            // before(), after(), afterEach(): call it once, inside describe
//     test('…', async (t) => {
//       if (!world.browser) return skipWithoutBrowser(t);  // always the first line of a test
//       const { page, requests, problems } = await openScreen(world, '/preferences/?lang=en');
//       await page.locator('…').waitFor();                 // openScreen waits for "load" only, not for the screen to be drawn
//       assert.deepEqual(requests, [get('/lib/i18n/en.json'), get('/design.json')]);
//       assert.deepEqual(problems, []);                    // every test asserts the exact list
//     });
//   });
//
// world: { browser, context (1280 x 720, locale en-US, shared by the file), dir (the copy of the design), toolkit }, filled
// by before(). Without `prepare` the design is the example one. After each test every page is closed and localStorage is
// emptied (sessionStorage goes with its tab); the design is NOT reset: call resetDesign(world) after a test that writes.
//
// openScreen(world, path, before?): a new page at `path`. `before(page)` runs before the page loads: page.route (or the
// helpers below) and pauseClock. It gives:
//   requests  the data requests of the main frame on the toolkit's origin, in order, as { method, path, body }:
//             /design.json, /__…, *.json, and /tokens/*.css read by script. path has its query; body is the JSON sent
//             (the text when it is not JSON, null when none). Modules, styles and frames are left out. The array is live:
//             `requests.length = 0` starts again. Requests sent together (Promise.all) are compared with sorted().
//             get(path) and sent(method, path, body) write the expected ones; writes(requests) keeps what is not a GET.
//   problems  live too, in the order they happen:
//               'pageerror: <message>'                  an error or a rejection nobody caught
//               'console: <text>'                       console.error
//               'failed: <METHOD> <path> <reason>'      a request that got no answer (net::ERR_ABORTED is ignored)
//               'status: <code> <METHOD> <path>'        an answer of 400 or more from the toolkit
//             (Chrome's own "Failed to load resource" console line is left out: the last two lines say it.)
//
// Hold or replace an answer, by the exact pathname (the query does not count), in `before` or at any later moment.
// Options: { method } limits it to that method, { times } to the first n matching requests; the others pass.
//   const held = await holdAnswer(page, '/__comments');   await held.asked;  …  held.release();   // then the server answers
//   await refuse(page, '/__spaces', { method: 'POST' });  // 400 'refused' (status, body to change them)
//   await unreachable(page, '/__spaces');                 // route.abort(): fetch rejects
//   await unreadable(page, '/design.json');               // 200, a body that is not JSON
//   For anything else: page.route(atPath('/x'), handler), with route.fallback() for what passes.
//
// pauseClock(page): the page's clock is stopped, so that a toast (4 s) or a debounce waits; page.clock.runFor(ms) advances
// it. Call it in `before`, or once the screen is drawn. It stops the clock of the whole context: it runs again after the test.
//
// storageOf(page): everything in localStorage, as an object. seedStorage(world, values): sets keys before a screen is
// opened (not an init script: a reload keeps what the screen wrote).
//
// Waiting, never with a sleep:
//   await waitForPageError(page, problems);   // returns at once if problems holds a 'pageerror: ', else waits for the next
//   await settled(page);                      // nothing more is coming: no request in flight and none started across a
//                                             // round trip of the page (its marker is not in requests nor problems). Held
//                                             // answers (holdAnswer) do not count. A timer of the page is not waited for.
//                                             // Only for a page opened by openScreen.
//
// toastTexts(page): the whole text of each .tk-toast (its buttons included); toastMessages(page): each .tk-toast__message.
// readDesignFile(world, path): the text of a file of the design's copy (readDesignFile(world, 'design.json')).
// changeDesign(page, (design) => …): the page is served /design.json as the server gives it, changed (in `before`, or before
// a reload). The file is not written.
// markupOf(page, selector, without?): the drawn elements as indented lines, to compare with a literal (no style, no size).
//
// prepareDesign(dir): the example design, plus
//   spaces      client (title Client), client/web (Client web, platform web), each with tokens/tokens.css, a component and
//               a spec: client has the component badge <ds-badge>, client/web the component chip <ds-chip> and the page
//               welcome
//   theme       night
//   pages       home, settings (shared, from the example), orders (folder flows; states default, empty, confirm; confirm is
//               a dialog opened over the page by [data-overlay]), welcome (space client/web)
//   comments    C-001 open (home, home.title), C-002 resolved (home, home.list.count), C-003 done (settings,
//               settings.title), C-004 open and lost (orders, state empty)
//   wireframes  home, mobile/sign-in            diagrams  overview, backend/services (a zone holding api and db, one link)
//   documents   features/home (with a wireframe and a page), guides/start (links, tasks)
//   folders     pages drafts (empty) and flows, components test, wireframes mobile, diagrams backend, documents guides and
//               features, architecture docs decisions
import { after, afterEach, before } from 'node:test';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Browser, BrowserContext, Page, Request, Route } from 'playwright-core';
import type { DesignConfig } from '../../../dist/toolkit/lib/core/design-config.js';
import { launchBrowser } from './browser.mts';
import { makeDesignCopy, makeTempFolder, startToolkit, type Toolkit } from './design-fixture.mts';

export interface DataRequest { method: string; path: string; body: unknown }
export interface OpenedScreen { page: Page; requests: DataRequest[]; problems: string[] }
/** Filled by before(); browser is null when the machine has none, and the tests are then skipped. */
export interface ScreenWorld { browser: Browser | null; context: BrowserContext; dir: string; toolkit: Toolkit }
export interface AnswerOptions { method?: string; times?: number }

// -- the world of a test file

const snapshots = new WeakMap<ScreenWorld, string>();

export function useScreens(prepare?: (dir: string) => void): ScreenWorld {
  const world = {} as ScreenWorld;
  let design: ReturnType<typeof makeDesignCopy> | undefined;
  let snapshot: ReturnType<typeof makeTempFolder> | undefined;
  before(async () => {
    world.browser = await launchBrowser();
    if (!world.browser) return;
    world.context = await world.browser.newContext({ locale: 'en-US' });
    design = makeDesignCopy();
    world.dir = design.dir;
    prepare?.(world.dir);
    snapshot = makeTempFolder();
    cpSync(world.dir, snapshot.dir, { recursive: true });
    snapshots.set(world, snapshot.dir);
    world.toolkit = await startToolkit(world.dir);
  });
  afterEach(async () => {
    if (!world.browser) return;
    await Promise.all(world.context.pages().map((page) => page.close()));
    // the clock is the context's, not the page's: left stopped, no timer of the next tests would ever end
    if (stopped.delete(world.context)) await world.context.clock.resume();
    const page = await world.context.newPage();
    await page.goto(`${originOf(world)}/lib/favicon.svg`);
    await page.evaluate(() => localStorage.clear());
    await page.close();
  });
  after(async () => {
    const closed = await Promise.allSettled([world.browser?.close(), world.toolkit?.stop()]);
    // the copy goes once its server is stopped
    design?.cleanup();
    snapshot?.cleanup();
    const failed = closed.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  });
  return world;
}

/** Puts the design back as prepared (the server reads its files at each request). */
export function resetDesign(world: ScreenWorld): void {
  rmSync(world.dir, { recursive: true, force: true, maxRetries: 5 });
  cpSync(snapshots.get(world)!, world.dir, { recursive: true });
}

/** `http://127.0.0.1:<port>` of the file's server. */
export const originOf = (world: ScreenWorld): string => `http://${world.toolkit.host}`;

// -- a screen, what it asks and what goes wrong

export async function openScreen(world: ScreenWorld, path: string, prepare?: (page: Page) => Promise<unknown>): Promise<OpenedScreen> {
  const page = await world.context.newPage();
  const origin = originOf(world);
  const requests: DataRequest[] = [];
  const problems: string[] = [];
  const own = (url: string) => new URL(url).origin === origin;
  const pathOf = (url: string) => (own(url) ? url.slice(origin.length) : url);
  track(page);
  page.on('request', (request) => {
    if (own(request.url()) && request.frame() === page.mainFrame() && isData(request)) requests.push({ method: request.method(), path: pathOf(request.url()), body: bodyOf(request) });
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    if (message.text().startsWith('Failed to load resource') && url && own(url)) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? '';
    if (reason !== 'net::ERR_ABORTED') problems.push(`failed: ${request.method()} ${pathOf(request.url())} ${reason}`);
  });
  page.on('response', (response) => {
    if (own(response.url()) && response.status() >= 400) problems.push(`status: ${response.status()} ${response.request().method()} ${pathOf(response.url())}`);
  });
  await prepare?.(page);
  await page.goto(`${origin}${path}`);
  return { page, requests, problems };
}

// -- waiting

const MARKER = '/lib/favicon.svg?settled';
interface Traffic { inflight: Set<Request>; started: number }
const traffic = new WeakMap<Page, Traffic>();
const heldRequests = new WeakSet<Request>();

function track(page: Page) {
  const seen: Traffic = { inflight: new Set(), started: 0 };
  traffic.set(page, seen);
  page.on('request', (request) => {
    if (request.url().endsWith(MARKER)) return;
    seen.inflight.add(request);
    seen.started += 1;
  });
  // an answer, not the end of its body: a body nobody reads never gives 'requestfinished'
  page.on('response', (response) => seen.inflight.delete(response.request()));
  page.on('requestfailed', (request) => seen.inflight.delete(request));
}

export async function settled(page: Page): Promise<void> {
  const seen = traffic.get(page);
  if (!seen) throw new Error('settled: only for a page opened by openScreen');
  const busy = () => [...seen.inflight].some((request) => !heldRequests.has(request));
  await page.waitForLoadState('load');
  // twice in a row: the second round trip leaves the body of the last answer the time to be read and acted on
  for (let quiet = 0; quiet < 2; ) {
    const before = seen.started;
    await page.evaluate((marker) => fetch(marker, { cache: 'no-store' }).then((response) => response.text()), MARKER);
    if (!busy()) {
      quiet = seen.started === before ? quiet + 1 : 0;
      continue;
    }
    quiet = 0;
    // nothing is awaited between the look above and these listeners: the end of a request cannot be missed
    const ended = new AbortController();
    await new Promise<void>((done) => {
      const end = () => {
        if (ended.signal.aborted) return;
        ended.abort();
        page.off('response', end).off('requestfailed', end);
        done();
      };
      page.on('response', end).on('requestfailed', end);
    });
  }
}

export async function waitForPageError(page: Page, problems: string[]): Promise<void> {
  if (problems.some((problem) => problem.startsWith('pageerror: '))) return;
  await page.waitForEvent('pageerror');
}

function isData(request: Request) {
  const { pathname } = new URL(request.url());
  if (pathname === '/design.json' || pathname.startsWith('/__') || pathname.endsWith('.json')) return true;
  // a <link> loads the same stylesheet: only what a script reads counts
  return pathname.includes('/tokens/') && pathname.endsWith('.css') && request.resourceType() === 'fetch';
}

function bodyOf(request: Request): unknown {
  const text = request.postData();
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** An expected read. */
export const get = (path: string): DataRequest => ({ method: 'GET', path, body: null });
/** An expected write. */
export const sent = (method: string, path: string, body: unknown = null): DataRequest => ({ method, path, body });
/** The requests that are not reads. */
export const writes = (requests: DataRequest[]): DataRequest[] => requests.filter((request) => request.method !== 'GET');
/** A copy in a fixed order, for requests sent together. */
export const sorted = (requests: DataRequest[]): DataRequest[] => requests.toSorted((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));

// -- the answers

/** For page.route: the toolkit's address with that pathname, whatever its query. */
export const atPath = (path: string) => (url: URL): boolean => url.pathname === path;

async function onAnswer(page: Page, path: string, { method, times = Infinity }: AnswerOptions, handle: (route: Route) => Promise<void>) {
  let handled = 0;
  await page.route(atPath(path), (route) => {
    if ((method && route.request().method() !== method) || handled >= times) return route.fallback();
    handled += 1;
    return handle(route);
  });
}

/** Holds the answers until release(); `asked` is the first request held. */
export async function holdAnswer(page: Page, path: string, options: AnswerOptions = {}): Promise<{ asked: Promise<Request>; release: () => void }> {
  const gate = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<Request>();
  await onAnswer(page, path, options, async (route) => {
    heldRequests.add(route.request());
    asked.resolve(route.request());
    await gate.promise;
    heldRequests.delete(route.request());
    await route.fallback();
  });
  return { asked: asked.promise, release: () => gate.resolve() };
}

export async function refuse(page: Page, path: string, { status = 400, body = 'refused', ...options }: AnswerOptions & { status?: number; body?: string } = {}): Promise<void> {
  await onAnswer(page, path, options, (route) => route.fulfill({ status, contentType: 'text/plain; charset=utf-8', body }));
}

export async function unreachable(page: Page, path: string, options: AnswerOptions = {}): Promise<void> {
  await onAnswer(page, path, options, (route) => route.abort());
}

export async function unreadable(page: Page, path: string, options: AnswerOptions = {}): Promise<void> {
  await onAnswer(page, path, options, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'not json' }));
}

/** The page gets /design.json as the server answers it, changed by `change`. */
export async function changeDesign(page: Page, change: (design: DesignConfig) => void): Promise<void> {
  await page.route(atPath('/design.json'), async (route) => {
    const design = (await (await route.fetch()).json()) as DesignConfig;
    change(design);
    await route.fulfill({ json: design });
  });
}

export const readDesignFile = (world: ScreenWorld, path: string): string => readFileSync(join(world.dir, path), 'utf8');

// -- the page

export const toastTexts = (page: Page): Promise<string[]> => page.locator('.tk-toast').allTextContents();
export const toastMessages = (page: Page): Promise<string[]> => page.locator('.tk-toast__message').allTextContents();

const stopped = new WeakSet<BrowserContext>();

export async function pauseClock(page: Page): Promise<void> {
  stopped.add(page.context());
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
}

export const storageOf = (page: Page): Promise<Record<string, string>> => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

export async function seedStorage(world: ScreenWorld, values: Record<string, string>): Promise<void> {
  const page = await world.context.newPage();
  await page.goto(`${originOf(world)}/lib/favicon.svg`);
  await page.evaluate((entries) => entries.forEach(([key, value]) => localStorage.setItem(key, value)), Object.entries(values));
  await page.close();
}

// -- the markup

/**
 * What is drawn under `selector`, one line per element or text, indented by depth: tag, classes, the other attributes in
 * alphabetical order, text. Left out: `style` and the attributes of `without`; an svg is one line with a short hash of its
 * drawing. No computed style and no size: the same literal on every machine.
 */
export function markupOf(page: Page, selector: string, without: string[] = []): Promise<string> {
  return page.locator(selector).first().evaluate((root, skipped) => {
    const hash = (text: string) => [...text].reduce((sum, char) => (Math.imul(sum, 31) + char.charCodeAt(0)) >>> 0, 7).toString(36);
    const lines: string[] = [];
    const walk = (node: Node, depth: number) => {
      const indent = '  '.repeat(depth);
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent!.replace(/\s+/g, ' ').trim();
        if (text) lines.push(`${indent}"${text}"`);
        return;
      }
      if (!(node instanceof Element)) return;
      const classes = [...node.classList].map((name) => `.${name}`).join('');
      if (node.tagName.toLowerCase() === 'svg') return void lines.push(`${indent}svg${classes} #${hash(node.innerHTML)}`);
      const attributes = [...node.attributes]
        .filter(({ name }) => name !== 'class' && name !== 'style' && !skipped.includes(name))
        .map(({ name, value }) => (value ? `[${name}=${value}]` : `[${name}]`))
        .sort();
      lines.push(`${indent}${node.tagName.toLowerCase()}${classes}${attributes.join('')}`);
      node.childNodes.forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    return lines.join('\n');
  }, without);
}

// -- the design

export function prepareDesign(dir: string): void {
  const write = (path: string, content: string | object) => {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  };
  const read = (path: string) => readFileSync(join(dir, path), 'utf8');

  const design = JSON.parse(read('design.json')) as { pages: object[]; components: object[]; folders?: object };
  const entry = (id: string, more: object = {}) => ({ id, status: 'draft', validatedOn: null, ...more });
  write('design.json', {
    ...design,
    spaces: [{ id: 'client', title: 'Client' }, { id: 'client/web', title: 'Client web', platform: 'web' }],
    themes: [{ id: 'night', title: 'Night' }],
    pages: [...design.pages, entry('orders', { title: 'Orders', folder: 'flows' }), entry('welcome', { title: 'Welcome', space: 'client/web' })],
    components: [...design.components, entry('badge', { space: 'client' }), entry('chip', { space: 'client/web' })],
    folders: { ...design.folders, pages: ['drafts'] },
  });

  // the spaces: tokens (one shared value changed, one token added), a component and a spec each
  for (const [space, component, color] of [['client', 'badge', '#0a7d4f'], ['client/web', 'chip', '#8a2be2']] as const) {
    const ui = `ui/${space}`;
    write(`${ui}/tokens/tokens.css`, `:root {\n  /* Colors */\n  --color-accent: ${color};\n  --color-${component}: ${color};\n}\n`);
    write(`${ui}/components/index.js`, `import './${component}/${component}.js';\n`);
    write(`${ui}/components/components.css`, `@import url('/${space}/components/${component}/${component}.css');\n`);
    write(`${ui}/components/${component}/${component}.js`, `import { defineComponent } from '/lib/component.js';\n\ndefineComponent('ds-${component}', ({ attrs }) => \`<span class="${component}" data-i18n="\${attrs.label}"></span>\`);\n`);
    write(`${ui}/components/${component}/${component}.css`, `.${component} {\n  color: var(--color-${component});\n}\n`);
    write(`${ui}/components/${component}/${component}.md`, `# ${component}\n`);
    write(`${ui}/components/${component}/screens.json`, [{ name: 'variants', url: 'demo.html', viewports: ['desktop'] }]);
    write(`${ui}/components/${component}/demo.html`, read('ui/components/button/demo.html').replaceAll('button</', `${component}</`).replace('Component: button', `Component: ${component}`)
      .replace(/<section[\s\S]*<\/section>/, `<section class="demo__row" aria-label="Variants">\n        <ds-${component} label="common.save"></ds-${component}>\n      </section>`));
    write(`${ui}/spec/index.html`, read('ui/spec/index.html'));
    write(`${ui}/spec/screens.json`, read('ui/spec/screens.json'));
  }

  const html = (title: string, states: string, body: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="${states}">
${body}
  </body>
</html>
`;
  write('ui/pages/orders/index.html', html('Page: orders', 'default empty confirm', `    <main>
      <!-- [orders.header] -->
      <h1 data-i18n="orders.title"></h1>
      <p data-show-in="empty" data-i18n="orders.empty"></p>
      <button type="button" data-overlay="/pages/orders/?state=confirm" data-i18n="orders.cancel"></button>
      <button type="button" data-goto="empty" data-i18n="orders.clear"></button>
    </main>
    <div class="dialog-backdrop" data-show-in="confirm">
      <div class="dialog" role="dialog">
        <div class="dialog__header"><h2 data-i18n="orders.confirm"></h2><button type="button" data-close>×</button></div>
        <button type="button" data-i18n="common.cancel"></button>
      </div>
    </div>`));
  write('ui/pages/orders/page.md', '# Orders\n');
  write('ui/pages/orders/screens.json', [{ name: 'default', state: 'default' }, { name: 'empty', state: 'empty' }, { name: 'confirm', state: 'confirm' }]);
  write('ui/client/web/pages/welcome/index.html', html('Page: welcome', 'default', `    <main>
      <h1 data-i18n="welcome.title"></h1>
      <ds-badge label="common.save"></ds-badge>
      <ds-chip label="common.cancel"></ds-chip>
      <ds-button variant="primary" label="common.save"></ds-button>
    </main>`));
  write('ui/client/web/pages/welcome/page.md', '# Welcome\n');
  write('ui/client/web/pages/welcome/screens.json', [{ name: 'default', state: 'default' }]);

  for (const [language, texts] of Object.entries({
    en: { 'orders.title': 'Orders', 'orders.empty': 'No order yet', 'orders.cancel': 'Cancel an order', 'orders.clear': 'Clear', 'orders.confirm': 'Cancel this order?', 'welcome.title': 'Welcome' },
    fr: { 'orders.title': 'Commandes', 'orders.empty': 'Aucune commande', 'orders.cancel': 'Annuler une commande', 'orders.clear': 'Vider', 'orders.confirm': 'Annuler cette commande ?', 'welcome.title': 'Bienvenue' },
  })) write(`ui/i18n/${language}.json`, { ...(JSON.parse(read(`ui/i18n/${language}.json`)) as object), ...texts });

  write('ui/tokens/themes/night.css', ":root[data-theme='night'] {\n  --color-text: #ffffff;\n  --color-surface: #000000;\n}\n");

  const comment = (id: string, status: 'open' | 'resolved' | 'done', page: string, i18n: string, body: string, { state = 'default', selector = '', text = '', tag = 'h1' } = {}) => ({
    id, status, page, state, lang: 'en',
    anchor: { selector, marker: '', component: '', i18n, text, tag },
    body, createdOn: '2026-12-01',
    history: [{ on: '2026-12-01', by: 'Your name', status: 'open', note: '' }, ...(status === 'open' ? [] : [{ on: '2026-12-02', by: 'agent', status: 'resolved', note: 'Done.' }]), ...(status === 'done' ? [{ on: '2026-12-03', by: 'Your name', status: 'done', note: '' }] : [])],
  });
  write('comments.json', {
    comments: [
      comment('C-001', 'open', '/pages/home/', 'home.title', 'Make the title larger', { text: 'Home' }),
      comment('C-002', 'resolved', '/pages/home/', 'home.list.count', 'Show the count on the right', { text: '3 items', tag: 'p' }),
      comment('C-003', 'done', '/pages/settings/', 'settings.title', 'Rename this screen', { text: 'Settings' }),
      comment('C-004', 'open', '/pages/orders/', '', 'This sentence is gone', { state: 'empty', selector: 'body > p.gone', text: 'Gone', tag: 'p' }),
    ],
  });

  const element = (id: string, type: string, y: number, text: string) => ({ id, type, x: 16, y, w: 200, h: 40, text, note: '' });
  write('ui/wireframes/mobile/sign-in.json', { id: 'mobile/sign-in', title: 'Sign in', page: null, width: 375, height: 812, note: '', elements: [element('e1', 'heading', 120, 'Sign in'), element('e2', 'button', 200, 'Continue')], updated: '2026-12-12' });
  const node = (id: string, shape: string, x: number, y: number, w: number, h: number, label: string) => ({ id, shape, x, y, w, h, label, note: '', color: 'default' });
  write('architecture/diagrams/backend/services.json', {
    id: 'backend/services', title: 'Services', note: '', width: 800, height: 600,
    nodes: [node('n1', 'zone', 40, 40, 480, 320, 'Private network'), node('n2', 'rounded', 80, 120, 160, 80, 'API'), node('n3', 'database', 360, 120, 120, 140, 'DB')],
    links: [{ id: 'l1', from: 'n2', to: 'n3', label: 'SQL', note: '', style: 'solid', arrow: 'end' }],
    updated: '2026-12-12',
  });
  write('documents/guides/start.md', '# Start\n\nRead the [home feature](../features/home.md), then the [site](https://example.com/).\n\n- [ ] First task\n- [x] Second task\n\n## Next\n\nSome **bold** text.\n');
  write('architecture/docs/decisions/api.md', '# One API\n\nThe only entry point.\n');
}
