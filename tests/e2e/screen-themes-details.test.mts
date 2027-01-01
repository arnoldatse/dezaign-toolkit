// The themes screen: what themes-screen does not pin (DT-19b-5). The tests need Chrome or Edge (or DESIGN_BROWSER):
// helpers/browser.mts.
import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { MARKUP } from './helpers/canvas-details.mts';
import { atPath, changeDesign, openScreen, prepareDesign, resetDesign, seedStorage, useScreens } from './helpers/screens.mts';

describe('the details of the themes screen', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  async function open(query = '') {
    const opened = await openScreen(world, `/themes/?lang=en${query}`);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    // the preview is loaded: its values are resolved
    await opened.page.waitForFunction(() => [...document.querySelectorAll('[data-swatch]')].some((swatch) => swatch.getAttribute('style')));
    return opened;
  }
  const links = (page: Page) => page.locator('.tk-themes__theme').evaluateAll((all) => all.map((link) => [link.getAttribute('href'), link.textContent, link.getAttribute('aria-current')]));

  test('the theme previewed in this browser is shown when the address names none', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.theme': 'night' });
    const { page, problems } = await open();
    assert.equal(await page.locator('h1').textContent(), 'Night');
    assert.equal(await page.locator('[data-preview]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-official]').isDisabled(), false);
    assert.deepEqual(problems, []);
  });

  test('the sidebar: the themes with the space kept in their address, the spaces by depth, the groups', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&space=client/web');
    assert.deepEqual(await links(page), [['?theme=base&space=client%2Fweb', 'BaseApplication', 'true'], ['?theme=night&space=client%2Fweb', 'Night', null]]);
    assert.deepEqual(await page.locator('[data-space] option').evaluateAll((all) => all.map((option) => option.textContent)), ['Shared', '\u2003Client', '\u2003\u2003Client web']);
    const groups = await page.locator('.tk-themes__group').evaluateAll((all) => all.map((group, index) => [`#group-${index}`, `${group.querySelector('summary span')!.textContent}${group.querySelectorAll('.tk-themes__row').length}`]));
    assert.deepEqual(await page.locator('.tk-themes__groups a').evaluateAll((all) => all.map((link) => [link.getAttribute('href'), link.textContent])), groups);
    assert.deepEqual(problems, []);
  });

  test('a value changed in a space marks its row as the space\'s own, with no Reset until the screen is read again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&space=client');
    const row = page.locator('.tk-themes__row[data-name="--space-md"]');
    assert.equal(await row.evaluate((element) => element.classList.contains('tk-themes__row--mine')), false);
    await row.locator('[data-token]').fill('3rem');
    await row.locator('[data-token]').press('Tab');
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await row.evaluate((element) => element.classList.contains('tk-themes__row--mine')), true);
    assert.equal(await row.locator('[data-reset]').count(), 0);
    await page.reload();
    await page.locator('[data-reset="--space-md"]').waitFor();
    assert.equal(await page.locator('[data-reset="--space-md"]').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('the file of a new theme follows the name typed, and is left open while the name gives none', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-new]').first().click();
    const hint = page.locator('[data-dialog-hint]');
    const unnamed = 'File: tokens/themes/….css';
    assert.equal(await hint.textContent(), unnamed);
    await page.locator('.tk-dialog input').fill('Dawn');
    assert.equal(await hint.textContent(), 'File: tokens/themes/dawn.css');
    await page.locator('.tk-dialog input').fill('!!');
    assert.equal(await hint.textContent(), unnamed);
    assert.deepEqual(problems, []);
  });

  // -- what the design writes, at each place it is shown (CR-147)

  test('the texts of themes, spaces, pages and tokens are written as text in the screen and its windows', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const value = `'<b title="x">&'`;
    const group = `Primitives ${MARKUP}`;
    const { page, problems } = await openScreen(world, '/themes/?lang=en&theme=night', async (p) => {
      await changeDesign(p, (design) => {
        design.themes![0]!.title = MARKUP;
        design.spaces!.find((item) => item.id === 'client')!.title = MARKUP;
        design.pages.find((item) => item.id === 'home')!.title = MARKUP;
      });
      await p.route(atPath('/tokens/tokens.css'), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace(':root {', () => `:root {\n  /* ${group} */\n  --z-markup: ${value};`) });
      });
    });
    await page.locator('[data-shell-appearance]').waitFor();
    const texts = (selector: string) => page.locator(selector).allTextContents();
    const made = () => page.locator('.tk-themes__side b, .tk-themes__bar b, .tk-themes__main b, .tk-themes__page b, .tk-dialog b').count();
    assert.equal((await texts('.tk-themes__theme > span:not(.tk-badge)'))[1], MARKUP);
    assert.deepEqual(await texts('.tk-themes__title h1'), [MARKUP]);
    assert.ok((await texts('[data-space] option')).includes(`\u2003${MARKUP}`));
    assert.ok((await texts('.tk-themes__page option')).includes(MARKUP));
    assert.equal((await texts('.tk-themes__groups a'))[0], `${group}1`);
    assert.equal((await texts('.tk-themes__group summary > span:not(.tk-group__count)'))[0], group);
    assert.equal(await page.locator('[data-token="--z-markup"]').inputValue(), value);
    assert.equal(await page.locator('#tk-themes-sizes option[value="var(--z-markup)"]').textContent(), value);
    assert.equal(await made(), 0);
    const asked = () => page.locator('.tk-dialog__body p').textContent();
    await page.locator('[data-new]').first().click();
    assert.equal(await asked(), `A copy of every value of ${MARKUP}; then change what differs.`);
    assert.equal(await made(), 0);
    await page.keyboard.press('Escape');
    await page.locator('[data-official]').click();
    assert.equal(await asked(), `${MARKUP} becomes the theme a development session implements.`);
    assert.equal(await made(), 0);
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  // -- what is drawn

  test('the badge of the application is in the bar of its theme only', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const other = await open('&theme=night');
    assert.equal(await other.page.locator('.tk-themes__title .tk-badge').count(), 0);
    const official = await open('&theme=base');
    assert.equal(await official.page.locator('.tk-themes__title .tk-badge').textContent(), 'Application');
    assert.deepEqual([...other.problems, ...official.problems], []);
  });

  test('the hint under the spaces says whose values are shown, and one space alone gives no choice', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const hint = (page: Page) => page.locator('.tk-themes__space-hint').textContent();
    const shared = await open();
    assert.equal(await hint(shared.page), 'Shared values: every space gets them, unless a space gives its own.');
    const own = await open('&space=client');
    assert.equal(await hint(own.page), 'A value changed here belongs to this space only (its tokens/ files); the others keep theirs.');
    const alone = await openScreen(world, '/themes/?lang=en', (p) => changeDesign(p, (design) => { delete design.spaces; }));
    await alone.page.locator('.tk-themes__theme').first().waitFor();
    assert.equal(await alone.page.locator('[data-space], .tk-themes__space-hint').count(), 0);
    assert.deepEqual([...shared.problems, ...own.problems, ...alone.problems], []);
  });

  test('a token that is no color has a swatch with its value, hidden when that is no color either', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/themes/?lang=en', (p) => p.route(atPath('/tokens/tokens.css'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(':root {', ':root {\n  /* Swatches */\n  --z-base: #123456;\n  --z-alias: var(--z-base);\n  --z-size: 4px;') });
    }));
    await page.waitForFunction(() => document.querySelector('[data-swatch="--z-alias"]')?.getAttribute('style'));
    const swatch = (name: string) => page.locator(`[data-swatch="${name}"]`).evaluate((element) => [(element as HTMLElement).hidden, (element as HTMLElement).style.getPropertyValue('--tk-themes-swatch')]);
    assert.deepEqual(await swatch('--z-alias'), [false, '#123456']);
    assert.deepEqual(await swatch('--z-size'), [true, '4px']);
    assert.deepEqual(problems, []);
  });

  test('the resolved value is cut after 32 characters', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const [exact, over] = ['a'.repeat(32), 'b'.repeat(33)];
    const { page, problems } = await openScreen(world, '/themes/?lang=en', (p) => p.route(atPath('/tokens/tokens.css'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(':root {', `:root {\n  /* Long */\n  --z-exact: ${exact};\n  --z-over: ${over};\n  --z-to-exact: var(--z-exact);\n  --z-to-over: var(--z-over);`) });
    }));
    const resolved = page.locator('[data-resolved="--z-to-over"]');
    await resolved.filter({ hasText: 'b' }).waitFor();
    assert.equal(await resolved.textContent(), 'b'.repeat(32));
    assert.equal(await page.locator('[data-resolved="--z-to-exact"]').textContent(), exact);
    assert.deepEqual(problems, []);
  });

  // -- what is typed and asked

  test('the picker keeps its color while a value that is no color is typed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const row = page.locator('.tk-themes__row', { has: page.locator('input[type="color"]') }).first();
    const before = await row.locator('[data-color]').inputValue();
    assert.notEqual(before, '#000000');
    await row.locator('[data-token]').fill('var(--blue-500)');
    await row.locator('[data-token]').press('Tab');
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(await row.locator('[data-color]').inputValue(), before);
    assert.deepEqual(problems, []);
  });

  test('the question before a theme becomes the application\'s says what changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('&theme=night');
    await page.locator('[data-official]').click();
    assert.equal(await page.locator('.tk-dialog__body p').textContent(), 'Night becomes the theme a development session implements.');
    assert.deepEqual(await page.locator('.tk-dialog__body li').allTextContents(), ['design.json: "theme" changes.', 'The screenshots are taken in this theme.', 'A ticket must carry the change to the application.']);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(problems, []);
  });
});
