// Conditions of the floating toolbar that screen-toolbar does not name (CR-136), pinned before it moved to
// lib/details/screens/toolbar/. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { overlayFocused } from './helpers/overlay.mts';
import { changeDesign, holdAnswer, openScreen, originOf, prepareDesign, seedStorage, settled, storageOf, useScreens } from './helpers/screens.mts';

const HOME = '/pages/home/';

function prepare(dir: string) {
  prepareDesign(dir);
  mkdirSync(join(dir, 'ui/pages/fields'), { recursive: true });
  writeFileSync(join(dir, 'ui/pages/fields/index.html'), `<!doctype html>
<html lang="en"><head><link rel="stylesheet" href="/tokens/tokens.css"><script type="module" src="/lib/runtime.js"></script></head>
<body><input id="input"><textarea id="textarea"></textarea><div id="editable" contenteditable="true">text</div></body></html>
`);
}

describe('the conditions of the floating toolbar', () => {
  const world = useScreens(prepare);

  async function open(path = `${HOME}?lang=en`, before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('html[data-ready]').waitFor();
    return opened;
  }
  const bar = (page: Page) => page.locator('.tk-floating-toolbar');
  const grip = (page: Page) => page.locator('[data-toolbar-grip]');
  const menu = (page: Page) => page.locator('.tk-floating-toolbar__menu');
  const mode = (page: Page) => page.locator('html').getAttribute('data-tk-mode');
  const place = async (page: Page) => (await storageOf(page))['design.toolbar-place'];
  const centre = async (page: Page, selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /**
   * Keeps in window.<list> whether each event of these types was prevented once every listener ran. With `capture` it sees an
   * event that a listener stops.
   */
  const watch = (page: Page, types: string[], list = 'prevented', capture = false) => page.evaluate(([names, kept, first]) => {
    const seen: [string, boolean][] = [];
    (window as unknown as Record<string, unknown>)[kept] = seen;
    names.forEach((name) => addEventListener(name, (event) => setTimeout(() => seen.push([(event as KeyboardEvent).key ?? name, event.defaultPrevented])), first));
  }, [types, list, capture] as const);
  const prevented = async (page: Page, list = 'prevented') => {
    await page.evaluate(() => new Promise((done) => setTimeout(done)));
    return page.evaluate((kept) => (window as unknown as Record<string, [string, boolean][]>)[kept]!, list);
  };

  test('a page that is not in the design is named by its path; the icon of the shortcut tab is added', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/fields/?lang=en');
    assert.equal(await page.locator('.tk-floating-toolbar__page').textContent(), '/pages/fields/');
    assert.equal(await page.locator('head link[rel="icon"][href="/lib/favicon.svg"]').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('a design without theme has no theme list, and a language no browser names is listed by its code', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(`${HOME}?lang=en`, (p) => changeDesign(p, (design) => {
      delete design.themes;
      design.languages.push('a_b');
    }));
    assert.equal(await page.locator('[data-theme-preview]').count(), 0);
    assert.deepEqual(await page.locator('[data-design-lang] option').allTextContents(), ['English', 'Français', 'a_b']);
    assert.deepEqual(problems, []);
  });

  test('a key typed in a field or with Meta does nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/fields/?lang=en');
    for (const id of ['input', 'textarea', 'editable']) {
      await page.locator(`#${id}`).focus();
      await page.keyboard.press('e');
    }
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('Meta+e');
    await settled(page);
    assert.equal(await mode(page), null);
    assert.equal(await page.locator('.tk-dock').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('only the key of a mode is prevented', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await watch(page, ['keydown']);
    for (const key of ['.', '.', 'x', 'Escape', 'm']) await page.keyboard.press(key);
    assert.deepEqual(await prevented(page), [['.', false], ['.', false], ['x', false], ['Escape', false], ['m', true]]);
    assert.deepEqual(problems, []);
  });

  test('on the grip the arrows and Home are prevented and do not reach the page; elsewhere in the toolbar they move nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await watch(page, ['keydown']);
    await watch(page, ['keydown'], 'captured', true);
    await grip(page).focus();
    for (const key of ['ArrowLeft', 'Home', 'x']) await page.keyboard.press(key);
    // the arrow stops at the toolbar: the listener of the page never gets it
    assert.deepEqual(await prevented(page), [['Home', true], ['x', false]]);
    assert.deepEqual(await prevented(page, 'captured'), [['ArrowLeft', true], ['Home', true], ['x', false]]);
    await page.locator('.tk-floating-toolbar__page').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await place(page), undefined);
    assert.deepEqual(problems, []);
  });

  test('the arrows move the toolbar by its round button too', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-collapsed': '1' });
    const { page, problems } = await open();
    const box = (await bar(page).boundingBox())!;
    await page.locator('.tk-floating-toolbar__restore').focus();
    await page.keyboard.press('ArrowUp');
    assert.equal(JSON.parse((await place(page))!).y, Math.round(box.y) - 16);
    assert.deepEqual(problems, []);
  });

  test('a press on the grip is prevented, the right button and another pointer move nothing, a double click elsewhere keeps the place', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await watch(page, ['pointerdown', 'pointermove']);
    const from = await centre(page, '[data-toolbar-grip]');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(from.x - 100, from.y - 100);
    await page.mouse.up({ button: 'right' });
    assert.equal(await place(page), undefined);
    assert.deepEqual((await prevented(page)).filter(([name]) => name === 'pointerdown'), [['pointerdown', false]]);
    await page.evaluate(() => void (window as unknown as { prevented: unknown[] }).prevented.splice(0));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // a move and a release of another pointer are not the drag's
    await page.evaluate(() => {
      dispatchEvent(new PointerEvent('pointermove', { pointerId: 77, clientX: 10, clientY: 10, bubbles: true, cancelable: true }));
      dispatchEvent(new PointerEvent('pointerup', { pointerId: 77, bubbles: true }));
    });
    assert.equal(await place(page), undefined);
    await page.mouse.move(from.x - 100, from.y - 100);
    assert.equal(await bar(page).evaluate((element) => element.classList.contains('tk-floating-toolbar--moving')), true);
    await page.mouse.up();
    assert.equal(await bar(page).evaluate((element) => element.classList.contains('tk-floating-toolbar--moving')), false);
    const kept = await place(page);
    assert.notEqual(kept, undefined);
    // prevented: the press on the grip and the move of the drag, not the moves before it nor those of another pointer
    const seen = await prevented(page);
    assert.deepEqual(seen.filter(([name]) => name === 'pointerdown'), [['pointerdown', true]]);
    // the approach to the grip, the move of the other pointer, the move of the drag
    assert.deepEqual(seen.filter(([name]) => name === 'pointermove').map(([, done]) => done), [false, false, true]);
    await page.locator('.tk-floating-toolbar__page span').dispatchEvent('dblclick');
    assert.equal(await place(page), kept);
    await page.evaluate(() => void (window as unknown as { prevented: unknown[] }).prevented.splice(0));
    await page.locator('.tk-floating-toolbar__divider').first().click();
    assert.deepEqual((await prevented(page)).filter(([name]) => name === 'pointerdown'), [['pointerdown', false]]);
    assert.deepEqual(problems, []);
  });

  test('a cancelled drag ends it, and the next click on the round button opens the toolbar', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-collapsed': '1' });
    const { page, problems } = await open();
    const from = await centre(page, '.tk-floating-toolbar__restore');
    await page.evaluate(() => addEventListener('pointerdown', (event) => ((window as unknown as { pointer: number }).pointer = event.pointerId), true));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 100, from.y - 100);
    await page.evaluate(() => dispatchEvent(new PointerEvent('pointercancel', { pointerId: (window as unknown as { pointer: number }).pointer })));
    const kept = await place(page);
    await page.mouse.move(from.x - 200, from.y - 200);
    assert.equal(await place(page), kept);
    await page.mouse.up();
    await page.locator('.tk-floating-toolbar__restore').click();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'false');
    assert.deepEqual(problems, []);
  });

  test('the View menu: the grip keeps it, a drag and the rest of the toolbar close it, a click on the page closes it in a mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-coach-ok]').click();
    const button = page.locator('[data-toolbar-menu]');
    await button.click();
    await grip(page).click();
    assert.equal(await menu(page).isVisible(), true);
    await page.locator('.tk-floating-toolbar__divider').first().dispatchEvent('click');
    assert.equal(await menu(page).isVisible(), false);
    await button.click();
    const from = await centre(page, '[data-toolbar-grip]');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 50, from.y);
    await page.mouse.up();
    assert.equal(await menu(page).isVisible(), false);
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('m');
    await page.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    await button.click();
    await page.locator('h1').click();
    assert.equal(await menu(page).isVisible(), false);
    assert.deepEqual(problems, []);
  });

  test('in a frame that is no overlay: no intro card and the tab does not keep the mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/settings/?lang=en&toolbar=none');
    await page.evaluate((path) => void (document.body.innerHTML = `<iframe id="framed" src="${path}" style="position: fixed; inset: 0; width: 100%; height: 100%; border: 0"></iframe>`), `${HOME}?lang=en`);
    const frame = page.frameLocator('#framed');
    await frame.locator('html[data-ready]').waitFor();
    assert.equal(await frame.locator('.tk-coach').count(), 0);
    await frame.locator('[data-mode="measure"]').click();
    await frame.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.getItem('design.mode')), null);
    assert.deepEqual(problems, []);
  });

  test('a dialog keeps its address when its mode changes, and ignores a message without mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en');
    await page.locator('[data-overlay]').click();
    const frame = page.frameLocator('iframe.design-overlay');
    await frame.locator('html[data-ready]').waitFor();
    const html = frame.locator('html');
    const address = () => html.evaluate(() => location.search);
    const asked = await address();
    await html.evaluate(() => {
      dispatchEvent(new MessageEvent('message', { origin: location.origin, data: null }));
      dispatchEvent(new MessageEvent('message', { origin: location.origin, data: {} }));
    });
    await overlayFocused(page);
    await page.locator('.tk-floating-toolbar__page').focus();
    await page.keyboard.press('c');
    await frame.locator('.tk-dock .tk-panel[aria-label="Comments"]').waitFor();
    assert.equal(await address(), asked);
    assert.deepEqual(problems, []);
  });

  test('an overlay whose page is of another origin starts in Preview', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // its own context: the permission below is for this test only
    const context = await world.browser.newContext({ locale: 'en-US' });
    try {
      // without it the browser blocks a frame of this address in a page served under another name
      await context.grantPermissions(['local-network-access']);
      const page = await context.newPage();
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      // the same server under another name is another origin
      const outer = `${originOf(world).replace('127.0.0.1', 'localhost')}/outer`;
      await page.route(outer, (route) => route.fulfill({ contentType: 'text/html', body: `<iframe id="framed" src="${originOf(world)}/pages/orders/?lang=en&embed=1&state=confirm"></iframe>` }));
      await page.goto(outer);
      const frame = page.frameLocator('#framed');
      await frame.locator('html[data-ready]').waitFor();
      assert.equal(await frame.locator('html').getAttribute('data-tk-mode'), null);
      assert.deepEqual(problems, []);
    } finally {
      await context.close();
    }
  });

  test('after a drag by the grip, the first click on the collapse button collapses', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const from = await centre(page, '[data-toolbar-grip]');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 50, from.y);
    await page.mouse.up();
    await page.locator('.tk-floating-toolbar [data-toolbar-toggle]:not(.tk-floating-toolbar__restore)').click();
    assert.equal(await bar(page).getAttribute('data-collapsed'), 'true');
    assert.deepEqual(problems, []);
  });

  test('a place kept: the toolbar is hidden until its stylesheet is loaded', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-place': '{"x":300,"y":200}' });
    let held: Awaited<ReturnType<typeof holdAnswer>> | undefined;
    let shown: Page | undefined;
    const opening = openScreen(world, `${HOME}?lang=en`, async (p) => {
      shown = p;
      held = await holdAnswer(p, '/lib/runtime.css');
    });
    while (!shown) await new Promise((done) => setTimeout(done, 20));
    await bar(shown).waitFor({ state: 'attached' });
    const visibility = () => bar(shown!).evaluate((element) => (element as HTMLElement).style.visibility);
    assert.equal(await visibility(), 'hidden');
    held!.release();
    const { page, problems } = await opening;
    await page.locator('html[data-ready]').waitFor();
    await page.waitForFunction(() => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-floating-toolbar')!.style.visibility === '');
    const box = (await bar(page).boundingBox())!;
    assert.deepEqual([Math.round(box.x), Math.round(box.y)], [300, 200]);
    assert.deepEqual(problems, []);
  });

  test('opened and collapsed again, a toolbar kept at the right edge stays in the window and keeps its place', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-collapsed': '1', 'design.toolbar-place': '{"x":1200,"y":300}' });
    const { page, problems } = await open();
    await page.waitForFunction(() => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-floating-toolbar')!.style.visibility === '');
    await page.locator('.tk-floating-toolbar__restore').click();
    const wide = (await bar(page).boundingBox())!;
    assert.equal(Math.round(wide.x + wide.width), 1272);
    assert.equal(await place(page), '{"x":1200,"y":300}');
    await page.locator('.tk-floating-toolbar [data-toolbar-toggle]:not(.tk-floating-toolbar__restore)').click();
    assert.equal(Math.round((await bar(page).boundingBox())!.x), 1200);
    assert.deepEqual(problems, []);
  });

  test('the icons of the page, component and collapse button, and the theme of the application marked', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // the drawing of a toolbar icon, next to what /lib/ui.js draws for that name
    const drawn = (page: Page, selector: string, name: string) => page.locator(selector).first().evaluate(async (element, wanted) => {
      const { icon } = await import('/lib/ui.js' as string) as { icon: (name: string) => string };
      const box = document.createElement('div');
      box.innerHTML = icon(wanted);
      return element.querySelector('svg')!.innerHTML === box.querySelector('svg')!.innerHTML;
    }, name);
    const collapse = '.tk-floating-toolbar [data-toolbar-toggle]:not(.tk-floating-toolbar__restore)';
    const bottom = await open(`${HOME}?lang=en`, (p) => changeDesign(p, (design) => (design.theme = 'night')));
    assert.equal(await drawn(bottom.page, '.tk-floating-toolbar__page', 'page'), true);
    assert.equal(await drawn(bottom.page, collapse, 'collapse'), true);
    assert.deepEqual(await bottom.page.locator('[data-theme-preview] option').allTextContents(), ['Base', 'Night · application']);
    await seedStorage(world, { 'design.toolbar-position': 'top' });
    const top = await open('/components/button/demo.html?lang=en');
    assert.equal(await drawn(top.page, '.tk-floating-toolbar__page', 'component'), true);
    assert.equal(await drawn(top.page, collapse, 'expand'), true);
    assert.deepEqual([...bottom.problems, ...top.problems], []);
  });

  test('a menu moved aside is put back with the toolbar', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-coach-ok]').click();
    const from = await centre(page, '[data-toolbar-grip]');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 2000, from.y - 2000);
    await page.mouse.up();
    await page.setViewportSize({ width: 400, height: 720 });
    const button = page.locator('[data-toolbar-menu]');
    await button.click();
    assert.notEqual(await menu(page).evaluate((element) => (element as HTMLElement).style.translate), '');
    await button.click();
    await grip(page).focus();
    await page.keyboard.press('Home');
    await button.click();
    assert.equal(await menu(page).evaluate((element) => (element as HTMLElement).style.translate), '');
    assert.deepEqual(problems, []);
  });

  test('a dialog that is told its mode does not tell the dialogs it holds', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en');
    await page.locator('[data-overlay]').click();
    const frame = page.frameLocator('iframe.design-overlay');
    await frame.locator('html[data-ready]').waitFor();
    const html = frame.locator('html');
    await html.evaluate(() => {
      const inner = document.createElement('iframe');
      inner.className = 'design-overlay';
      document.body.append(inner);
      const seen = window as unknown as { told: number };
      seen.told = 0;
      inner.contentWindow!.postMessage = () => { seen.told += 1; };
      dispatchEvent(new MessageEvent('message', { origin: location.origin, data: { designMode: 'measure' } }));
    });
    await frame.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    assert.equal(await html.evaluate(() => (window as unknown as { told: number }).told), 0);
    assert.deepEqual(problems, []);
  });

  test('/lib/toolbar.js gives the toolbar that runs', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.keyboard.press('m');
    await page.locator('.tk-dock .tk-panel[aria-label="Measure"]').waitFor();
    const found = await page.evaluate(async () => {
      const module = await import('/lib/toolbar.js' as string) as Record<string, () => unknown>;
      return [Object.keys(module).sort(), module.currentMode!()];
    });
    assert.deepEqual(found, [['currentMode', 'setMode', 'startEmbedded', 'startToolbar'], 'measure']);
    assert.deepEqual(problems, []);
  });
});
