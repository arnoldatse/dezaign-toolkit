// The texts of design.json and of the tokens that the board, the frame, the preferences and the spec page write: shown as
// text, whatever characters they hold; and what the preferences show for what design.json leaves out. No id holds these
// characters: that is another matter (DT-119). The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, changeDesign, openScreen, prepareDesign, useScreens } from './helpers/screens.mts';

const TEXT = 'A <i>b</i> & c';
/** A folder holds no slash: it would be two folders. */
const FOLDER = 'A <i> & c';

describe('the texts the screens write', () => {
  const world = useScreens(prepareDesign);
  const texts = (page: Page, selector: string) => page.locator(selector).allTextContents();

  test('the board: the titles of pages, folders and spaces', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/?lang=en', async (p) => { await changeDesign(p, (design) => {
      Object.assign(design.pages.find((item) => item.id === 'orders')!, { title: TEXT, folder: FOLDER });
      design.spaces!.find((item) => item.id === 'client')!.title = TEXT;
    }); });
    await page.locator('[data-shell-appearance]').waitFor();
    assert.ok((await texts(page, '.tk-board__name')).includes(TEXT));
    assert.ok((await texts(page, '.tk-board__heading > span:first-child')).includes(`Pages · ${FOLDER}`));
    assert.ok((await texts(page, '.tk-board__space-title > span:first-of-type')).includes(TEXT));
    assert.ok((await texts(page, '[data-board-space] option')).includes(`\u2003${TEXT}`));
    await page.locator('[data-board-space]').selectOption('client/web');
    assert.ok((await texts(page, '.tk-board__heading > span:first-child')).includes(`Inherited from ${TEXT}`));
    assert.equal(await page.locator('.tk-board__plane i, [data-board-space] i').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the frame: the name of a breakpoint', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/frame/?lang=en', async (p) => { await changeDesign(p, (design) => { design.breakpoints = { [TEXT]: 0 }; }); });
    await page.locator('.tk-frame__bp').waitFor();
    assert.deepEqual(await texts(page, '.tk-frame__bp'), [`${TEXT}0`]);
    assert.equal(await page.locator('.tk-frame__bar i').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the preferences: the name, the owner, the languages and the theme', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/preferences/?lang=en', async (p) => { await changeDesign(p, (design) => {
      Object.assign(design, { name: TEXT, owner: TEXT, theme: TEXT });
      design.languages.push(TEXT);
    }); });
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await texts(page, '.tk-preferences__facts dd'), [TEXT, TEXT, `en, fr, ${TEXT}`, TEXT, 'design/content/']);
    assert.equal(await page.locator('.tk-preferences i').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the preferences: no owner is a dash, no theme is the base one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/preferences/?lang=en', async (p) => { await changeDesign(p, (design) => {
      delete design.owner;
      delete design.theme;
    }); });
    await page.locator('[data-shell-appearance]').waitFor();
    const facts = await texts(page, '.tk-preferences__facts dd');
    assert.deepEqual([facts[1], facts[3]], ['—', 'base']);
    assert.deepEqual(problems, []);
  });

  test('the spec page: the value of a token', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/spec/?lang=en', async (p) => { await p.route(atPath('/tokens/tokens.css'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace('--radius-sm: 8px;', '--radius-sm: "<i> &amp; c";') });
    }); });
    await page.locator('html[data-ready="true"]').waitFor();
    assert.equal(await page.locator('.spec__token', { has: page.locator('code:text-is("--radius-sm")') }).locator('.spec__value').textContent(), '"<i> &amp; c"');
    assert.equal(await page.locator('.spec__token i').count(), 0);
    assert.deepEqual(problems, []);
  });
});
