// The sample text of each typography token on the spec page: written by the view (toolkit/lib/details/screens/spec/spec-html.ts), which the core
// (lib/core/token-preview) only tells what to show. The tests need Chrome or Edge (or DESIGN_BROWSER).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, prepareDesign, useScreens } from './helpers/screens.mts';

describe('the typography samples of the spec page', () => {
  const world = useScreens(prepareDesign);

  test('the font family shows digits, every other token the plain text', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/spec/?lang=en');
    const samples = page.locator('[data-token-group="Typography"] .spec__sample');
    await samples.first().waitFor();
    assert.deepEqual(await samples.allTextContents(), ['Aa Sample text 0123', ...Array(6).fill('Aa Sample text')]);
    assert.deepEqual(problems, []);
  });
});
