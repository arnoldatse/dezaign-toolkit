// The shell of the toolkit's screens as it behaves today (DT-19b, P0): what it asks and in which order, the navigation and
// its parts, the appearance, the sidebar tree, and the spaces managed from it with their failures. Driven on the board,
// which has the tree. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, changeDesign, get, holdAnswer, markupOf, openScreen, originOf, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, seedStorage, sent, settled, storageOf, toastMessages, unreachable, unreadable, useScreens, waitForPageError, writes } from './helpers/screens.mts';

const NAV_ALL = ['Board', 'Frame', 'Themes', 'Spec', 'Wireframes', 'Architecture', 'Documents', 'Comments'];
const SHELL_READS = ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'];
const SUN = '<circle cx="8" cy="8" r="3"></circle><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"></path>';
const MOON = '<path d="M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7z"></path>';

describe('the shell', () => {
  const world = useScreens(prepareDesign);

  async function open(path = '/?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  const links = (page: Page) => page.locator('.tk-tool-shell__link-label').allTextContents();
  const space = (page: Page, id: string) => page.locator(`[data-space="${id}"]`);
  /** A tool of a space's head (shown while the head is under the pointer), or the "Create its spec" row. */
  async function useTool(page: Page, action: 'create' | 'rename' | 'delete' | 'spec', id: string) {
    if (action !== 'spec') await page.locator(`[data-space-drop="${id}"]`).hover();
    await page.locator(`[data-space-${action}="${id}"]`).first().click();
  }
  const readDesign = () => JSON.parse(readDesignFile(world, 'design.json')) as { spaces: { id: string; title: string }[]; pages: { id: string; title?: string; space?: string }[] };
  async function ask(page: Page, value: string) {
    const field = page.locator('[data-dialog-field]');
    await field.fill(value);
    await field.press('Enter');
  }

  test('the data requests, each one after the answer of the one before', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const holds: Awaited<ReturnType<typeof holdAnswer>>[] = [];
    const { page, requests, problems } = await openScreen(world, '/?lang=en', async (p) => {
      for (const path of SHELL_READS) holds.push(await holdAnswer(p, path));
    });
    for (const [index, held] of holds.entries()) {
      await held.asked;
      assert.deepEqual(requests, SHELL_READS.slice(0, index + 1).map(get));
      held.release();
    }
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(requests, SHELL_READS.map(get));
    assert.deepEqual(problems, []);
  });

  test('the navigation, the current screen, the open comments and no host of the design pages', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await links(page), NAV_ALL);
    assert.equal(await page.locator('.tk-tool-shell__link[aria-current="page"] .tk-tool-shell__link-label').textContent(), 'Board');
    assert.equal(await page.locator('.tk-tool-shell__count').textContent(), '2');
    assert.equal(await page.locator('.tk-tool-shell__count').getAttribute('aria-label'), '2 open comments');
    assert.equal(await page.locator('.tk-tool-shell__project').textContent(), 'My application');
    assert.equal(await page.locator('.tk-host').count(), 0);
    // per page of the tree
    assert.equal(await page.locator('.tk-design-tree__item[href="/pages/home/?lang=en"] .tk-design-tree__count').textContent(), '1');
    assert.equal(await page.locator('.tk-design-tree__item[href="/pages/orders/?lang=en"] .tk-design-tree__count').textContent(), '1');
    assert.equal(await page.locator('.tk-design-tree__item[href="/pages/settings/?lang=en"] .tk-design-tree__count').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a part hidden in this browser or turned off leaves the navigation; all hidden shows all', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.hidden-parts': '["wireframes","documents"]' });
    const hidden = await open();
    assert.deepEqual(await links(hidden.page), ['Board', 'Frame', 'Themes', 'Spec', 'Architecture', 'Comments']);
    await seedStorage(world, { 'design.hidden-parts': '["ui","wireframes","architecture","documents"]' });
    const all = await open();
    assert.deepEqual(await links(all.page), NAV_ALL);
    await seedStorage(world, { 'design.hidden-parts': 'not json' });
    const broken = await open('/?lang=en', async (p) => { await changeDesign(p, (design) => (design.features = { architecture: false })); });
    assert.deepEqual(await links(broken.page), NAV_ALL.filter((name) => name !== 'Architecture'));
    assert.deepEqual([...hidden.problems, ...all.problems, ...broken.problems], []);
  });

  test('without the UI part the home goes to the first screen before the comments have answered', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.hidden-parts': '["ui"]' });
    let held!: Awaited<ReturnType<typeof holdAnswer>>;
    const { page, problems } = await openScreen(world, '/?lang=en', async (p) => {
      held = await holdAnswer(p, '/__comments', { times: 1 });
    });
    await page.waitForURL(`${originOf(world)}/wireframes/`);
    held.release();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await links(page), ['Wireframes', 'Architecture', 'Documents']);
    assert.equal(await page.locator('.tk-tool-shell__brand').getAttribute('href'), '/wireframes/');
    assert.deepEqual(problems, []);
  });

  test('the design language: ?lang, then the one kept, else the default', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const href = (page: Page) => page.locator('.tk-design-tree__item[href^="/pages/home/"]').getAttribute('href');
    await seedStorage(world, { 'design.lang': 'fr' });
    const kept = await open('/');
    assert.equal(await href(kept.page), '/pages/home/?lang=fr');
    const asked = await open('/?lang=en');
    assert.equal(await href(asked.page), '/pages/home/?lang=en');
    const unknown = await open('/?lang=de');
    assert.equal(await href(unknown.page), '/pages/home/?lang=en');
    assert.deepEqual([...kept.problems, ...asked.problems, ...unknown.problems], []);
  });

  test('the appearance button switches, keeps its key and changes its icon', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const button = page.locator('[data-shell-appearance]');
    const drawing = () => button.locator('svg').innerHTML();
    assert.equal(await drawing(), SUN);
    await button.click();
    // the tree writes its closed lists as soon as it is drawn: each open <details> says "toggle"
    const tree = { 'design.folders-closed.components': '[]', 'design.folders-closed.pages': '[]', 'design.spaces-closed': '[]' };
    assert.deepEqual(await storageOf(page), { ...tree, 'design.toolkit-appearance': 'light' });
    assert.equal(await page.locator('html').getAttribute('data-tk-appearance'), 'light');
    assert.equal(await drawing(), MOON);
    await button.click();
    assert.deepEqual(await storageOf(page), { ...tree, 'design.toolkit-appearance': 'dark' });
    assert.equal(await page.locator('html').getAttribute('data-tk-appearance'), null);
    assert.equal(await drawing(), SUN);
    assert.deepEqual(problems, []);
  });

  test('Ctrl K and the search button focus the filter of the tree', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/frame/?lang=en');
    const input = page.locator('.tk-design-tree__input');
    const focused = () => input.evaluate((element) => element === document.activeElement);
    assert.equal(await focused(), false);
    await page.keyboard.press('Control+k');
    assert.equal(await focused(), true);
    await input.blur();
    await page.locator('[data-shell-search]').click();
    assert.equal(await focused(), true);
    assert.deepEqual(problems, []);
  });

  test('today: under 1024 px the toggle marks the drawer open but the sidebar stays off screen (DT-140)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/?lang=en', (p) => p.setViewportSize({ width: 800, height: 600 }));
    const shell = page.locator('.tk-tool-shell');
    const toggle = page.locator('.tk-tool-shell__sidebar-toggle');
    const left = async () => (await page.locator('.tk-tool-shell__sidebar').boundingBox())!.x;
    assert.equal(await toggle.isVisible(), true);
    assert.equal(await shell.getAttribute('data-drawer'), 'closed');
    assert.equal(await left(), -264);
    await toggle.click();
    assert.equal(await shell.getAttribute('data-drawer'), 'open');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    // the style sheet opens on [data-sidebar='open'], which nothing sets: neither the sidebar nor its scrim shows
    await page.waitForTimeout(500);
    assert.equal(await left(), -264);
    assert.equal(await page.locator('.tk-tool-shell__scrim').isVisible(), false);
    await toggle.click();
    assert.equal(await shell.getAttribute('data-drawer'), 'closed');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(problems, []);
  });

  test('the filter of the tree hides rows, folders, sections and spaces with nothing left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const shown = () => page.locator('.tk-design-tree__list li:not([hidden]) .tk-design-tree__name').allTextContents();
    const hidden = (selector: string) => page.locator(selector).evaluate((element) => (element as HTMLElement).hidden);
    await page.locator('.tk-design-tree__input').fill('  ORD ');
    assert.deepEqual(await shown(), ['Orders']);
    assert.equal(await hidden('[data-space="client"]'), true);
    assert.equal(await hidden('[data-space=""]'), false);
    assert.equal(await hidden('[data-space=""] > .tk-space__body > [data-tree-area="components"]'), true);
    assert.equal(await hidden('.tk-design-tree__none'), true);
    await page.locator('.tk-design-tree__input').fill('zzz');
    assert.deepEqual(await shown(), []);
    assert.equal(await hidden('.tk-design-tree__none'), false);
    await page.locator('.tk-design-tree__input').fill('');
    assert.equal(await hidden('[data-space="client"]'), false);
    assert.equal(await hidden('.tk-design-tree__none'), true);
    assert.deepEqual(problems, []);
  });

  test('the spaces of the tree, their counts and their specs; a closed one is kept', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await page.locator('[data-space]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.space)), ['', 'client', 'client/web']);
    assert.deepEqual(await page.locator('.tk-space__count').allTextContents(), ['8', '3', '2']);
    assert.deepEqual(await page.locator('a.tk-design-tree__spec').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href'))), ['/spec/?lang=en', '/client/spec/?lang=en', '/client/web/spec/?lang=en']);
    await space(page, 'client').locator(':scope > summary').click();
    await page.waitForFunction(() => localStorage.getItem('design.spaces-closed') === '["client"]');
    assert.equal((await storageOf(page))['design.spaces-closed'], '["client"]');
    await page.reload();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.equal(await space(page, 'client').getAttribute('open'), null);
    assert.equal(await space(page, 'client/web').getAttribute('open'), '');
    await space(page, 'client').locator(':scope > summary').click();
    await page.waitForFunction(() => localStorage.getItem('design.spaces-closed') === '[]');
    assert.deepEqual(problems, []);
  });

  interface SpaceWrite {
    name: string;
    act: (page: Page) => Promise<void>;
    body: object;
    done: () => boolean;
  }
  const spaceWrites: SpaceWrite[] = [
    {
      name: 'create at the root',
      act: async (page) => { await useTool(page, 'create', ''); await ask(page, 'Admin Área'); },
      body: { action: 'create', id: 'admin-area', title: 'Admin Área' },
      done: () => readDesign().spaces.some((item) => item.id === 'admin-area'),
    },
    {
      name: 'create inside a space',
      act: async (page) => { await useTool(page, 'create', 'client'); await ask(page, 'x/Mobile'); },
      body: { action: 'create', id: 'client/mobile', title: 'Mobile' },
      done: () => readDesign().spaces.some((item) => item.id === 'client/mobile'),
    },
    {
      name: 'change the title',
      act: async (page) => { await useTool(page, 'rename', 'client'); await ask(page, 'Customers'); await ask(page, 'client'); },
      body: { action: 'update', id: 'client', title: 'Customers' },
      done: () => readDesign().spaces.some((item) => item.id === 'client' && item.title === 'Customers'),
    },
    {
      name: 'change the path',
      act: async (page) => { await useTool(page, 'rename', 'client/web'); await ask(page, 'Client web'); await ask(page, 'client/Site Web'); },
      body: { action: 'rename', id: 'client/web', to: 'client/site-web' },
      done: () => readDesign().spaces.some((item) => item.id === 'client/site-web'),
    },
    {
      name: 'delete',
      act: async (page) => { await useTool(page, 'delete', 'client/empty'); await page.locator('[data-dialog-value="ok"]').click(); },
      body: { action: 'delete', id: 'client/empty' },
      done: () => !readDesign().spaces.some((item) => item.id === 'client/empty'),
    },
    {
      name: 'create its spec',
      act: async (page) => { await useTool(page, 'spec', 'client/empty'); },
      body: { action: 'spec', id: 'client/empty' },
      done: () => existsSync(join(world.dir, 'ui/client/empty/spec/index.html')),
    },
  ];
  /** An empty space, for delete and spec. */
  function addEmptySpace() {
    const design = readDesign();
    design.spaces.push({ id: 'client/empty', title: 'Empty' });
    writeFileSync(join(world.dir, 'design.json'), JSON.stringify(design));
  }

  for (const { name, act, body, done } of spaceWrites) {
    test(`a space, ${name}: accepted, the screen is loaded again`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      addEmptySpace();
      try {
        const { page, requests, problems } = await open();
        requests.length = 0;
        const loaded = page.waitForEvent('load');
        await act(page);
        await loaded;
        await page.locator('[data-shell-appearance]').waitFor();
        assert.deepEqual(writes(requests), [sent('POST', '/__spaces', body)]);
        assert.equal(done(), true);
        assert.deepEqual(await toastMessages(page), []);
        assert.deepEqual(problems, []);
      } finally {
        resetDesign(world);
      }
    });

    for (const [how, fail, message, problem] of [
      ['refused', refuse, 'Not done: refused', 'status: 400 POST /__spaces'],
      ['unreachable', unreachable, 'Not done: Failed to fetch', 'failed: POST /__spaces net::ERR_FAILED'],
    ] as const) {
      test(`a space, ${name}: ${how}, a message and the screen stays`, async (t) => {
        if (!world.browser) return skipWithoutBrowser(t);
        addEmptySpace();
        try {
          const { page, requests, problems } = await open('/?lang=en', (p) => fail(p, '/__spaces', { method: 'POST' }));
          requests.length = 0;
          await act(page);
          await page.locator('.tk-toast').waitFor();
          assert.deepEqual(await toastMessages(page), [message]);
          assert.deepEqual(requests, [sent('POST', '/__spaces', body)]);
          assert.deepEqual(problems, [problem]);
        } finally {
          resetDesign(world);
        }
      });
    }
  }

  test('renaming with a new title and a new path sends both, the title first', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      requests.length = 0;
      const loaded = page.waitForEvent('load');
      await useTool(page, 'rename', 'client');
      await ask(page, 'Customers');
      await ask(page, 'customer');
      await loaded;
      await page.locator('[data-shell-appearance]').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'update', id: 'client', title: 'Customers' }), sent('POST', '/__spaces', { action: 'rename', id: 'client', to: 'customer' })]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a new title accepted then a new path refused: the title stays changed and the screen is not loaded again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      let posts = 0;
      const { page, requests, problems } = await open('/?lang=en', (p) => p.route(atPath('/__spaces'), (route) => (route.request().method() === 'POST' && (posts += 1) === 2 ? route.fulfill({ status: 400, contentType: 'text/plain', body: 'refused' }) : route.fallback())));
      requests.length = 0;
      await useTool(page, 'rename', 'client');
      await ask(page, 'Customers');
      await ask(page, 'customer');
      await page.locator('.tk-toast').waitFor();
      await settled(page);
      assert.deepEqual(await toastMessages(page), ['Not done: refused']);
      assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'update', id: 'client', title: 'Customers' }), sent('POST', '/__spaces', { action: 'rename', id: 'client', to: 'customer' })]);
      assert.equal(readDesign().spaces.find((item) => item.id === 'client')!.title, 'Customers');
      assert.equal(await space(page, 'client').locator('.tk-space__name').first().textContent(), 'Client');
      assert.deepEqual(problems, ['status: 400 POST /__spaces']);
    } finally {
      resetDesign(world);
    }
  });

  test('a name with no letter, a cancelled question and a cancelled delete write nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await useTool(page, 'create', '');
    await ask(page, '!!!');
    await useTool(page, 'rename', 'client');
    await page.keyboard.press('Escape');
    await useTool(page, 'delete', 'client');
    await page.locator('.tk-dialog__close').click();
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  /** A drag of the page home onto the head of a space. */
  const dragHome = (page: Page, to: string) => page.locator('[data-space=""] [data-folder-item="home"]').dragTo(page.locator(`[data-space-drop="${to}"]`));

  test('a page dragged onto another space moves there, and a note is shown after the reload', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await pauseClock(page);
      requests.length = 0;
      const loaded = page.waitForEvent('load');
      await dragHome(page, 'client');
      await loaded;
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'move', kind: 'pages', id: 'home', from: '', to: 'client' })]);
      assert.deepEqual(await toastMessages(page), ['Moved into Client (0 text(s) moved with it)']);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('design.space-note')), null);
      assert.equal(readDesign().pages.find((item) => item.id === 'home')!.space, 'client');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  for (const [how, fail, message, problem] of [
    ['refused', refuse, 'Not done: refused', 'status: 400 POST /__spaces'],
    ['unreachable', unreachable, 'Not done: Failed to fetch', 'failed: POST /__spaces net::ERR_FAILED'],
  ] as const) {
    test(`a move by drag ${how}: a message and the page stays`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await open('/?lang=en', (p) => fail(p, '/__spaces', { method: 'POST' }));
      requests.length = 0;
      await dragHome(page, 'client');
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), [message]);
      assert.equal(requests.length, 1);
      assert.deepEqual(problems, [problem]);
    });
  }

  test('a page dropped on its own space moves nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await dragHome(page, '');
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  for (const [answer, texts, message] of [
    ['with texts moved', { texts: 3 }, 'Moved into Client (3 text(s) moved with it)'],
    ['with texts kept', { texts: 3, kept: ['home.title', 'home.list.count'] }, '2 text(s) already existed in Client: kept there, the old ones stay in the old space (npm run check lists them).'],
    ['with an empty list of kept texts', { texts: 1, kept: [] }, 'Moved into Client (1 text(s) moved with it)'],
  ] as const) {
    test(`a move answered ${answer}: the note says so after the reload`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/?lang=en', (p) => p.route(atPath('/__spaces'), (route) => (route.request().method() === 'POST' ? route.fulfill({ json: texts }) : route.fallback())));
      await pauseClock(page);
      const loaded = page.waitForEvent('load');
      await dragHome(page, 'client');
      await loaded;
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), [message]);
      assert.deepEqual(problems, []);
    });
  }

  /** An item of the tree dragged onto a target of another space: the one request of the move. */
  for (const [name, item, target, body] of [
    ['a component onto the head of a space', '[data-space=""] [data-folder-item="button"]', '[data-space-drop="client"]', { kind: 'components', id: 'button', from: '', to: 'client' }],
    ['a page onto a section of another space', '[data-space=""] [data-folder-item="home"]', '[data-tree-area="components"][data-tree-space="client"] > summary', { kind: 'pages', id: 'home', from: '', to: 'client' }],
    ['a component onto a folder of another space', '[data-space="client"] [data-folder-item="badge"]', '[data-space=""] [data-tree-area="components"] [data-drop="test"].tk-folder__head', { kind: 'components', id: 'badge', from: 'client', to: '' }],
  ] as const) {
    test(`${name}: one request, the move`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await open('/?lang=en', (p) => p.route(atPath('/__spaces'), (route) => (route.request().method() === 'POST' ? route.fulfill({ json: { texts: 0 } }) : route.fallback())));
      requests.length = 0;
      const loaded = page.waitForEvent('load');
      await page.locator(item).dragTo(page.locator(target));
      await loaded;
      await page.locator('[data-shell-appearance]').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'move', ...body })]);
      assert.deepEqual(problems, []);
    });
  }

  test('/__spaces refused or unreachable: the tree is drawn, a space offers to make its spec', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const refused = await open('/?lang=en', (p) => refuse(p, '/__spaces'));
    assert.equal(await refused.page.locator('[data-space-spec]').count(), 2);
    assert.deepEqual(refused.problems, ['status: 400 GET /__spaces']);
    const gone = await open('/?lang=en', (p) => unreachable(p, '/__spaces'));
    assert.equal(await gone.page.locator('[data-space-spec]').count(), 2);
    assert.deepEqual(gone.problems, ['failed: GET /__spaces net::ERR_FAILED']);
  });

  test('/__comments refused: no count', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/?lang=en', (p) => refuse(p, '/__comments'));
    assert.equal(await page.locator('.tk-tool-shell__count').count(), 0);
    assert.deepEqual(problems, ['status: 400 GET /__comments']);
  });

  test('/__comments unreachable: no count', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/?lang=en', (p) => unreachable(p, '/__comments'));
    assert.equal(await page.locator('.tk-tool-shell__count').count(), 0);
    assert.deepEqual(await links(page), NAV_ALL);
    assert.deepEqual(problems, ['failed: GET /__comments net::ERR_FAILED']);
  });

  for (const [how, fail, problem] of [['refused', refuse, 'status: 400 GET /lib/i18n/en.json'], ['unreachable', unreachable, 'failed: GET /lib/i18n/en.json net::ERR_FAILED']] as const) {
    test(`the toolkit's texts ${how}: the screen is drawn and shows the keys`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/?lang=en', (p) => fail(p, '/lib/i18n/en.json'));
      assert.deepEqual(await links(page), ['nav.board', 'nav.frame', 'nav.themes', 'nav.spec', 'nav.wireframes', 'nav.architecture', 'nav.documents', 'nav.comments']);
      assert.deepEqual(problems, [problem]);
    });
  }

  test('a design.json answered 400 with a design in its body is read all the same', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/?lang=en', (p) => p.route(atPath('/design.json'), async (route) => route.fulfill({ status: 400, contentType: 'application/json', body: await (await route.fetch()).text() })));
    assert.deepEqual(await links(page), NAV_ALL);
    assert.equal(await page.locator('.tk-tool-shell__project').textContent(), 'My application');
    assert.deepEqual(problems, ['status: 400 GET /design.json']);
  });

  test('the markup of the top bar and of the sidebar tree', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/frame/?lang=en');
    assert.equal(await markupOf(page, '.tk-tool-shell__top'), TOP_MARKUP);
    assert.equal(await markupOf(page, '.tk-tool-shell__sidebar'), TREE_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('a first read that cannot be read stops the screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/?lang=en', (p) => unreadable(p, '/__comments'));
    await waitForPageError(page, problems);
    assert.equal(await page.locator('[data-shell-appearance]').count(), 0);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  test('today: a page id with a quote breaks its link in the tree (DT-119)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/frame/?lang=en', async (p) => { await changeDesign(p, (design) => design.pages.push({ id: 'a"b', title: 'Quoted', status: 'draft', validatedOn: null })); });
    assert.equal(await page.locator('.tk-design-tree__item', { hasText: 'Quoted' }).getAttribute('href'), '/pages/a');
    assert.deepEqual(problems, []);
  });

  test('today: a page without title breaks the tree (DT-132)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/frame/?lang=en', async (p) => { await changeDesign(p, (design) => delete design.pages[0]!.title); });
    await waitForPageError(page, problems);
    assert.equal(await page.locator('.tk-design-tree').count(), 0);
    assert.deepEqual(problems, [`pageerror: Cannot read properties of undefined (reading 'toLowerCase')`]);
  });

  test('today: kept hidden parts that are no list stop the screen (DT-132)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.hidden-parts': '{}' });
    const { page, problems } = await openScreen(world, '/frame/?lang=en');
    await waitForPageError(page, problems);
    assert.equal(await page.locator('[data-shell-appearance]').count(), 0);
    assert.deepEqual(problems, ['pageerror: hiddenParts(...).includes is not a function']);
  });

  test('today: a kept text of hidden parts hides every part it contains (DT-132)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.hidden-parts': '"wireframes documents"' });
    const { page, problems } = await open();
    assert.deepEqual(await links(page), ['Board', 'Frame', 'Themes', 'Spec', 'Architecture', 'Comments']);
    assert.deepEqual(problems, []);
  });

  test('closed spaces kept as something that is no list are ignored', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.spaces-closed': '5' });
    const { page, problems } = await open();
    assert.equal(await page.locator('[data-space][open]').count(), 3);
    assert.deepEqual(problems, []);
  });
});

const TOP_MARKUP = `header.tk-tool-shell__top
  button.tk-tool-shell__icon-button.tk-tool-shell__sidebar-toggle[aria-expanded=false][aria-label=Pages and components][data-shell-drawer][title=Pages and components][type=button]
    svg.tk-icon.tk-icon--md #191tkp8
  a.tk-tool-shell__brand[href=/]
    svg.tk-icon.tk-icon--lg #fvvi4j
    span.tk-tool-shell__project
      "My application"
  nav.tk-tool-shell__nav[aria-label=Toolkit]
    a.tk-tool-shell__link[href=/]
      svg.tk-icon.tk-icon--md #qwycbd
      span.tk-tool-shell__link-label
        "Board"
    a.tk-tool-shell__link[aria-current=page][href=/frame/]
      svg.tk-icon.tk-icon--md #uj39i5
      span.tk-tool-shell__link-label
        "Frame"
    a.tk-tool-shell__link[href=/themes/]
      svg.tk-icon.tk-icon--md #164t68l
      span.tk-tool-shell__link-label
        "Themes"
    a.tk-tool-shell__link[href=/spec/]
      svg.tk-icon.tk-icon--md #1s1ocqa
      span.tk-tool-shell__link-label
        "Spec"
    a.tk-tool-shell__link[href=/wireframes/]
      svg.tk-icon.tk-icon--md #zj0qt1
      span.tk-tool-shell__link-label
        "Wireframes"
    a.tk-tool-shell__link[href=/architecture/]
      svg.tk-icon.tk-icon--md #16xlbuk
      span.tk-tool-shell__link-label
        "Architecture"
    a.tk-tool-shell__link[href=/documents/]
      svg.tk-icon.tk-icon--md #1gi0qu6
      span.tk-tool-shell__link-label
        "Documents"
    a.tk-tool-shell__link[href=/comments/]
      svg.tk-icon.tk-icon--md #1x7w1d4
      span.tk-tool-shell__link-label
        "Comments"
      span.tk-tool-shell__count[aria-label=2 open comments]
        "2"
  button.tk-tool-shell__search[data-shell-search][type=button]
    svg.tk-icon.tk-icon--sm #15idkq
    span.tk-tool-shell__search-label
      "Search pages and components"
    kbd.tk-kbd
      "Ctrl K"
  div.tk-tool-shell__end
    button.tk-tool-shell__icon-button[aria-label=Switch light or dark][data-shell-appearance][title=Switch light or dark][type=button]
      svg.tk-icon.tk-icon--md #347y72
    a.tk-tool-shell__icon-button[aria-label=Preferences][href=/preferences/][title=Preferences]
      svg.tk-icon.tk-icon--md #md2oyq`;

const TREE_MARKUP = `aside.tk-tool-shell__sidebar[aria-label=Pages and components]
  nav.tk-design-tree[aria-label=Design]
    div.tk-design-tree__filter.tk-search
      span.tk-search__icon
        svg.tk-icon.tk-icon--sm #15idkq
      input.tk-input.tk-input--sm.tk-design-tree__input[aria-label=Filter pages and components][placeholder=Filter pages and components][type=search]
    details.tk-space.tk-space--shared[data-space][open]
      summary.tk-space__head[data-space-drop]
        svg.tk-icon.tk-icon--sm #wvw9jb
        svg.tk-icon.tk-icon--sm #g4sfjh
        span.tk-space__name[title=What the shared space holds applies to every space]
          "Shared"
        span.tk-space__count
          "8"
        span.tk-space__tools
          button.tk-folder__tool[aria-label=New space inside][data-space-create][title=New space inside][type=button]
            svg.tk-icon.tk-icon--sm #oywmdx
      div.tk-space__body
        details.tk-design-tree__section[data-tree-area=pages][data-tree-space][open]
          summary.tk-design-tree__heading
            svg.tk-icon.tk-icon--sm #wvw9jb
            span
              "Pages"
            span.tk-design-tree__total
              "3"
            button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
              svg.tk-icon.tk-icon--sm #4frres
          div.tk-folders[data-drop][data-folder-area=pages]
            details.tk-folder.tk-design-tree__folder[data-folder=drafts][open]
              summary.tk-folder__head[data-drop=drafts][data-folder-drag=drafts][draggable=true]
                svg.tk-icon.tk-icon--sm #wvw9jb
                svg.tk-icon.tk-icon--sm #4frres
                span.tk-folder__name
                  "drafts"
                span.tk-folder__count
                  "0"
                span.tk-folder__tools
                  button.tk-folder__tool[aria-label=New folder inside][data-folder-create=drafts][title=New folder inside][type=button]
                    svg.tk-icon.tk-icon--sm #4frres
                  button.tk-folder__tool[aria-label=Rename or move the folder][data-folder-rename=drafts][title=Rename or move the folder][type=button]
                    svg.tk-icon.tk-icon--sm #gz15ac
                  button.tk-folder__tool[aria-label=Delete the folder][data-folder-delete=drafts][title=Delete the folder][type=button]
                    svg.tk-icon.tk-icon--sm #3zxikq
              div.tk-folder__body
                p.tk-folder__empty[data-drop=drafts]
                  "Empty: drag something here"
            details.tk-folder.tk-design-tree__folder[data-folder=flows][open]
              summary.tk-folder__head[data-drop=flows][data-folder-drag=flows][draggable=true]
                svg.tk-icon.tk-icon--sm #wvw9jb
                svg.tk-icon.tk-icon--sm #4frres
                span.tk-folder__name
                  "flows"
                span.tk-folder__count
                  "1"
                span.tk-folder__tools
                  button.tk-folder__tool[aria-label=New folder inside][data-folder-create=flows][title=New folder inside][type=button]
                    svg.tk-icon.tk-icon--sm #4frres
                  button.tk-folder__tool[aria-label=Rename or move the folder][data-folder-rename=flows][title=Rename or move the folder][type=button]
                    svg.tk-icon.tk-icon--sm #gz15ac
                  button.tk-folder__tool[aria-label=Delete the folder][data-folder-delete=flows][title=Delete the folder][type=button]
                    svg.tk-icon.tk-icon--sm #3zxikq
              div.tk-folder__body
                ul.tk-design-tree__list.tk-folder__list
                  li[data-folder-item=orders][data-name=orders][draggable=true]
                    a.tk-design-tree__item[href=/pages/orders/?lang=en]
                      span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                      svg.tk-icon.tk-icon--sm #1dn87qf
                      span.tk-design-tree__name
                        "Orders"
                      span.tk-design-tree__count[aria-label=1 open comments]
                        "1"
            ul.tk-design-tree__list
              li[data-folder-item=home][data-name=home][draggable=true]
                a.tk-design-tree__item[aria-current=page][href=/pages/home/?lang=en]
                  span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                  svg.tk-icon.tk-icon--sm #1dn87qf
                  span.tk-design-tree__name
                    "Home"
                  span.tk-design-tree__count[aria-label=1 open comments]
                    "1"
              li[data-folder-item=settings][data-name=settings][draggable=true]
                a.tk-design-tree__item[href=/pages/settings/?lang=en]
                  span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                  svg.tk-icon.tk-icon--sm #1dn87qf
                  span.tk-design-tree__name
                    "Settings"
        details.tk-design-tree__section[data-tree-area=components][data-tree-space][open]
          summary.tk-design-tree__heading
            svg.tk-icon.tk-icon--sm #wvw9jb
            span
              "Components"
            span.tk-design-tree__total
              "2"
            button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
              svg.tk-icon.tk-icon--sm #4frres
          div.tk-folders[data-drop][data-folder-area=components]
            details.tk-folder.tk-design-tree__folder[data-folder=test][open]
              summary.tk-folder__head[data-drop=test][data-folder-drag=test][draggable=true]
                svg.tk-icon.tk-icon--sm #wvw9jb
                svg.tk-icon.tk-icon--sm #4frres
                span.tk-folder__name
                  "test"
                span.tk-folder__count
                  "0"
                span.tk-folder__tools
                  button.tk-folder__tool[aria-label=New folder inside][data-folder-create=test][title=New folder inside][type=button]
                    svg.tk-icon.tk-icon--sm #4frres
                  button.tk-folder__tool[aria-label=Rename or move the folder][data-folder-rename=test][title=Rename or move the folder][type=button]
                    svg.tk-icon.tk-icon--sm #gz15ac
                  button.tk-folder__tool[aria-label=Delete the folder][data-folder-delete=test][title=Delete the folder][type=button]
                    svg.tk-icon.tk-icon--sm #3zxikq
              div.tk-folder__body
                p.tk-folder__empty[data-drop=test]
                  "Empty: drag something here"
            ul.tk-design-tree__list
              li[data-folder-item=app-shell][data-name=app-shell][draggable=true]
                a.tk-design-tree__item[href=/components/app-shell/demo.html?lang=en]
                  span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                  svg.tk-icon.tk-icon--sm #154z6at
                  span.tk-design-tree__name
                    "app-shell"
              li[data-folder-item=button][data-name=button][draggable=true]
                a.tk-design-tree__item[href=/components/button/demo.html?lang=en]
                  span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                  svg.tk-icon.tk-icon--sm #154z6at
                  span.tk-design-tree__name
                    "button"
        a.tk-design-tree__item.tk-design-tree__spec[href=/spec/?lang=en]
          svg.tk-icon.tk-icon--sm #1s1ocqa
          span.tk-design-tree__name
            "Specification"
        details.tk-space[data-space=client][open]
          summary.tk-space__head[data-space-drop=client]
            svg.tk-icon.tk-icon--sm #wvw9jb
            svg.tk-icon.tk-icon--sm #vtf1xz
            span.tk-space__name[title=client]
              "Client"
            span.tk-space__count
              "3"
            span.tk-space__tools
              button.tk-folder__tool[aria-label=New space inside][data-space-create=client][title=New space inside][type=button]
                svg.tk-icon.tk-icon--sm #oywmdx
              button.tk-folder__tool[aria-label=Rename or move the space][data-space-rename=client][title=Rename or move the space][type=button]
                svg.tk-icon.tk-icon--sm #gz15ac
              button.tk-folder__tool[aria-label=Delete the space][data-space-delete=client][title=Delete the space][type=button]
                svg.tk-icon.tk-icon--sm #3zxikq
          div.tk-space__body
            details.tk-design-tree__section[data-tree-area=pages][data-tree-space=client][open]
              summary.tk-design-tree__heading
                svg.tk-icon.tk-icon--sm #wvw9jb
                span
                  "Pages"
                span.tk-design-tree__total
                  "0"
                button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
                  svg.tk-icon.tk-icon--sm #4frres
              div.tk-folders[data-drop][data-folder-area=pages:client]
            details.tk-design-tree__section[data-tree-area=components][data-tree-space=client][open]
              summary.tk-design-tree__heading
                svg.tk-icon.tk-icon--sm #wvw9jb
                span
                  "Components"
                span.tk-design-tree__total
                  "1"
                button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
                  svg.tk-icon.tk-icon--sm #4frres
              div.tk-folders[data-drop][data-folder-area=components:client]
                ul.tk-design-tree__list
                  li[data-folder-item=badge][data-name=badge][draggable=true]
                    a.tk-design-tree__item[href=/client/components/badge/demo.html?lang=en]
                      span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                      svg.tk-icon.tk-icon--sm #154z6at
                      span.tk-design-tree__name
                        "badge"
            a.tk-design-tree__item.tk-design-tree__spec[href=/client/spec/?lang=en]
              svg.tk-icon.tk-icon--sm #1s1ocqa
              span.tk-design-tree__name
                "Specification"
            details.tk-space[data-space=client/web][open]
              summary.tk-space__head[data-space-drop=client/web]
                svg.tk-icon.tk-icon--sm #wvw9jb
                svg.tk-icon.tk-icon--sm #vtf1xz
                span.tk-space__name[title=client/web]
                  "Client web"
                span.tk-space__platform
                  "web"
                span.tk-space__count
                  "2"
                span.tk-space__tools
                  button.tk-folder__tool[aria-label=New space inside][data-space-create=client/web][title=New space inside][type=button]
                    svg.tk-icon.tk-icon--sm #oywmdx
                  button.tk-folder__tool[aria-label=Rename or move the space][data-space-rename=client/web][title=Rename or move the space][type=button]
                    svg.tk-icon.tk-icon--sm #gz15ac
                  button.tk-folder__tool[aria-label=Delete the space][data-space-delete=client/web][title=Delete the space][type=button]
                    svg.tk-icon.tk-icon--sm #3zxikq
              div.tk-space__body
                details.tk-design-tree__section[data-tree-area=pages][data-tree-space=client/web][open]
                  summary.tk-design-tree__heading
                    svg.tk-icon.tk-icon--sm #wvw9jb
                    span
                      "Pages"
                    span.tk-design-tree__total
                      "1"
                    button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
                      svg.tk-icon.tk-icon--sm #4frres
                  div.tk-folders[data-drop][data-folder-area=pages:client/web]
                    ul.tk-design-tree__list
                      li[data-folder-item=welcome][data-name=welcome][draggable=true]
                        a.tk-design-tree__item[href=/client/web/pages/welcome/?lang=en]
                          span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                          svg.tk-icon.tk-icon--sm #1dn87qf
                          span.tk-design-tree__name
                            "Welcome"
                details.tk-design-tree__section[data-tree-area=components][data-tree-space=client/web][open]
                  summary.tk-design-tree__heading
                    svg.tk-icon.tk-icon--sm #wvw9jb
                    span
                      "Components"
                    span.tk-design-tree__total
                      "1"
                    button.tk-folder__tool.tk-design-tree__new-folder[aria-label=New folder][data-folder-create][title=New folder][type=button]
                      svg.tk-icon.tk-icon--sm #4frres
                  div.tk-folders[data-drop][data-folder-area=components:client/web]
                    ul.tk-design-tree__list
                      li[data-folder-item=chip][data-name=chip][draggable=true]
                        a.tk-design-tree__item[href=/client/web/components/chip/demo.html?lang=en]
                          span.tk-design-tree__status.tk-design-tree__status--draft[title=Draft]
                          svg.tk-icon.tk-icon--sm #154z6at
                          span.tk-design-tree__name
                            "chip"
                a.tk-design-tree__item.tk-design-tree__spec[href=/client/web/spec/?lang=en]
                  svg.tk-icon.tk-icon--sm #1s1ocqa
                  span.tk-design-tree__name
                    "Specification"
    p.tk-design-tree__none.tk-text-muted[hidden]
      "Nothing matches this filter."
    button.tk-design-tree__item.tk-design-tree__new-space[data-space-create][type=button]
      svg.tk-icon.tk-icon--sm #oywmdx
      span.tk-design-tree__name
        "New space"`;
