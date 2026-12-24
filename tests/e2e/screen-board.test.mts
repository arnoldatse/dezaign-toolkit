// The board as it behaves today (DT-19b, P0): what it asks, its cards per space, filters, canvas (zoom, pan, keys, the
// view kept in the tab), previews loaded near the view, and the move of a card into another space with its failures. The
// tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { originOf, atPath, changeDesign, get, markupOf, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, sent, settled, toastMessages, unreachable, useScreens, waitForPageError, writes } from './helpers/screens.mts';

interface View { x: number; y: number; zoom: number }

/** The width of the canvas in the 1280 px window: the window less the sidebar. */
const FIT_WIDTH = 1016;

describe('the board', () => {
  const world = useScreens(prepareDesign);

  async function open(query = '?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, `/${query}`, before);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  const names = (page: Page) => page.locator('.tk-board__card:not([hidden]) .tk-board__name').allTextContents();
  const sections = (page: Page) => page.locator('[data-section]:not([hidden]) .tk-board__heading > span:first-child').allTextContents();
  const blocks = (page: Page) => page.locator('[data-space-block]:not([hidden]) .tk-board__space-title > span:first-of-type').allTextContents();
  const card = (page: Page, name: string) => page.locator('.tk-board__card', { has: page.locator('.tk-board__name', { hasText: new RegExp(`^${name}$`) }) });
  const chip = (page: Page, value: string) => page.locator(`[data-filter="${value}"]`);
  const view = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('design.board')!) as View);
  const percent = (page: Page) => page.locator('.tk-board__zoom-value').textContent();
  const transform = (page: Page) => page.locator('.tk-board__plane').evaluate((element) => (element as HTMLElement).style.transform);
  const sizes = (page: Page) => page.evaluate(() => {
    const canvas = document.querySelector<HTMLElement>('.tk-board__canvas')!;
    const plane = document.querySelector<HTMLElement>('.tk-board__plane')!;
    return { width: canvas.clientWidth, height: canvas.clientHeight, planeWidth: plane.offsetWidth, planeHeight: plane.offsetHeight };
  });
  const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not ${expected}`);
  /** A point of the canvas that holds no card: its bottom right corner. */
  async function emptyPoint(page: Page) {
    const box = (await page.locator('.tk-board__canvas').boundingBox())!;
    return { x: box.x + box.width - 20, y: box.y + box.height - 20, box };
  }

  test('the data requests are those of the shell', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { requests, problems } = await open();
    assert.deepEqual(requests, ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'].map(get));
    assert.deepEqual(problems, []);
  });

  test('the cards: a block per space, sections by kind and folder, the spec of each space', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await blocks(page), ['Shared', 'Client', 'Client web']);
    assert.deepEqual(await sections(page), ['Pages', 'Pages · flows', 'Components', 'Specification', 'Components', 'Specification', 'Pages', 'Components', 'Specification']);
    assert.deepEqual(await names(page), ['Home', 'Settings', 'Orders', 'app-shell', 'button', 'Design specification', 'badge', 'Specification · Client', 'Welcome', 'chip', 'Specification · Client web']);
    assert.equal(await card(page, 'Home').locator('.tk-board__preview').getAttribute('href'), '/pages/home/?lang=en');
    assert.equal(await card(page, 'Home').locator('.tk-board__comments').getAttribute('href'), '/pages/home/?lang=en&mode=comment');
    assert.equal(await card(page, 'Home').locator('.tk-board__comments').textContent(), '1');
    assert.equal(await card(page, 'Settings').locator('.tk-board__comments').count(), 0);
    assert.deepEqual(await card(page, 'Home').locator('.tk-board__quick a').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href'))), ['/frame/?page=%2Fpages%2Fhome%2F', '/pages/home/?lang=en&mode=comment&panel=comments']);
    assert.deepEqual(problems, []);
  });

  test('a page says its number of states once its preview has loaded', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', (p) => p.setViewportSize({ width: 1280, height: 2400 }));
    const states = (name: string) => card(page, name).locator('.tk-board__states');
    await page.waitForFunction(() => [...document.querySelectorAll('.tk-board__states')].every((node) => node.textContent));
    assert.equal(await states('Home').textContent(), '2 states');
    assert.equal(await states('Orders').textContent(), '3 states');
    assert.equal(await states('Welcome').textContent(), '1 state');
    assert.deepEqual(problems, []);
  });

  test('the markup of the filters, the zoom, the space to choose and the cards', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // tall enough for every preview, so that every page has said its states
    const { page, problems } = await open('?lang=en', (p) => p.setViewportSize({ width: 1280, height: 2400 }));
    await page.waitForFunction(() => [...document.querySelectorAll('.tk-board__states')].every((node) => node.textContent));
    assert.equal(await markupOf(page, '.tk-board__filters'), FILTERS_MARKUP);
    assert.equal(await markupOf(page, '.tk-board__zoom'), ZOOM_MARKUP);
    assert.equal(await markupOf(page, '.tk-board__space-pick'), PICK_MARKUP);
    assert.equal(await markupOf(page, '[data-space-block] > .tk-board__space-title'), SPACE_TITLE_MARKUP);
    // the address of a preview is set when the card comes near the view: left out
    assert.equal(await markupOf(page, '.tk-board__card', ['src']), PAGE_CARD_MARKUP);
    assert.equal(await markupOf(page, '.tk-board__card:has([data-move-space="components|button|"])', ['src']), COMPONENT_CARD_MARKUP);
    assert.equal(await markupOf(page, '.tk-board__card[data-status="spec"]', ['src']), SPEC_CARD_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('the five filters count over the whole design and hide the other cards, sections and spaces', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await changeDesign(p, (design) => {
      design.pages[0]!.status = 'review';
      design.pages[1]!.status = 'validated';
    }); });
    assert.deepEqual(await page.locator('.tk-chip__count').allTextContents(), ['8', '6', '1', '1', '2']);
    await chip(page, 'review').click();
    assert.deepEqual(await names(page), ['Home']);
    assert.deepEqual(await blocks(page), ['Shared']);
    assert.equal(await chip(page, 'review').getAttribute('aria-pressed'), 'true');
    assert.equal(await chip(page, 'all').getAttribute('aria-pressed'), 'false');
    await chip(page, 'validated').click();
    assert.deepEqual(await names(page), ['Settings']);
    await chip(page, 'draft').click();
    assert.deepEqual(await names(page), ['Orders', 'app-shell', 'button', 'badge', 'Welcome', 'chip']);
    await chip(page, 'open').click();
    assert.deepEqual(await names(page), ['Home', 'Orders']);
    await chip(page, 'all').click();
    assert.equal((await names(page)).length, 11);
    assert.equal(await page.locator('.tk-board__no-match').isHidden(), true);
    assert.deepEqual(problems, []);
  });

  test('the search of the sidebar filters too, and Show everything resets both', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-design-tree__input').fill('SET');
    assert.deepEqual(await names(page), ['Settings']);
    await chip(page, 'open').click();
    assert.deepEqual(await names(page), []);
    assert.deepEqual(await blocks(page), []);
    await page.locator('[data-reset-filters]').click();
    assert.equal(await page.locator('.tk-design-tree__input').inputValue(), '');
    assert.equal(await chip(page, 'all').getAttribute('aria-pressed'), 'true');
    assert.equal((await names(page)).length, 11);
    assert.deepEqual(problems, []);
  });

  test('a space chosen shows it with what it inherits, and is kept in the tab', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const select = page.locator('[data-board-space]');
    assert.equal(await select.inputValue(), 'all');
    await select.selectOption('client/web');
    assert.deepEqual(await blocks(page), ['Client web']);
    assert.deepEqual(await sections(page), ['Pages', 'Components', 'Specification', 'Inherited from Shared', 'Inherited from Client']);
    assert.deepEqual(await names(page), ['Welcome', 'chip', 'Specification · Client web', 'app-shell', 'button', 'badge']);
    assert.equal(await card(page, 'badge').locator('[data-move-space]').count(), 0);
    assert.equal(await card(page, 'chip').locator('[data-move-space]').count(), 1);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('design.board-space')), 'client/web');
    await page.reload();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.equal(await select.inputValue(), 'client/web');
    await page.goto(`${new URL(page.url()).origin}/?lang=en&space=client`);
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await blocks(page), ['Client']);
    // ?space is shown but not kept
    assert.equal(await page.evaluate(() => sessionStorage.getItem('design.board-space')), 'client/web');
    await page.goto(`${new URL(page.url()).origin}/?lang=en&space=nope`);
    await page.locator('[data-shell-appearance]').waitFor();
    assert.equal(await select.inputValue(), 'all');
    assert.deepEqual(problems, []);
  });

  test('a design with one space has no block, no space to choose and no move', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await changeDesign(p, (design) => Object.assign(design, { pages: design.pages.filter((item) => !item.space), components: design.components.filter((item) => !item.space), spaces: [] })); });
    assert.deepEqual(await sections(page), ['Pages', 'Pages · flows', 'Components', 'Specification']);
    assert.deepEqual(await names(page), ['Home', 'Settings', 'Orders', 'app-shell', 'button', 'Design specification']);
    assert.equal(await page.locator('[data-space-block]').count(), 0);
    assert.equal(await page.locator('[data-board-space]').count(), 0);
    assert.equal(await page.locator('[data-move-space]').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a design with nothing offers a request to copy', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => {
      await changeDesign(p, (design) => Object.assign(design, { pages: [], components: [], spaces: [] }));
      await p.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void ((window as any).copied = text) } });
      });
    });
    assert.equal(await page.locator('.tk-board__empty h2').textContent(), 'No page yet');
    assert.equal(await page.locator('[data-board-space]').count(), 0);
    await page.locator('[data-copy-prompt]').click();
    assert.equal(await page.evaluate(() => (window as any).copied), 'Design the home page of my application with the skills design-toolkit and design-prototyping.');
    assert.deepEqual(problems, []);
  });

  test('the zoom buttons step from the centre, between 10 % and 400 %', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await view(page), { x: 0, y: 0, zoom: 1 });
    assert.equal(await transform(page), 'translate(0px, 0px) scale(1)');
    const { width, height } = await sizes(page);
    await page.locator('[data-zoom="1"]').click();
    const zoomed = await view(page);
    assert.equal(zoomed.zoom, 1.5);
    close(zoomed.x, -width / 4);
    close(zoomed.y, -height / 4);
    const seen = [await percent(page)];
    for (const delta of [1, 1, 1, 1]) {
      await page.locator(`[data-zoom="${delta}"]`).click();
      seen.push(await percent(page));
    }
    assert.deepEqual(seen, ['150%', '200%', '300%', '400%', '400%']);
    const out: (string | null)[] = [];
    for (let index = 0; index < 10; index += 1) {
      await page.locator('[data-zoom="-1"]').click();
      out.push(await percent(page));
    }
    assert.deepEqual(out, ['300%', '200%', '150%', '100%', '75%', '50%', '25%', '10%', '10%', '10%']);
    assert.deepEqual(problems, []);
  });

  test('Fit shows the whole plane in the width of the canvas, by its button and the key 0', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // one card left in a tall window: the plane is as wide as the canvas and much lower than it, whatever the fonts
    const { page, problems } = await open('?lang=en', async (p) => {
      await p.setViewportSize({ width: 1280, height: 1600 });
      await changeDesign(p, (design) => Object.assign(design, { pages: [design.pages[0]!], components: [], spaces: [] }));
    });
    const { width } = await sizes(page);
    assert.equal(width, FIT_WIDTH);
    await page.locator('[data-zoom="0"]').click();
    const fitted = await view(page);
    // the plane is as wide as the canvas: (width - 32) / width, and 16 px at each side
    close(fitted.zoom, (FIT_WIDTH - 32) / FIT_WIDTH);
    close(fitted.x, 16);
    assert.equal(fitted.y, 16);
    await page.locator('.tk-board__canvas').focus();
    await page.keyboard.press('ArrowDown');
    assert.equal((await view(page)).y, -24);
    await page.keyboard.press('0');
    assert.deepEqual(await view(page), fitted);
    assert.deepEqual(problems, []);
  });

  test('the wheel zooms at the pointer by 1.1, and scrolls sideways with Shift', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const box = (await page.locator('.tk-board__canvas').boundingBox())!;
    await page.mouse.move(box.x + 100, box.y + 50);
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => document.querySelector('.tk-board__zoom-value')!.textContent === '110%');
    const zoomed = await view(page);
    close(zoomed.zoom, 1.1);
    close(zoomed.x, -10);
    close(zoomed.y, -5);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => document.querySelector('.tk-board__zoom-value')!.textContent === '100%');
    const back = await view(page);
    close(back.x, 0);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Shift');
    await page.waitForFunction(() => (JSON.parse(sessionStorage.getItem('design.board')!) as View).x < -50);
    const scrolled = await view(page);
    close(scrolled.x, back.x - 100);
    close(scrolled.y, back.y);
    assert.deepEqual(problems, []);
  });

  test('the keys of the focused canvas move and zoom it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-board__canvas').focus();
    for (const [key, x, y] of [['ArrowLeft', 40, 0], ['ArrowUp', 40, 40], ['ArrowRight', 0, 40], ['ArrowDown', 0, 0]] as const) {
      await page.keyboard.press(key);
      assert.deepEqual(await view(page), { x, y, zoom: 1 });
    }
    await page.keyboard.press('+');
    assert.equal(await percent(page), '120%');
    await page.keyboard.press('=');
    assert.equal(await percent(page), '144%');
    await page.keyboard.press('-');
    assert.equal(await percent(page), '120%');
    // the keys count only on the canvas itself
    await page.locator('.tk-board__name').first().focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('-');
    assert.equal(await percent(page), '120%');
    assert.deepEqual(problems, []);
  });

  test('a drag of 5 px or more moves the plane; under it the plane stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const { x, y } = await emptyPoint(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 4, y);
    assert.deepEqual(await view(page), { x: 0, y: 0, zoom: 1 });
    await page.mouse.move(x - 5, y);
    assert.deepEqual(await view(page), { x: -5, y: 0, zoom: 1 });
    assert.equal(await page.locator('.tk-board__canvas--dragging').count(), 1);
    await page.mouse.move(x - 30, y - 20);
    await page.mouse.up();
    assert.deepEqual(await view(page), { x: -30, y: -20, zoom: 1 });
    assert.equal(await page.locator('.tk-board__canvas--dragging').count(), 0);
    await page.mouse.move(x, y);
    assert.deepEqual(await view(page), { x: -30, y: -20, zoom: 1 });
    assert.deepEqual(problems, []);
  });

  test('a drag over a card opens nothing, a click that did not move opens it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const box = (await card(page, 'Home').locator('.tk-board__preview').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 20);
    await page.mouse.up();
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal((await view(page)).x, 40);
    await page.mouse.click(box.x + 70, box.y + 20);
    await page.waitForURL('**/pages/home/?lang=en');
    assert.deepEqual(problems, []);
  });

  test('the view is kept for the tab; one without a zoom is left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-board__canvas').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('+');
    const kept = await view(page);
    await page.reload();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await view(page), kept);
    assert.equal(await percent(page), '120%');
    await page.evaluate(() => sessionStorage.setItem('design.board', '{"x":9}'));
    await page.reload();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await view(page), { x: 0, y: 0, zoom: 1 });
    assert.deepEqual(problems, []);
  });

  test('a view kept that is not JSON stops the screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/?lang=en', async (p) => { await p.addInitScript(() => {
      if (window === top) sessionStorage.setItem('design.board', 'nope');
    }); });
    await waitForPageError(page, problems);
    assert.equal(await page.locator('[data-shell-appearance]').count(), 0);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "nope" is not valid JSON`]);
  });

  test('a preview is loaded when its card comes near the view', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await p.addInitScript(() => {
      if (window === top) sessionStorage.setItem('design.board', '{"x":0,"y":9000,"zoom":1}');
    }); });
    const frame = card(page, 'Home').locator('iframe');
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await frame.getAttribute('src'), null);
    assert.equal(await frame.getAttribute('data-src'), '/pages/home/?lang=en&shot=1');
    await page.locator('[data-zoom="0"]').click();
    await page.waitForFunction(() => document.querySelector('.tk-board__preview iframe')!.getAttribute('src'));
    assert.equal(await frame.getAttribute('src'), '/pages/home/?lang=en&shot=1');
    assert.deepEqual(problems, []);
  });

  for (const [where, beyond, loaded] of [['just within', -2, true], ['just beyond', 2, false]] as const) {
    test(`a card ${where} 400 px of the view ${loaded ? 'has' : 'has not'} its preview loaded`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const first = await open();
      // where the card sits under the top of the canvas when the plane is not moved
      const offset = await first.page.evaluate(() => {
        const canvas = document.querySelector('.tk-board__canvas')!.getBoundingClientRect();
        return { card: document.querySelector('.tk-board__card')!.getBoundingClientRect().top - canvas.top, height: canvas.height };
      });
      await first.page.close();
      const kept = JSON.stringify({ x: 0, y: offset.height + 400 - offset.card + beyond, zoom: 1 });
      const { page, problems } = await open('?lang=en', async (p) => { await p.addInitScript((value) => {
        if (window === top) sessionStorage.setItem('design.board', value);
      }, kept); });
      await settled(page);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.equal(await card(page, 'Home').locator('iframe').getAttribute('src'), loaded ? '/pages/home/?lang=en&shot=1' : null);
      assert.deepEqual(problems, []);
    });
  }

  /** Opens the move of the page home and picks a space. */
  async function moveHome(page: Page, to: string) {
    await card(page, 'Home').locator('[data-move-space="pages|home|"]').click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Move home to another space');
    await page.locator('[data-move-to]').selectOption(to);
    await page.locator('[data-dialog-value="ok"]').click();
  }
  const MOVE = sent('POST', '/__spaces', { action: 'move', kind: 'pages', id: 'home', from: '', to: 'client' });

  test('a card moved into another space: the screen is loaded again with a note', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await pauseClock(page);
      requests.length = 0;
      const loaded = page.waitForEvent('load');
      await moveHome(page, 'client');
      await loaded;
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(writes(requests), [MOVE]);
      assert.deepEqual(await toastMessages(page), ['Moved into Client (0 text(s) moved with it)']);
      const design = JSON.parse(readDesignFile(world, 'design.json')) as { pages: { id: string; space?: string }[] };
      assert.equal(design.pages.find((item) => item.id === 'home')!.space, 'client');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a move to the same space, or cancelled, writes nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await moveHome(page, '');
    await card(page, 'Home').locator('[data-move-space]').click();
    await page.locator('[data-move-to]').selectOption('client');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  for (const [answer, body, message] of [
    ['with texts moved', { texts: 3 }, 'Moved into Client (3 text(s) moved with it)'],
    ['with texts kept', { texts: 3, kept: ['home.title', 'home.list.count'] }, '2 text(s) already existed in Client: kept there, the old ones stay in the old space (npm run check lists them).'],
    ['with an empty list of kept texts', { texts: 1, kept: [] }, 'Moved into Client (1 text(s) moved with it)'],
  ] as const) {
    test(`a card moved, answered ${answer}: the note says so after the reload`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('?lang=en', (p) => p.route(atPath('/__spaces'), (route) => (route.request().method() === 'POST' ? route.fulfill({ json: body }) : route.fallback())));
      await pauseClock(page);
      const loaded = page.waitForEvent('load');
      await moveHome(page, 'client');
      await loaded;
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), [message]);
      assert.deepEqual(problems, []);
    });
  }

  test('a component moved from its card is moved as a component', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // answered by the test: the example's shell uses this component, so that really moving it would break the design
    const { page, requests, problems } = await open('?lang=en', (p) => p.route(atPath('/__spaces'), (route) => (route.request().method() === 'POST' ? route.fulfill({ json: { texts: 0 } }) : route.fallback())));
    requests.length = 0;
    const loaded = page.waitForEvent('load');
    await card(page, 'button').locator('[data-move-space="components|button|"]').click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Move button to another space');
    await page.locator('[data-move-to]').selectOption('client');
    await page.locator('[data-dialog-value="ok"]').click();
    await loaded;
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'move', kind: 'components', id: 'button', from: '', to: 'client' })]);
    assert.deepEqual(problems, []);
  });

  test('today: the shared button moved into a space is no longer drawn on the shared pages (DT-149)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      // moved through the server: the board's previews, loading while the files move, would make the test unstable
      const origin = originOf(world);
      const answer = await world.context.request.post(`${origin}/__spaces`, { headers: { origin }, data: { action: 'move', kind: 'components', id: 'button', from: '', to: 'client' } });
      assert.equal(answer.status(), 200);
      const { page, problems } = await openScreen(world, '/pages/home/?lang=en&toolbar=none');
      await settled(page);
      assert.equal(await page.evaluate(() => customElements.get('ds-button') === undefined), true);
      assert.equal(await page.locator('ds-button').first().innerHTML(), '');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a move refused: a message and the card stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('?lang=en', (p) => refuse(p, '/__spaces', { method: 'POST' }));
    requests.length = 0;
    await moveHome(page, 'client');
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toastMessages(page), ['Not done: refused']);
    assert.deepEqual(requests, [MOVE]);
    assert.deepEqual(problems, ['status: 400 POST /__spaces']);
  });

  test('today: a move with the server stopped shows no message (DT-134)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('?lang=en', (p) => unreachable(p, '/__spaces', { method: 'POST' }));
    requests.length = 0;
    const failed = page.waitForEvent('pageerror');
    await moveHome(page, 'client');
    await failed;
    assert.equal(await page.locator('.tk-toast').count(), 0);
    assert.deepEqual(requests, [MOVE]);
    assert.deepEqual(problems, ['failed: POST /__spaces net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  test('today: a page id with a quote breaks the addresses of its card (DT-119)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    let preview!: Promise<unknown>;
    const { page, problems } = await open('?lang=en', async (p) => {
      preview = p.waitForResponse((response) => new URL(response.url()).pathname === '/pages/a');
      await changeDesign(p, (design) => design.pages.splice(0, design.pages.length, { id: 'a"b', title: 'Quoted', status: 'draft', validatedOn: null }));
    });
    const quoted = card(page, 'Quoted');
    assert.equal(await quoted.locator('.tk-board__preview').getAttribute('href'), '/pages/a');
    assert.equal(await quoted.locator('iframe').getAttribute('data-src'), '/pages/a');
    assert.equal(await quoted.locator('.tk-board__states').getAttribute('data-states-of'), '/pages/a');
    await preview;
    assert.deepEqual(problems, ['status: 404 GET /pages/a']);
  });
});

const FILTERS_MARKUP = `div.tk-chips.tk-board__filters[aria-label=Filter by status][data-tt-attr=aria-label:board.filter][role=group]
  button.tk-chip[aria-pressed=true][data-filter=all][type=button]
    span
      "All"
    span.tk-chip__count
      "8"
  button.tk-chip[aria-pressed=false][data-filter=draft][type=button]
    span
      "Draft"
    span.tk-chip__count
      "8"
  button.tk-chip[aria-pressed=false][data-filter=review][type=button]
    span
      "In review"
    span.tk-chip__count
      "0"
  button.tk-chip[aria-pressed=false][data-filter=validated][type=button]
    span
      "Validated"
    span.tk-chip__count
      "0"
  button.tk-chip[aria-pressed=false][data-filter=open][type=button]
    svg.tk-icon.tk-icon--sm #1x7w1d4
    span
      "With open comments"
    span.tk-chip__count
      "2"`;

const ZOOM_MARKUP = `div.tk-board__zoom[aria-label=Zoom][data-tt-attr=aria-label:board.zoom][role=group]
  button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Zoom out][data-zoom=-1][title=Zoom out][type=button]
    svg.tk-icon.tk-icon--md #yijmf8
  output.tk-board__zoom-value.tk-mono
    "100%"
  button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Zoom in][data-zoom=1][title=Zoom in][type=button]
    svg.tk-icon.tk-icon--md #oywmdx
  button.tk-button.tk-button--quiet.tk-button--sm[data-zoom=0][type=button]
    svg.tk-icon.tk-icon--md #r0rpnb
    span.tk-button__label
      "Fit"`;

const PICK_MARKUP = `label.tk-board__space-pick
  span.tk-visually-hidden
    "Space"
  svg.tk-icon.tk-icon--sm #vtf1xz
  select.tk-input.tk-input--sm[aria-label=Space][data-board-space]
    option[selected][value=all]
      "Every space"
    option[value]
      "Shared"
    option[value=client]
      "Client"
    option[value=client/web]
      "Client web"`;

const SPACE_TITLE_MARKUP = `h2.tk-board__space-title
  svg.tk-icon.tk-icon--md #g4sfjh
  span
    "Shared"`;

const PAGE_CARD_MARKUP = `article.tk-board__card[data-name=home][data-open=1][data-status=draft]
  a.tk-board__preview[aria-hidden=true][href=/pages/home/?lang=en][tabindex=-1]
    iframe[data-src=/pages/home/?lang=en&shot=1][loading=lazy][tabindex=-1][title=Home]
  div.tk-board__meta
    a.tk-board__name[href=/pages/home/?lang=en]
      "Home"
    a.tk-board__comments[href=/pages/home/?lang=en&mode=comment][title=1 open comments]
      svg.tk-icon.tk-icon--sm #1x7w1d4
      "1"
    span.tk-badge.tk-badge--neutral
      span.tk-badge__dot
      span
        "Draft"
  span.tk-board__states.tk-text-muted[data-states-of=/pages/home/]
    "2 states"
  div.tk-board__quick
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Move to another space][data-move-space=pages|home|][title=Move to another space][type=button]
      svg.tk-icon.tk-icon--md #vtf1xz
    a.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Open in a device][href=/frame/?page=%2Fpages%2Fhome%2F][title=Open in a device]
      svg.tk-icon.tk-icon--md #uj39i5
    a.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Comments of this page][href=/pages/home/?lang=en&mode=comment&panel=comments][title=Comments of this page]
      svg.tk-icon.tk-icon--md #1x7w1d4`;

const COMPONENT_CARD_MARKUP = `article.tk-board__card[data-name=button][data-open=0][data-status=draft]
  a.tk-board__preview[aria-hidden=true][href=/components/button/demo.html?lang=en][tabindex=-1]
    iframe[data-src=/components/button/demo.html?lang=en&shot=1][loading=lazy][tabindex=-1][title=button]
  div.tk-board__meta
    a.tk-board__name[href=/components/button/demo.html?lang=en]
      "button"
    span.tk-badge.tk-badge--neutral
      span.tk-badge__dot
      span
        "Draft"
  div.tk-board__quick
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Move to another space][data-move-space=components|button|][title=Move to another space][type=button]
      svg.tk-icon.tk-icon--md #vtf1xz
    a.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Open in a device][href=/frame/?page=%2Fcomponents%2Fbutton%2Fdemo.html][title=Open in a device]
      svg.tk-icon.tk-icon--md #uj39i5
    a.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Comments of this page][href=/components/button/demo.html?lang=en&mode=comment&panel=comments][title=Comments of this page]
      svg.tk-icon.tk-icon--md #1x7w1d4`;

const SPEC_CARD_MARKUP = `article.tk-board__card[data-name=design specification][data-open=0][data-status=spec]
  a.tk-board__preview[aria-hidden=true][href=/spec/?lang=en][tabindex=-1]
    iframe[data-src=/spec/?lang=en&shot=1][loading=lazy][tabindex=-1][title=Design specification]
  div.tk-board__meta
    a.tk-board__name[href=/spec/?lang=en]
      "Design specification"`;
