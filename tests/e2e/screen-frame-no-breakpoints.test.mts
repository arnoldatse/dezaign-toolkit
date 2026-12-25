// The frame with "breakpoints": {} (DT-133, pinned in screen-frame.test.mts): the drawing stops at the breakpoint, after the
// address is written, and a key on a size field or on the handle is still taken from the browser. The tests need Chrome or
// Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { changeDesign, openScreen, prepareDesign, useScreens } from './helpers/screens.mts';

describe('the frame screen with no breakpoint at all', () => {
  const world = useScreens(prepareDesign);

  test('today: the address of the loaded page is written and the keys are prevented (DT-133)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/frame/?lang=en', async (p) => { await changeDesign(p, (design) => (design.breakpoints = {})); });
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent);
    assert.equal(await page.locator('.tk-frame__address').textContent(), `${world.toolkit.host}/pages/home/`);
    const prevented = await page.evaluate(() => [['[data-w]', 'ArrowUp'], ['[data-h]', 'PageDown'], ['.tk-frame__handle', 'ArrowRight'], ['[data-w]', 'a']].map(([selector, key]) => {
      const event = new KeyboardEvent('keydown', { key: key!, bubbles: true, cancelable: true });
      document.querySelector(selector!)!.dispatchEvent(event);
      return event.defaultPrevented;
    }));
    assert.deepEqual(prevented, [true, true, true, false]);
    assert.deepEqual([...new Set(problems)], [`pageerror: Cannot read properties of undefined (reading '0')`]);
  });
});
