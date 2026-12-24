// The floating toolbar of a design page as it behaves today (DT-19b, P0): the four modes (click, key, URL, the tab), what it
// holds, moving it, its menu and its intro card. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, openScreen, originOf, pauseClock, prepareDesign, resetDesign, seedStorage, sent, settled, sorted, storageOf, toastMessages, unreadable, useScreens, waitForPageError, writes } from './helpers/screens.mts';

const HOME = '/pages/home/';
const MODES = ['preview', 'edit', 'measure', 'comment'];
const PANELS: Record<string, string[]> = { preview: [], edit: ['Layers', 'Inspector'], measure: ['Measure'], comment: ['Comments'] };

describe('the floating toolbar', () => {
  const world = useScreens(prepareDesign);

  async function open(path = `${HOME}?lang=en`, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('html[data-ready]').waitFor();
    return opened;
  }
  const bar = (page: Page) => page.locator('.tk-floating-toolbar');
  const modeButton = (page: Page, mode: string) => page.locator(`.tk-floating-toolbar [data-mode="${mode}"]`);
  const panels = (page: Page) => page.locator('.tk-dock .tk-panel').evaluateAll((found) => found.map((panel) => panel.getAttribute('aria-label')!));
  const query = (page: Page) => new URL(page.url()).search;
  const kept = (page: Page) => page.evaluate(() => sessionStorage.getItem('design.mode'));
  // the mode shown: the pressed button, the attribute the overlays read (absent until a first change), the panels
  async function assertMode(page: Page, mode: string) {
    await page.waitForFunction((wanted) => (document.documentElement.dataset.tkMode ?? 'preview') === wanted, mode);
    for (const title of PANELS[mode]!) await page.locator(`.tk-dock .tk-panel[aria-label="${title}"]`).waitFor({ state: 'attached', timeout: 5000 });
    assert.deepEqual(await panels(page), PANELS[mode]);
    assert.deepEqual(await page.locator('.tk-floating-toolbar [data-mode]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-pressed'))), MODES.map((id) => String(id === mode)));
    assert.equal(await page.locator('.tk-floating-toolbar__save').isVisible(), mode === 'edit');
  }
  // where the toolbar is, and the place kept
  const corner = async (page: Page) => {
    const box = (await bar(page).boundingBox())!;
    return { x: Math.round(box.x), y: Math.round(box.y) };
  };
  const place = async (page: Page) => (await storageOf(page))['design.toolbar-place'];
  async function drag(page: Page, handle: string, dx: number, dy: number) {
    const box = (await page.locator(handle).boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
    await page.mouse.up();
  }

  test('what it asks and what it shows on a page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    assert.deepEqual(sorted(requests), sorted(['/design.json', '/__spaces', '/i18n/en.json', '/lib/i18n/en.json', '/__comments'].map(get)));
    assert.equal(await bar(page).getAttribute('role'), 'toolbar');
    assert.equal(await bar(page).getAttribute('aria-label'), 'Design toolbar');
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.equal(await page.locator('.tk-floating-toolbar__page').textContent(), 'Home');
    assert.equal(await page.locator('.tk-floating-toolbar__page').getAttribute('href'), '/?lang=en');
    assert.deepEqual(await page.locator('[data-state-select] option').allTextContents(), ['default', 'empty']);
    assert.equal(await page.locator('.tk-floating-toolbar__badge').textContent(), '1');
    assert.equal(await page.locator('[data-page-comments]').getAttribute('aria-label'), 'Comments of this page (1 open)');
    assert.equal(await page.locator('.tk-floating-toolbar a[aria-label="Open in a device"]').getAttribute('href'), '/frame/?page=%2Fpages%2Fhome%2F');
    await assertMode(page, 'preview');
    assert.equal(await kept(page), null);
    assert.deepEqual(problems, []);
  });

  test('the name it gives a component demo and a spec page, without badge when nothing is open', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const demo = await open('/components/button/demo.html?lang=en');
    assert.equal(await demo.page.locator('.tk-floating-toolbar__page').textContent(), 'button');
    assert.equal(await demo.page.locator('.tk-floating-toolbar__badge').count(), 0);
    const spec = await open('/client/spec/?lang=en');
    assert.equal(await spec.page.locator('.tk-floating-toolbar__page').textContent(), 'Design specification');
    assert.deepEqual([...demo.problems, ...spec.problems], []);
  });

  test('a mode picked by click: the panels, the URL and the tab follow; the close button of each panel goes back to Preview', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    for (const mode of ['edit', 'measure', 'comment']) {
      await modeButton(page, mode).click();
      await assertMode(page, mode);
      assert.equal(query(page), `?lang=en&mode=${mode}`);
      assert.equal(await kept(page), mode);
      await page.locator('.tk-dock--right [data-close-mode]').click();
      await assertMode(page, 'preview');
      assert.equal(query(page), '?lang=en');
      assert.equal(await kept(page), 'preview');
    }
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('a mode picked by its key, Escape goes back to Preview, and a key typed in a field or with a modifier does nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    for (const [key, mode] of [['e', 'edit'], ['m', 'measure'], ['c', 'comment'], ['Escape', 'preview'], ['E', 'edit'], ['p', 'preview']] as const) {
      await page.keyboard.press(key);
      await assertMode(page, mode);
    }
    await page.keyboard.press('Control+e');
    await page.keyboard.press('Alt+m');
    await page.locator('[data-state-select]').focus();
    await page.keyboard.press('c');
    await assertMode(page, 'preview');
    assert.deepEqual(problems, []);
  });

  test('the single-key shortcuts turned off in the preferences', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-keys': 'off' });
    const { page, problems } = await open();
    for (const key of ['e', '.', ']', '?']) await page.keyboard.press(key);
    await assertMode(page, 'preview');
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.equal(query(page), '?lang=en');
    assert.deepEqual(problems, []);
  });

  test('the mode asked by the URL, the older parameters included', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    for (const [asked, mode, shown] of [
      ['mode=edit', 'edit', '?lang=en&mode=edit'],
      ['mode=measure', 'measure', '?lang=en&mode=measure'],
      ['edit=1', 'edit', '?lang=en&mode=edit'],
      ['measure=1', 'measure', '?lang=en&mode=measure'],
      ['comment-mode=1', 'comment', '?lang=en&mode=comment'],
      ['comment=C-001', 'comment', '?lang=en&comment=C-001&mode=comment'],
      ['mode=nothing', 'preview', '?lang=en&mode=nothing'],
    ] as const) {
      const { page, problems } = await open(`${HOME}?lang=en&${asked}`);
      if (asked === 'comment=C-001') await page.locator('.tk-dock .tk-panel[aria-label="Comment"]').waitFor();
      else await assertMode(page, mode);
      assert.equal(query(page), shown, asked);
      assert.deepEqual(problems, []);
      await page.close();
    }
  });

  test('the mode is kept for the tab, and ?toolbar=collapsed starts collapsed in Preview whatever the tab kept', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await modeButton(page, 'measure').click();
    await assertMode(page, 'measure');
    await page.goto(`${originOf(world)}/pages/settings/?lang=en`);
    await page.locator('html[data-ready]').waitFor();
    await assertMode(page, 'measure');
    assert.equal(query(page), '?lang=en&mode=measure');
    await page.goto(`${originOf(world)}${HOME}?lang=en&toolbar=collapsed`);
    await page.locator('html[data-ready]').waitFor();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), null);
    assert.equal(await kept(page), 'measure'); // the tab still keeps the last mode picked
    assert.equal(await page.locator('.tk-coach').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('?toolbar=none shows no toolbar and asks neither its texts nor the comments', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open(`${HOME}?lang=en&toolbar=none&mode=edit`);
    assert.equal(await page.locator('.tk-host').count(), 0);
    assert.deepEqual(sorted(requests), sorted(['/design.json', '/__spaces', '/i18n/en.json'].map(get)));
    assert.deepEqual(problems, []);
  });

  test('back and forth between the modes: each action still acts once', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      await world.context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const { page, requests, problems } = await open();
      const switchTo = async (mode: string) => {
        await modeButton(page, mode).click();
        await assertMode(page, mode);
      };
      for (const mode of ['edit', 'comment', 'edit', 'measure', 'comment', 'measure', 'edit', 'comment']) await switchTo(mode);
      await pauseClock(page);
      // Comment: one composer added by one click, one request by one send
      await page.evaluate(() => {
        const seen = window as unknown as { composers: number };
        seen.composers = 0;
        new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
          if (node instanceof Element && node.matches('.tk-comment-mode__composer')) seen.composers += 1;
        }))).observe(document.querySelector('.tk-host')!.shadowRoot!, { childList: true, subtree: true });
      });
      requests.length = 0;
      await page.locator('h1').click();
      assert.equal(await page.evaluate(() => (window as unknown as { composers: number }).composers), 1);
      assert.equal(await page.locator('.tk-overlay-box--selected:visible').count(), 0);
      assert.equal(await page.locator('.tk-measure').count(), 0);
      await page.locator('.tk-comment-mode__composer textarea').fill('Once');
      await page.locator('.tk-comment-mode__composer [data-send]').click();
      await page.locator('.tk-toast').waitFor();
      await settled(page);
      assert.deepEqual(writes(requests).map((request) => [request.method, request.path]), [['POST', '/__comments']]);
      // Edit: one request by one save, one change taken back by one Ctrl Z
      await switchTo('edit');
      await page.locator('.home__header').click({ position: { x: 300, y: 5 } });
      await page.locator('.tk-edit-mode__text p', { hasText: 'Reading the texts…' }).first().waitFor({ state: 'detached' });
      const pick = async (property: string, value: string) => {
        await page.locator(`[data-picker="${property}"]`).click();
        await page.locator(`[data-list="${property}"] [data-value="${value}"]`).click();
      };
      await pick('gap', 'var(--space-lg)');
      requests.length = 0;
      await page.locator('[data-toolbar-save]').click();
      await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
      await settled(page);
      assert.deepEqual(writes(requests), [sent('PATCH', '/__styles', { file: 'pages/home/page.css', selector: '.home__header', property: 'gap', value: 'var(--space-lg)' })]);
      await pick('gap', 'var(--space-sm)');
      await pick('flex-wrap', 'nowrap');
      await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('Control+z');
      assert.equal(await page.locator('.tk-floating-toolbar__save').getAttribute('data-unsaved'), '1');
      await page.locator('[data-toolbar-discard]').click();
      // Measure: one copy by one click, one Escape unpins and stays in the mode
      await switchTo('measure');
      await page.evaluate(() => {
        const seen = window as unknown as { copies: number };
        seen.copies = 0;
        navigator.clipboard.writeText = async () => { seen.copies += 1; };
      });
      await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
      await page.locator('[data-copy-css]').click();
      await page.locator('.tk-toast', { hasText: 'CSS copied' }).waitFor();
      assert.equal(await page.evaluate(() => (window as unknown as { copies: number }).copies), 1);
      assert.deepEqual(await toastMessages(page), ['CSS copied']);
      await page.keyboard.press('Escape');
      await settled(page);
      await assertMode(page, 'measure');
      assert.equal(await page.locator('.tk-dock--right .tk-empty-state h3').textContent(), 'Nothing pinned');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('collapsed by the button, the round button and ".", the focus following', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const restore = page.locator('.tk-floating-toolbar__restore');
    const collapse = page.locator('.tk-floating-toolbar [data-toolbar-toggle]:not(.tk-floating-toolbar__restore)');
    const focused = () => page.evaluate(() => document.querySelector('.tk-host')!.shadowRoot!.activeElement?.getAttribute('aria-label'));
    await collapse.click();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.equal(await focused(), 'Show the toolbar');
    await restore.click();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.equal(await focused(), 'Hide the toolbar');
    await page.keyboard.press('.');
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    await page.keyboard.press('.');
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.equal((await storageOf(page))['design.toolbar-collapsed'], undefined);
    assert.deepEqual(problems, []);
  });

  test('kept collapsed and at the top by the preferences', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-collapsed': '1', 'design.toolbar-position': 'top' });
    const { page, problems } = await open();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.equal(await bar(page).getAttribute('class'), 'tk-floating-toolbar tk-floating-toolbar--top');
    assert.equal(await page.locator('.tk-coach').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the state is chosen in the list or with "[" and "]": the page is loaded again in it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en');
    const shows = async (state: string, act: () => Promise<unknown>) => {
      const loaded = page.waitForEvent('load');
      await act();
      await loaded;
      await page.locator('html[data-ready]').waitFor();
      assert.equal(query(page), `?lang=en&state=${state}`);
      assert.equal(await page.locator('body').getAttribute('data-state'), state);
      assert.equal(await page.locator('[data-state-select]').inputValue(), state);
    };
    await shows('empty', () => page.locator('[data-state-select]').selectOption('empty'));
    await shows('confirm', () => page.keyboard.press(']'));
    await shows('default', () => page.keyboard.press(']'));
    await shows('confirm', () => page.keyboard.press('['));
    assert.deepEqual(problems, []);
  });

  test('a page with one state ignores "["', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/settings/?lang=en');
    // a page loaded again would lose the mark
    await page.evaluate(() => void ((window as unknown as { mark: boolean }).mark = true));
    await page.keyboard.press('[');
    await page.keyboard.press(']');
    await settled(page);
    assert.equal(await page.evaluate(() => (window as unknown as { mark?: boolean }).mark), true);
    assert.equal(query(page), '?lang=en');
    assert.deepEqual(problems, []);
  });

  test('the View menu opens and closes: its button again, a click on the page, the menu itself stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const button = page.locator('[data-toolbar-menu]');
    const menu = page.locator('.tk-floating-toolbar__menu');
    const assertOpen = async (open: boolean) => {
      assert.equal(await menu.isVisible(), open);
      assert.equal(await button.getAttribute('aria-expanded'), String(open));
    };
    await assertOpen(false);
    await button.click();
    await assertOpen(true);
    await menu.locator('.tk-eyebrow').click();
    await assertOpen(true);
    await button.click();
    await assertOpen(false);
    await button.click();
    await page.mouse.click(5, 5);
    await assertOpen(false);
    assert.equal(await menu.locator('a[href="/preferences/"]').textContent(), 'Toolkit preferences');
    assert.deepEqual(await menu.locator('[data-design-lang] option').allTextContents(), ['English', 'Français']);
    assert.deepEqual(await menu.locator('[data-theme-preview] option').allTextContents(), ['Base · application', 'Night']);
    assert.equal(await menu.locator('[data-toolkit-lang-select]').inputValue(), 'en');
    assert.deepEqual(problems, []);
  });

  test('each choice of the View menu is kept in this browser and the page loaded again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(`${HOME}?theme=night`);
    const choose = async (selector: string, value: string) => {
      await page.locator('[data-toolbar-menu]').click();
      const loaded = page.waitForEvent('load');
      await page.locator(selector).selectOption(value);
      await loaded;
      await page.locator('html[data-ready]').waitFor();
    };
    await choose('[data-design-lang]', 'fr');
    assert.deepEqual(await storageOf(page), { 'design.lang': 'fr' });
    assert.equal(query(page), '?theme=night&lang=fr');
    await choose('[data-theme-preview]', 'base');
    assert.deepEqual(await storageOf(page), { 'design.lang': 'fr', 'design.theme': 'base' });
    assert.equal(query(page), '?lang=fr');
    assert.equal(await page.locator('html').getAttribute('data-theme'), null);
    await choose('[data-theme-preview]', 'night');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'night');
    await choose('[data-toolkit-lang-select]', 'fr');
    assert.deepEqual(await storageOf(page), { 'design.lang': 'fr', 'design.theme': 'night', 'design.toolkit-lang': 'fr' });
    assert.equal(await modeButton(page, 'edit').locator('.tk-floating-toolbar__mode-label').textContent(), 'Modifier');
    assert.deepEqual(problems, []);
  });

  test('the shortcuts open by the menu and by "?", and the mode keys wait while the dialog is open', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-toolbar-menu]').click();
    await page.locator('[data-shortcuts]').click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Keyboard shortcuts');
    assert.equal(await page.locator('.tk-floating-toolbar__menu').isVisible(), false);
    await page.keyboard.press('e');
    await assertMode(page, 'preview');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    await page.keyboard.press('?');
    await page.locator('.tk-dialog__heading').waitFor();
    assert.deepEqual(problems, []);
  });

  test('the comments button turns the Comment mode on with the list of the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-page-comments]').click();
    await assertMode(page, 'comment');
    await page.locator('[data-page-comments]').click();
    await assertMode(page, 'comment');
    assert.deepEqual(problems, []);
  });

  test('dragged by its grip it stays in the window and its place is kept; under 4 px nothing moves', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const grip = '[data-toolbar-grip]';
    await drag(page, grip, 2, 2);
    assert.equal(await place(page), undefined);
    await drag(page, grip, 3, 0);
    assert.equal(await place(page), undefined);
    const initial = await corner(page);
    await drag(page, grip, 4, 0);
    assert.equal(await place(page), JSON.stringify({ x: initial.x + 4, y: initial.y }));
    const start = await corner(page);
    await drag(page, grip, 100 - start.x, 100 - start.y);
    assert.equal(await place(page), '{"x":100,"y":100}');
    assert.deepEqual(await corner(page), { x: 100, y: 100 });
    assert.equal(await bar(page).getAttribute('class'), 'tk-floating-toolbar tk-floating-toolbar--placed tk-floating-toolbar--upper');
    await drag(page, grip, -2000, -2000);
    assert.equal(await place(page), '{"x":8,"y":8}');
    await drag(page, grip, 3000, 3000);
    const box = (await bar(page).boundingBox())!;
    assert.equal(Math.round(box.x + box.width), 1272);
    assert.equal(Math.round(box.y + box.height), 712);
    assert.equal(await bar(page).getAttribute('class'), 'tk-floating-toolbar tk-floating-toolbar--placed');
    assert.deepEqual(problems, []);
  });

  test('moved by the arrow keys on the grip, put back by Home and by a double click', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const grip = page.locator('[data-toolbar-grip]');
    const initial = await corner(page);
    await drag(page, '[data-toolbar-grip]', 100 - initial.x, 100 - initial.y);
    await grip.focus();
    for (const [key, kept] of [['ArrowLeft', '{"x":84,"y":100}'], ['Shift+ArrowRight', '{"x":148,"y":100}'], ['ArrowDown', '{"x":148,"y":116}'], ['ArrowUp', '{"x":148,"y":100}']] as const) {
      await page.keyboard.press(key);
      assert.equal(await place(page), kept, key);
    }
    await page.keyboard.press('Home');
    assert.equal(await place(page), undefined);
    assert.deepEqual(await corner(page), initial);
    assert.equal(await bar(page).getAttribute('class'), 'tk-floating-toolbar');
    await drag(page, '[data-toolbar-grip]', 50, -50);
    await grip.dblclick();
    assert.equal(await place(page), undefined);
    assert.deepEqual(await corner(page), initial);
    assert.deepEqual(problems, []);
  });

  test('a place kept is applied at load, pushed inside a narrower window and given back by a wider one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-place': '{"x":300,"y":200}' });
    const { page, problems } = await open();
    await page.waitForFunction(() => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-floating-toolbar')!.style.visibility === '');
    assert.deepEqual(await corner(page), { x: 300, y: 200 });
    await page.setViewportSize({ width: 1280, height: 150 });
    await page.waitForFunction(() => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-floating-toolbar')!.style.top !== '200px');
    // pushed up to 8 px from the bottom of the window
    assert.equal((await corner(page)).y, Math.round(150 - 8 - (await bar(page).boundingBox())!.height));
    assert.equal(await place(page), '{"x":300,"y":200}');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForFunction(() => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-floating-toolbar')!.style.top === '200px');
    assert.deepEqual(problems, []);
  });

  test('the round button dragged moves the toolbar without opening it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-collapsed': '1' });
    const { page, problems } = await open();
    const start = await corner(page);
    await drag(page, '.tk-floating-toolbar__restore', -200, -200);
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.equal(await place(page), JSON.stringify({ x: start.x - 200, y: start.y - 200 }));
    await page.locator('.tk-floating-toolbar__restore').click();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.deepEqual(problems, []);
  });

  test('the intro card shows until "Got it"', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await page.locator('.tk-coach').getAttribute('aria-label'), 'Everything for this page is here');
    assert.equal(await page.locator('.tk-coach h2').textContent(), 'Everything for this page is here');
    await page.locator('[data-coach-ok]').click();
    assert.equal(await page.locator('.tk-coach').count(), 0);
    assert.deepEqual(await storageOf(page), { 'design.toolbar-intro': 'seen' });
    await page.reload();
    await page.locator('html[data-ready]').waitFor();
    assert.equal(await page.locator('.tk-coach').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('an unreadable list of comments leaves the page without toolbar and never ready, with an error nobody catches', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, `${HOME}?lang=en`, (p) => unreadable(p, '/__comments'));
    await waitForPageError(page, problems);
    assert.equal(await bar(page).count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-ready'), null);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  test('a dialog opened over the page follows its mode and has no toolbar', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en');
    await modeButton(page, 'measure').click();
    await assertMode(page, 'measure');
    await page.keyboard.press('Escape');
    await assertMode(page, 'preview');
    await page.locator('[data-overlay]').click();
    const frame = page.frameLocator('iframe.design-overlay');
    await frame.locator('html[data-ready]').waitFor();
    assert.equal(await frame.locator('.tk-floating-toolbar').count(), 0);
    assert.equal(await frame.locator('html').getAttribute('data-tk-mode'), null);
    // the keys reach the toolbar once the focus is back on the page
    await page.locator('.tk-floating-toolbar__page').focus();
    await page.keyboard.press('c');
    await frame.locator('.tk-dock .tk-panel[aria-label="Comments"]').waitFor();
    assert.equal(await frame.locator('html').getAttribute('data-tk-mode'), 'comment');
    await page.keyboard.press('p');
    await frame.locator('.tk-dock').waitFor({ state: 'detached' });
    assert.equal(await frame.locator('html').getAttribute('data-tk-mode'), 'preview');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('design.mode')), 'preview');
    assert.deepEqual(problems, []);
  });

  test('?toolbar=collapsed with a mode asked starts collapsed in that mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(`${HOME}?lang=en&toolbar=collapsed&mode=edit`);
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'edit');
    await page.locator('.tk-dock .tk-panel[aria-label="Inspector"]').waitFor();
    assert.deepEqual(await panels(page), PANELS.edit);
    assert.deepEqual(problems, []);
  });

  test('a place kept without numbers is ignored', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-place': '{"x":"300","y":null}' });
    const { page, problems } = await open();
    assert.equal(await bar(page).getAttribute('class'), 'tk-floating-toolbar');
    assert.equal(await bar(page).getAttribute('style'), null);
    assert.equal(await place(page), '{"x":"300","y":null}');
    assert.deepEqual(problems, []);
  });

  test('the View menu of a toolbar moved to the edge stays inside the window', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-coach-ok]').click();
    await drag(page, '[data-toolbar-grip]', -2000, -2000);
    const menu = page.locator('.tk-floating-toolbar__menu');
    await page.setViewportSize({ width: 400, height: 720 });
    await page.locator('[data-toolbar-menu]').click();
    const box = (await menu.boundingBox())!;
    assert.deepEqual([Math.round(box.x), await menu.evaluate((element) => (element as HTMLElement).style.translate !== '')], [8, true]);
    assert.deepEqual(problems, []);
  });
});
