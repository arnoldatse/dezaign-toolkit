// What the frame takes and shows that screen-frame.test.mts does not look at: an arrow pressed with another button or
// cancelled, the caption kept readable at any zoom, Meta K, and a resize the pointer cancels (DT-183). The tests need Chrome or Edge (or DESIGN_BROWSER): see
// helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, pauseClock, prepareDesign, useScreens } from './helpers/screens.mts';

describe('the details of the frame', () => {
  const world = useScreens(prepareDesign);

  async function open() {
    const opened = await openScreen(world, '/frame/?lang=en');
    await opened.page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent);
    await opened.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
    return opened;
  }
  const width = (page: Page) => page.locator('[data-w]').inputValue();

  test('the right button on an arrow changes nothing, and a cancelled pointer stops the repeat', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pauseClock(page);
    const wider = page.locator('[data-step="w:1"]');
    await wider.click({ button: 'right' });
    assert.equal(await width(page), '1440');
    await wider.hover();
    await page.mouse.down();
    assert.equal(await width(page), '1441');
    await wider.dispatchEvent('pointercancel');
    await page.clock.runFor(1000);
    assert.equal(await width(page), '1441');
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('Meta K focuses the filter of the tree, as Ctrl K does', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const input = page.locator('.tk-design-tree__input');
    const focused = () => input.evaluate((element) => element === document.activeElement);
    assert.equal(await focused(), false);
    await page.keyboard.press('Meta+k');
    assert.equal(await focused(), true);
    assert.deepEqual(problems, []);
  });

  test('today: a pointer cancelled does not end the resize by the handle (DT-183)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const handle = page.locator('.tk-frame__handle');
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await handle.dispatchEvent('pointercancel', { bubbles: true, pointerId: 1 });
    await page.mouse.move(x - 100, y);
    assert.notEqual(await width(page), '1440');
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('the caption undoes the zoom of the device', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-frame__bar [data-zoom="1"]').click();
    const zooms = await page.evaluate(() => ['.tk-frame__device', '.tk-frame__caption'].map((selector) => Number(document.querySelector<HTMLElement>(selector)!.style.zoom)));
    assert.ok(zooms[0]! !== 1 && Math.abs(zooms[0]! * zooms[1]! - 1) < 0.001, zooms.join());
    assert.deepEqual(problems, []);
  });

  test('a press on an arrow leaves the focus to the field, a press on the handle is taken from the browser', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const field = page.locator('[data-w]');
    await field.focus();
    await page.locator('[data-step="w:1"]').hover();
    await page.mouse.down();
    await page.mouse.up();
    assert.equal(await field.evaluate((element) => element === document.activeElement), true);
    const prevented = await page.locator('.tk-frame__handle').evaluate((handle) => {
      const event = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
      handle.dispatchEvent(event);
      dispatchEvent(new PointerEvent('pointerup'));
      return event.defaultPrevented;
    });
    assert.equal(prevented, true);
    assert.deepEqual(problems, []);
  });
});
