// The language of the address of the spec page, written as it is into the address of each demo. The tests need Chrome or
// Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, prepareDesign, settled, useScreens } from './helpers/screens.mts';

describe('the language of the spec page', () => {
  const world = useScreens(prepareDesign);

  test('today: a language with a quote is cut in the address of the demos (DT-159)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/spec/?lang=a%22b');
    await page.locator('.spec__demo').first().waitFor({ state: 'attached' });
    await settled(page);
    assert.deepEqual(await page.locator('.spec__demo').evaluateAll((frames) => frames.map((frame) => frame.getAttribute('src'))), ['/components/app-shell/demo.html?shot=1&lang=a', '/components/button/demo.html?shot=1&lang=a']);
    assert.deepEqual(problems, []);
  });

  test('an address with no language gives the demos an empty one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/spec/');
    await page.locator('html[data-ready="true"]').waitFor();
    assert.deepEqual(await page.locator('.spec__demo').evaluateAll((frames) => frames.map((frame) => frame.getAttribute('src'))), ['/components/app-shell/demo.html?shot=1&lang=', '/components/button/demo.html?shot=1&lang=']);
    assert.deepEqual(problems, []);
  });
});
