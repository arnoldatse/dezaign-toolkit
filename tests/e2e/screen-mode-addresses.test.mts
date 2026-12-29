// The old addresses that name what they give, /lib/editor.js, measure.js, comments.js and toolbar.js, on a page of a
// design (CR-143). The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, useScreens } from './helpers/screens.mts';

const ADDRESSES: [name: string, module: string, names: string[]][] = [
  ['editor', 'details/screens/modes/edit-mode', ['selectElement', 'setEditing']],
  ['measure', 'details/screens/modes/measure-mode', ['setMeasuring']],
  ['comments', 'details/screens/modes/comment-mode', ['setCommenting', 'showPageComments']],
  ['toolbar', 'details/screens/toolbar/toolbar-screen', ['currentMode', 'setMode', 'startEmbedded', 'startToolbar']],
];

describe('the old addresses that name what they give', () => {
  const world = useScreens();

  async function open() {
    const opened = await openScreen(world, '/pages/home/?lang=en');
    await opened.page.locator('html[data-ready]').waitFor();
    return opened;
  }
  const names = (page: Page) => page.evaluate(async (addresses) => Promise.all(addresses.map(async ([name]) => Object.keys(await import(`/lib/${name}.js`)).sort())), ADDRESSES);

  test('each one gives its names', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await names(page), ADDRESSES.map(([, , given]) => given));
    assert.deepEqual(problems, []);
  });

  test('each name is the object of its module', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const same = await page.evaluate(async (addresses) => Promise.all(addresses.map(async ([name, module, given]) => {
      const [address, source] = await Promise.all([import(`/lib/${name}.js`), import(`/lib/${module}.js`)]);
      return given.every((key) => address[key] !== undefined && address[key] === source[key]);
    })), ADDRESSES);
    assert.deepEqual(same, ADDRESSES.map(() => true));
    assert.deepEqual(problems, []);
  });
});
