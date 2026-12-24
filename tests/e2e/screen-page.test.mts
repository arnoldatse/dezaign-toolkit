// A page of the design as the runtime draws it today (DT-19b, P0): what it asks, its language, theme, states, plurals and
// links, when it says it is ready, and what a screenshot (?shot=1) leaves out. The tests need Chrome or Edge (or
// DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, changeDesign, get, markupOf, openScreen, prepareDesign, refuse, resetDesign, seedStorage, unreachable, unreadable, useScreens, waitForPageError } from './helpers/screens.mts';

/** What follows the styles of the levels on the welcome page. */
const WELCOME_OTHER_SHEETS = ['/tokens/themes/night.css'];

describe('a page of the design', () => {
  const world = useScreens(prepareDesign);

  async function open(path = '/pages/home/?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('html[data-ready="true"]').waitFor();
    return opened;
  }
  const hasToolbar = (page: Page) => page.waitForFunction(() => document.querySelector('.tk-host')?.shadowRoot?.querySelector('.tk-ui')?.childElementCount);
  const title = (page: Page) => page.locator('h1').textContent();
  const theme = (page: Page) => page.locator('html').getAttribute('data-theme');

  for (const [path, reads] of [
    ['/pages/home/?lang=en', ['/design.json', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json', '/__comments']],
    ['/pages/home/?lang=fr', ['/design.json', '/__spaces', '/i18n/fr.json', '/i18n/en.json', '/lib/i18n/en.json', '/__comments']],
    ['/client/web/pages/welcome/?lang=en', ['/design.json', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json', '/__comments']],
    ['/pages/home/?lang=en&toolbar=none', ['/design.json', '/__spaces', '/i18n/en.json']],
    ['/pages/orders/?lang=en&embed=1&state=confirm', ['/design.json', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json']],
  ] as const) {
    test(`the data requests of ${path}, design.json read once`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { requests, problems } = await open(path);
      assert.deepEqual(requests, reads.map(get));
      assert.deepEqual(problems, []);
    });
  }

  test('the language: ?lang, then the one kept, else the default', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.lang': 'fr' });
    const kept = await open('/pages/orders/');
    assert.equal(await title(kept.page), 'Commandes');
    assert.equal(await kept.page.locator('html').getAttribute('lang'), 'fr');
    const asked = await open('/pages/orders/?lang=en');
    assert.equal(await title(asked.page), 'Orders');
    const unknown = await open('/pages/orders/?lang=de');
    assert.equal(await title(unknown.page), 'Orders');
    assert.equal(await unknown.page.locator('html').getAttribute('lang'), 'en');
    assert.deepEqual([...kept.problems, ...asked.problems, ...unknown.problems], []);
  });

  test('the texts of a space win over the shared ones, and a key nobody gives is shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    mkdirSync(join(world.dir, 'ui/client/i18n'), { recursive: true });
    writeFileSync(join(world.dir, 'ui/client/i18n/en.json'), '{ "welcome.title": "Welcome, client" }');
    try {
      const warnings: string[] = [];
      const { page, requests, problems } = await open('/client/web/pages/welcome/?lang=en', async (p) => {
        p.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()); });
      });
      assert.equal(await title(page), 'Welcome, client');
      assert.deepEqual(requests.map((request) => request.path), ['/design.json', '/__spaces', '/i18n/en.json', '/client/i18n/en.json', '/lib/i18n/en.json', '/__comments']);
      await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p id="missing" data-i18n="constructor"></p>'));
      await page.waitForFunction(() => document.getElementById('missing')!.textContent);
      assert.equal(await page.locator('#missing').textContent(), '⟦constructor⟧');
      assert.deepEqual(warnings, ['[design] missing text key: constructor']);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  const sheets = (page: Page) => page.locator('head link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const colors = (page: Page) => page.evaluate(() => ({
    accent: getComputedStyle(document.documentElement).getPropertyValue('--color-accent'),
    badge: getComputedStyle(document.querySelector('ds-badge .badge')!).color,
    chip: getComputedStyle(document.querySelector('ds-chip .chip')!).color,
  }));
  const LEVELS = ['/tokens/tokens.css', '/styles/base.css', '/client/tokens/tokens.css', '/client/components/components.css', '/client/web/tokens/tokens.css', '/client/web/components/components.css'];

  test('a page of a space has the styles of each level in order, the lowest winning, and its components', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/client/web/pages/welcome/?lang=en&toolbar=none');
    const hrefs = await sheets(page);
    assert.deepEqual(hrefs.slice(0, LEVELS.length), LEVELS);
    assert.deepEqual(hrefs.slice(LEVELS.length), WELCOME_OTHER_SHEETS);
    assert.deepEqual(await colors(page), { accent: '#8a2be2', badge: 'rgb(10, 125, 79)', chip: 'rgb(138, 43, 226)' });
    assert.equal(await markupOf(page, 'main'), WELCOME_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('a theme of a space is linked after the shared ones and applies', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    mkdirSync(join(world.dir, 'ui/client/web/tokens/themes'), { recursive: true });
    writeFileSync(join(world.dir, 'ui/client/web/tokens/themes/night.css'), ":root[data-theme='night'] {\n  --color-chip: #00ff00;\n}\n");
    try {
      const { page, problems } = await open('/client/web/pages/welcome/?lang=en&toolbar=none&theme=night');
      const hrefs = await sheets(page);
      const shared = hrefs.indexOf('/tokens/themes/night.css');
      assert.ok(shared >= 0);
      assert.ok(hrefs.indexOf('/client/web/tokens/themes/night.css') > shared);
      assert.equal((await colors(page)).chip, 'rgb(0, 255, 0)');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a key the language does not have is shown in the default language', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=fr&state=empty', (p) => p.route(atPath('/i18n/fr.json'), async (route) => {
      const texts = (await (await route.fetch()).json()) as Record<string, string>;
      delete texts['orders.title'];
      await route.fulfill({ json: texts });
    }));
    assert.equal(await title(page), 'Orders');
    assert.equal(await page.locator('[data-show-in="empty"]').textContent(), 'Aucune commande');
    assert.deepEqual(problems, []);
  });

  test('the listeners of the components come before those of the interactions', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en&toolbar=none', (p) => p.route(atPath('/components/index.js'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: `${await response.text()}\ndocument.addEventListener('click', () => { window.stateAtClick = document.body.dataset.state; });\n` });
    }));
    await page.locator('[data-goto="empty"]').click();
    // the component's listener ran while the state was still the one before the click
    assert.equal(await page.evaluate(() => (window as unknown as { stateAtClick: string }).stateAtClick), 'default');
    assert.equal(await page.locator('body').getAttribute('data-state'), 'empty');
    assert.deepEqual(problems, []);
  });

  test('a design.json answered 400 with a design in its body is read all the same', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/home/?lang=en&toolbar=none', (p) => p.route(atPath('/design.json'), async (route) => route.fulfill({ status: 400, contentType: 'application/json', body: await (await route.fetch()).text() })));
    assert.equal(await title(page), 'Home');
    assert.deepEqual(problems, ['status: 400 GET /design.json']);
  });

  test('a count picks the plural form, also in what is added later', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await page.locator('[data-i18n="home.list.count"]').textContent(), '3 items');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', `<p id="one" data-i18n="home.list.count" data-i18n-args='{"count":1}' data-i18n-attr="title:home.title"></p>`));
    await page.waitForFunction(() => document.getElementById('one')!.textContent);
    assert.equal(await page.locator('#one').textContent(), '1 item');
    assert.equal(await page.locator('#one').getAttribute('title'), 'Home');
    assert.deepEqual(problems, []);
  });

  test('the state: the one asked, else default, else the first; what is for other states is hidden', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const plain = await open('/pages/orders/?lang=en');
    assert.equal(await plain.page.locator('body').getAttribute('data-state'), 'default');
    assert.equal(await plain.page.locator('[data-show-in="empty"]').isHidden(), true);
    const empty = await open('/pages/orders/?lang=en&state=empty');
    assert.equal(await empty.page.locator('[data-show-in="empty"]').isVisible(), true);
    const first = await open('/pages/orders/?lang=en', async (p) => { await p.route(atPath('/pages/orders/'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace('data-states="default empty confirm"', 'data-states="empty confirm"') });
    }); });
    assert.equal(await first.page.locator('body').getAttribute('data-state'), 'empty');
    assert.deepEqual([...plain.problems, ...empty.problems, ...first.problems], []);
  });

  test('internal links keep the language', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/home/?lang=fr&state=empty');
    assert.equal(await page.locator('ds-app-shell a.app-shell__link').first().getAttribute('href'), '/pages/home/?lang=fr');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div><a id="added" href="/pages/settings/?state=x#part">s</a><a id="outside" href="https://example.com/">o</a></div>'));
    await page.waitForFunction(() => document.getElementById('added')!.getAttribute('href')!.includes('lang='));
    assert.equal(await page.locator('#added').getAttribute('href'), '/pages/settings/?state=x&lang=fr#part');
    assert.equal(await page.locator('#outside').getAttribute('href'), 'https://example.com/');
    assert.deepEqual(problems, []);
  });

  test('the theme: ?theme, then the one kept, else the application’s; a screenshot takes the application’s', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const none = await open();
    assert.equal(await theme(none.page), null);
    assert.equal(await none.page.locator('link[href="/tokens/themes/night.css"]').count(), 1);
    const asked = await open('/pages/home/?lang=en&theme=night');
    assert.equal(await theme(asked.page), 'night');
    await seedStorage(world, { 'design.theme': 'night' });
    const kept = await open();
    assert.equal(await theme(kept.page), 'night');
    const shot = await open('/pages/home/?lang=en&theme=night&shot=1');
    assert.equal(await theme(shot.page), null);
    const unknown = await open('/pages/home/?lang=en&theme=nope');
    assert.equal(await theme(unknown.page), null);
    const own = await open('/pages/home/?lang=en&shot=1', async (p) => { await changeDesign(p, (design) => (design.theme = 'night')); });
    assert.equal(await theme(own.page), 'night');
    assert.deepEqual([none, asked, kept, shot, unknown, own].flatMap((opened) => opened.problems), []);
  });

  test('ready is not said while a promise of designPending is not kept', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/pages/home/?lang=en', async (p) => { await p.addInitScript(() => {
      (window as any).designPending = [new Promise((resolve) => ((window as any).keep = resolve))];
    }); });
    await hasToolbar(page);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('html').getAttribute('data-ready'), null);
    await page.evaluate(() => (window as any).keep());
    await page.locator('html[data-ready="true"]').waitFor();
    assert.deepEqual(problems, []);
  });

  test('a page has one toolkit host; a screenshot has none, no toolkit texts and no toolkit language', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const plain = await open();
    assert.equal(await plain.page.locator('.tk-host').count(), 1);
    assert.equal(await plain.page.locator('html').getAttribute('data-toolkit-lang'), 'en');
    const shot = await open('/pages/home/?lang=en&shot=1');
    assert.equal(await shot.page.locator('.tk-host').count(), 0);
    assert.equal(await shot.page.locator('html').getAttribute('data-toolkit-lang'), null);
    assert.equal(await shot.page.locator('body').getAttribute('data-shot'), 'true');
    assert.deepEqual(shot.requests, ['/design.json', '/__spaces', '/i18n/en.json'].map(get));
    assert.deepEqual([...plain.problems, ...shot.problems], []);
  });

  test('a screenshot that measures can name the tokens as soon as it is ready', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('/pages/home/?lang=en&shot=1&measure=1');
    const label = await page.evaluate(async () => {
      (window as unknown as { designMeasure: (selector: string) => boolean }).designMeasure('h1');
      // the label is drawn at the next frame
      await new Promise((done) => requestAnimationFrame(done));
      return document.querySelector('.tk-host')!.shadowRoot!.querySelector('.tk-measure__label')!.textContent;
    });
    assert.match(label!, /--font-size-xl/);
    assert.match(label!, /--color-text/);
    assert.deepEqual(requests, ['/design.json', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json', '/tokens/tokens.css'].map(get));
    assert.deepEqual(problems, []);
  });

  test('in an overlay (?embed=1) only the dialog stays in the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en&embed=1&state=confirm');
    assert.equal(await page.locator('html').getAttribute('data-embed'), 'true');
    assert.equal(await page.locator('main').count(), 0);
    assert.equal(await page.locator('.dialog-backdrop').isVisible(), true);
    assert.deepEqual(problems, []);
  });

  for (const [how, fail, problem] of [
    ['refused', refuse, (path: string) => `status: 400 GET ${path}`],
    ['unreachable', unreachable, (path: string) => `failed: GET ${path} net::ERR_FAILED`],
  ] as const) {
    test(`the texts ${how}: the page is ready and shows the keys`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/pages/orders/?lang=en', (p) => fail(p, '/i18n/en.json'));
      assert.equal(await title(page), '⟦orders.title⟧');
      assert.deepEqual(problems, [problem('/i18n/en.json')]);
    });

    test(`/__spaces ${how}: a page of a space has the shared level only`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/client/web/pages/welcome/?lang=en&toolbar=none', (p) => fail(p, '/__spaces'));
      assert.equal(await page.locator('link[href^="/client/"]').count(), 0);
      assert.deepEqual(problems, [problem('/__spaces')]);
    });
  }

  for (const path of ['/design.json', '/i18n/en.json']) {
    test(`${path} that cannot be read: the page is never ready`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await openScreen(world, '/pages/orders/?lang=en', (p) => unreadable(p, path));
      await waitForPageError(page, problems);
      assert.equal(await page.locator('html').getAttribute('data-ready'), null);
      assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
    });
  }

  test('today: a theme id with a quote breaks the address of its stylesheet (DT-119)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/home/?lang=en&shot=1', async (p) => { await changeDesign(p, (design) => design.themes!.push({ id: 'a"b', title: 'Quoted' })); });
    assert.equal(await page.locator('link[href="/tokens/themes/a"]').count(), 1);
    assert.deepEqual(problems, ['status: 404 GET /tokens/themes/a']);
  });
});

const WELCOME_MARKUP = `main
  h1[data-i18n=welcome.title]
    "Welcome"
  ds-badge[data-rendered=true][label=common.save]
    span.badge[data-i18n=common.save]
      "Save"
  ds-chip[data-rendered=true][label=common.cancel]
    span.chip[data-i18n=common.cancel]
      "Cancel"
  ds-button[data-rendered=true][label=common.save][variant=primary]
    button.button.button--primary[type=button]
      span[data-i18n=common.save]
        "Save"`;
