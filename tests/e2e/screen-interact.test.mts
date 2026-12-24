// What a click does in a design page as it behaves today (DT-19b, P0: lib/interact): panels, states, languages and the
// dialogs opened over the page. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FrameLocator, Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, prepareDesign, settled, storageOf, useScreens } from './helpers/screens.mts';

const MENU = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page: menu</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <style>
      .dropdown-panel, [data-panel] { width: 200px; height: 100px; }
      .fixed { position: fixed; top: 0; left: 0; }
      #bell, #low, #mid { position: fixed; }
      #mid { top: 100px; left: 600px; width: 40px; height: 20px; }
      #bell { top: 10px; right: 0; width: 40px; height: 20px; }
      #low { bottom: 10px; left: 0; width: 40px; height: 20px; }
      .list { height: 50px; overflow: auto; }
    </style>
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="default other">
    <div><button type="button" data-toggle-panel aria-expanded="false" id="first">First</button><div class="dropdown-panel" hidden id="first-panel"><p>Inside</p><button type="button" data-close-panel>Done</button></div></div>
    <div><button type="button" data-toggle-panel aria-expanded="false" id="second">Second</button><div data-panel hidden id="second-panel">Two</div></div>
    <div><button type="button" data-toggle-panel aria-expanded="false" id="bell">B</button><div data-panel class="fixed" hidden id="bell-panel">Bell</div></div>
    <div><button type="button" data-toggle-panel aria-expanded="false" id="mid">M</button><div class="dropdown-panel fixed" hidden id="mid-panel">Mid</div></div>
    <div><button type="button" data-toggle-panel aria-expanded="false" id="low">L</button><div class="dropdown-panel fixed" hidden id="low-panel">Low</div></div>
    <p id="outside">Outside</p>
    <button type="button" data-goto="other">Go</button>
    <p data-show-in="default" id="now">Default</p>
    <p data-show-in="other" id="then">Other</p>
    <button type="button" data-lang="fr">Fran&ccedil;ais</button>
    <select data-lang-select><option value="en">en</option><option value="fr">fr</option></select>
    <div class="list"><div style="height: 500px">scrolls</div></div>
  </body>
</html>
`;

function prepare(dir: string) {
  prepareDesign(dir);
  mkdirSync(join(dir, 'ui/pages/menu'), { recursive: true });
  writeFileSync(join(dir, 'ui/pages/menu/index.html'), MENU);
  // beside the dialog's own Cancel (the text key on the button), one of the design's buttons (the key on a span inside)
  const orders = join(dir, 'ui/pages/orders/index.html');
  const added = readFileSync(orders, 'utf8')
    .replace('<button type="button" data-i18n="common.cancel"></button>', '$&<ds-button variant="ghost" label="common.cancel"></ds-button><ds-button variant="ghost" label="common.close"></ds-button><button type="button" data-close id="outside-header">Done</button>')
    .replace('<button type="button" data-close>×</button>', '$&<button type="button" id="in-header">Back</button>');
  writeFileSync(orders, added);
}

describe('the interactions of a design page', () => {
  const world = useScreens(prepare);

  async function open(path: string) {
    const opened = await openScreen(world, path);
    await opened.page.locator('html[data-ready]').waitFor();
    return opened;
  }
  const menu = () => open('/pages/menu/?lang=en&toolbar=none');
  const shown = async (page: Page) => {
    const found = [];
    for (const id of ['first', 'second', 'bell', 'mid', 'low']) {
      const visible = await page.locator(`#${id}-panel`).isVisible();
      assert.equal(await page.locator(`#${id}`).getAttribute('aria-expanded'), String(visible), id);
      if (visible) found.push(id);
    }
    return found;
  };

  test('a button opens its panel and closes it, one at a time; a click inside keeps it, outside or "Done" closes it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await menu();
    await page.locator('#first').click();
    assert.deepEqual(await shown(page), ['first']);
    await page.locator('#first').click();
    assert.deepEqual(await shown(page), []);
    await page.locator('#first').click();
    await page.locator('#first-panel p').click();
    assert.deepEqual(await shown(page), ['first']);
    await page.locator('#second').click({ force: true });
    assert.deepEqual(await shown(page), ['second']);
    await page.locator('#outside').click({ force: true });
    assert.deepEqual(await shown(page), []);
    await page.locator('#first').click();
    await page.locator('[data-close-panel]').click();
    assert.deepEqual(await shown(page), []);
    assert.deepEqual(problems, []);
  });

  test('Escape and a scroll close the panels, not a scroll inside one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await menu();
    await page.locator('#first').click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await shown(page), []);
    await page.locator('#first').click();
    await page.locator('#first-panel').evaluate((panel) => panel.dispatchEvent(new Event('scroll')));
    assert.deepEqual(await shown(page), ['first']);
    await page.locator('.list').evaluate((list) => list.dispatchEvent(new Event('scroll')));
    assert.deepEqual(await shown(page), []);
    assert.deepEqual(problems, []);
  });

  test('a fixed panel opens under its button inside the window, a fixed menu above it when there is no room below', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await menu();
    const boxOf = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!;
      return [box.x, box.y, box.width, box.height].map(Math.round);
    };
    await page.locator('#mid').click();
    // with room: its right edge on the button's, 4 px under it
    assert.deepEqual(await boxOf('#mid-panel'), [440, 124, 200, 100]);
    await page.locator('#bell').click();
    // its right edge 8 px from the window's; not a menu, so its top stays
    assert.deepEqual(await boxOf('#bell-panel'), [1072, 0, 200, 100]);
    await page.locator('#low').click();
    assert.deepEqual(await boxOf('#low-panel'), [8, 586, 200, 100]);
    assert.deepEqual(problems, []);
  });

  test('a button of a state shows that state of the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await menu();
    assert.equal(await page.locator('#then').isVisible(), false);
    await page.locator('[data-goto]').click();
    assert.equal(await page.locator('body').getAttribute('data-state'), 'other');
    assert.equal(await page.locator('#now').isVisible(), false);
    assert.equal(await page.locator('#then').isVisible(), true);
    assert.equal(new URL(page.url()).search, '?lang=en&toolbar=none');
    assert.deepEqual(problems, []);
  });

  for (const [how, act] of [
    ['a button', (page: Page) => page.locator('[data-lang="fr"]').click()],
    ['a list', async (page: Page) => { await page.locator('[data-lang-select]').selectOption('fr'); }],
  ] as const) {
    test(`a language chosen by ${how} is kept and the page loaded again in it`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await menu();
      const loaded = page.waitForEvent('load');
      await act(page);
      await loaded;
      await page.locator('html[data-ready]').waitFor();
      assert.equal(new URL(page.url()).search, '?lang=fr&toolbar=none');
      assert.equal(await page.locator('html').getAttribute('lang'), 'fr');
      assert.deepEqual(await storageOf(page), { 'design.lang': 'fr' });
      assert.deepEqual(problems, []);
    });
  }

  for (const [how, close] of [
    ['its close button', (frame: FrameLocator) => frame.locator('.dialog__header [data-close]').click()],
    ['a button of its header without data-close', (frame: FrameLocator) => frame.locator('#in-header').click()],
    ['a button with data-close outside its header', (frame: FrameLocator) => frame.locator('#outside-header').click()],
    ['a Cancel holding its text', (frame: FrameLocator) => frame.locator('ds-button:has([data-i18n="common.cancel"]) button').click()],
    ['a button holding the Close text', (frame: FrameLocator) => frame.locator('ds-button:has([data-i18n="common.close"]) button').click()],
    ['its backdrop', (frame: FrameLocator) => frame.locator('.dialog-backdrop').dispatchEvent('click')],
    ['Escape in it', (frame: FrameLocator) => frame.locator('h2').press('Escape')],
    ['Escape on the page', (_frame: FrameLocator, page: Page) => page.evaluate(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))],
    ['a message of it', (frame: FrameLocator) => frame.locator('html').evaluate(() => parent.postMessage({ designOverlay: 'close' }, location.origin))],
  ] as const) {
    test(`a dialog opened over the page is closed by ${how}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open('/pages/orders/?lang=en');
      await page.locator('[data-overlay]').click();
      const overlay = page.locator('iframe.design-overlay');
      const frame = page.frameLocator('iframe.design-overlay');
      await frame.locator('html[data-ready]').waitFor();
      assert.equal(await overlay.getAttribute('title'), 'Overlay');
      const address = new URL((await overlay.getAttribute('src'))!);
      assert.equal(address.pathname + address.search, '/pages/orders/?state=confirm&embed=1&lang=en');
      assert.equal(await frame.locator('h2').textContent(), 'Cancel this order?');
      assert.equal(await frame.locator('main').count(), 0);
      // the dialog gets the focus once loaded
      await page.waitForFunction(() => document.activeElement?.matches('iframe.design-overlay'));
      await close(frame, page);
      await overlay.waitFor({ state: 'detached' });
      assert.deepEqual(problems, []);
    });
  }

  // posts a message from a frame or the page and waits for the page to have handled it, after those posted before
  async function marked(page: Page, post: () => Promise<unknown>) {
    await page.evaluate(() => {
      (window as unknown as { marker: Promise<void> }).marker = new Promise((done) => addEventListener('message', (event) => event.data === 'marker' && done()));
    });
    await post();
    await page.evaluate(() => (window as unknown as { marker: Promise<void> }).marker);
  }

  async function dialog() {
    const opened = await open('/pages/orders/?lang=en');
    await opened.page.locator('[data-overlay]').click();
    const frame = opened.page.frameLocator('iframe.design-overlay');
    await frame.locator('html[data-ready]').waitFor();
    return { ...opened, frame };
  }

  test('today: a button that carries the Cancel key itself does not close the dialog, only one holding it does (DT-142)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, frame, problems } = await dialog();
    await frame.locator('button[data-i18n="common.cancel"]').click();
    await marked(page, () => frame.locator('html').evaluate(() => parent.postMessage('marker', location.origin)));
    assert.equal(await page.locator('iframe.design-overlay').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('one dialog at a time over the page, and a message of another kind changes nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await dialog();
    await page.locator('[data-overlay]').dispatchEvent('click');
    await marked(page, () => page.evaluate(() => {
      postMessage({ designOverlay: 'open' }, location.origin);
      postMessage('marker', location.origin);
    }));
    await settled(page);
    assert.equal(await page.locator('iframe.design-overlay').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('a close message of another origin changes nothing, the same one of this origin closes the dialog', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await dialog();
    const close = (origin: string | null) => page.evaluate((from) => void dispatchEvent(new MessageEvent('message', { origin: from ?? location.origin, data: { designOverlay: 'close' } })), origin);
    await close('https://other.example');
    assert.equal(await page.locator('iframe.design-overlay').count(), 1);
    await close(null);
    assert.equal(await page.locator('iframe.design-overlay').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a mode message of another origin changes nothing in a dialog, one of this origin changes its mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { frame, problems } = await dialog();
    const html = frame.locator('html');
    const ask = (origin: string | null) => html.evaluate((_element, from) => void dispatchEvent(new MessageEvent('message', { origin: from ?? location.origin, data: { designMode: 'measure' } })), origin);
    await ask('https://other.example');
    assert.equal(await html.getAttribute('data-tk-mode'), null);
    await ask(null);
    await frame.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    assert.equal(await html.getAttribute('data-tk-mode'), 'measure');
    assert.deepEqual(problems, []);
  });

  test('a dialog loaded again takes the mode of the page under it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, frame, problems } = await dialog();
    await page.locator('.tk-floating-toolbar__page').focus();
    await page.keyboard.press('m');
    await frame.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    const inner = (await (await page.locator('iframe.design-overlay').elementHandle())!.contentFrame())!;
    await Promise.all([inner.waitForNavigation(), inner.evaluate(() => location.reload())]);
    await frame.locator('html[data-ready]').waitFor();
    await frame.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    assert.equal(await frame.locator('html').getAttribute('data-tk-mode'), 'measure');
    assert.deepEqual(problems, []);
  });
});
