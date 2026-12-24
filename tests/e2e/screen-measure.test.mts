// The Measure mode of a design page as it behaves today (DT-19b, P0): the boxes and the label under the pointer, the pinned
// element and its values with their tokens, the distance, Escape, Copy as CSS and "Edit this element". It writes nothing.
// The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, openScreen, pauseClock, prepareDesign, refuse, toastMessages, unreachable, useScreens } from './helpers/screens.mts';

const HOME = '/pages/home/?lang=en';
const CARD = '.card:not([hidden])';

describe('the Measure mode', () => {
  const world = useScreens(prepareDesign);

  async function open(path = HOME, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `${path}&mode=measure`, before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel[aria-label="Measure"]').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const panel = (page: Page) => page.locator('.tk-dock--right');
  const label = (page: Page) => page.locator('.tk-measure__label');
  const heading = (page: Page) => panel(page).locator('.tk-panel__heading').textContent();
  const values = (page: Page) => page.locator('.tk-measure-mode__values').evaluate((list) => [...list.querySelectorAll('dt')].map((term) => [term.textContent, [...term.nextElementSibling!.querySelectorAll(':scope > span')].map((span) => span.textContent).filter(Boolean).join(' | ')]));
  async function pinCard(page: Page) {
    await page.locator(CARD).click({ position: { x: 5, y: 5 } });
    await page.locator('.tk-measure__label strong', { hasText: 'section.card' }).waitFor();
  }
  const boxes = (page: Page) => page.locator('.tk-measure-box').evaluateAll((found) => found.map((box) => ['width', 'height'].map((side) => (box as HTMLElement).style.getPropertyValue(side)).join(' ')));
  const distance = (page: Page) => page.locator('.tk-measure-mode__distance');

  test('entering the mode reads the tokens, says how to measure, and hovering shows the box and its label', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    requests.length = 0;
    await page.keyboard.press('m');
    await panel(page).locator('.tk-empty-state h3').waitFor();
    assert.deepEqual(requests, [get('/tokens/tokens.css')]);
    assert.equal(await page.locator('.tk-measure__hint span').textContent(), 'Hover an element to measure it, click to pin it, then hover another one for the distance.');
    assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'Nothing pinned');
    assert.equal(await panel(page).locator('.tk-empty-state p').textContent(), 'Click an element of the page to keep its values here.');
    await page.locator('.home__header').hover({ position: { x: 300, y: 5 } });
    assert.equal(await label(page).textContent(), 'header.home__header · 640 × 44');
    // margin, padding, content: the header has 24 px of margin below
    assert.deepEqual(await boxes(page), ['640px 68px', '640px 44px', '640px 44px']);
    assert.deepEqual(requests, [get('/tokens/tokens.css')]);
    assert.deepEqual(problems, []);
  });

  test('a click pins the element without doing what the page does, and the panel gives its values with their tokens', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('.app-shell__link[href*="settings"]').click();
    assert.equal(new URL(page.url()).pathname, '/pages/home/');
    assert.equal(await heading(page), 'a.app-shell__link');
    await pinCard(page);
    assert.equal(await heading(page), 'section.card');
    assert.equal(await page.locator('.tk-measure__hint').isVisible(), false);
    assert.equal(await label(page).textContent(), 'section.card · 640 × 212');
    assert.deepEqual(await values(page), [
      ['Size', '640 × 212'],
      ['Font', '16 / 400 | --font-size-md'],
      ['Text', '#0b1020 | --color-text'],
      ['Background', '#ffffff | --color-surface'],
      ['Radius', '12 | --radius-md'],
      ['Distance', 'Hover another element'],
    ]);
    assert.deepEqual(await page.locator('.tk-measure-mode__model .tk-mono').allTextContents(), ['0', '1', '24 · --space-lg', '592 × 164', '24 · --space-lg']);
    // hovering does not change the pinned box
    await page.locator('.home__list').hover();
    assert.equal(await label(page).textContent(), 'section.card · 640 × 212');
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('the distance to another element, above or beside, with its token', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.home__header').click({ position: { x: 300, y: 5 } });
    await page.locator(CARD).hover({ position: { x: 5, y: 5 } });
    assert.equal(await distance(page).textContent(), '24 · --space-lg');
    assert.equal(await distance(page).getAttribute('data-axis'), 'y');
    assert.equal(await page.locator('[data-measure-distance]').textContent(), '24--space-lgto section.card');
    await page.locator('h1').click();
    await page.locator('ds-button button').hover({ position: { x: 3, y: 3 } });
    assert.equal(await distance(page).getAttribute('data-axis'), 'x');
    assert.equal(await page.locator('[data-measure-distance] .tk-text-muted').textContent(), 'to button.button.button--primary');
    assert.deepEqual(problems, []);
  });

  test('a fixed horizontal distance in pixels, and 0 between an element and the box that holds it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    // below 1024 px the navigation is a row, its links 4 px apart
    await page.setViewportSize({ width: 800, height: 720 });
    await page.locator('.app-shell__link').first().click();
    await page.locator('.app-shell__link').nth(1).hover();
    assert.equal(await distance(page).textContent(), '4 · --space-xs');
    assert.equal(await distance(page).getAttribute('data-axis'), 'x');
    await panel(page).locator('[data-unpin]').click();
    await page.locator('h1').click();
    await page.locator('.home__header').hover({ position: { x: 150, y: 5 } });
    assert.equal(await distance(page).textContent(), '0');
    assert.deepEqual(problems, []);
  });

  test('a flex box has its gap in the panel, and Copy as CSS writes its bottom margin', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await world.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { page, problems } = await open();
    await page.locator('.home__header').click({ position: { x: 300, y: 5 } });
    await panel(page).locator('.tk-panel__heading', { hasText: 'header.home__header' }).waitFor();
    assert.deepEqual((await values(page)).find(([term]) => term === 'Gap'), ['Gap', '16px | --space-md']);
    await pauseClock(page);
    await panel(page).locator('[data-copy-css]').click();
    await page.locator('.tk-toast').waitFor();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'), 'header.home__header {\n  margin-bottom: var(--space-lg);\n  gap: var(--space-md);\n  font-size: var(--font-size-md);\n  color: var(--color-text);\n}');
    assert.deepEqual(problems, []);
  });

  test('Escape unpins, a second Escape leaves the mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pinCard(page);
    await page.keyboard.press('Escape');
    assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'Nothing pinned');
    assert.equal(await label(page).textContent(), '');
    assert.equal(await page.locator('.tk-measure__hint').isVisible(), true);
    assert.deepEqual(await boxes(page), ['0px 0px', '0px 0px', '0px 0px']);
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'measure');
    await page.keyboard.press('Escape');
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.tk-measure').count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'preview');
    assert.deepEqual(problems, []);
  });

  test('the unpin button unpins, and leaving the mode forgets the pinned element', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pinCard(page);
    await panel(page).locator('[data-unpin]').click();
    assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'Nothing pinned');
    await pinCard(page);
    await panel(page).locator('[data-close-mode]').click();
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    await page.keyboard.press('m');
    await panel(page).locator('.tk-empty-state h3').waitFor();
    assert.equal(await page.locator('.tk-measure__hint').isVisible(), true);
    assert.deepEqual(problems, []);
  });

  test('a page asks to pin an element with window.designMeasure, which says whether it found it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await page.evaluate(() => (window as unknown as { designMeasure: (selector: string) => boolean }).designMeasure('.nothing')), false);
    assert.equal(await panel(page).locator('.tk-empty-state').count(), 1);
    assert.equal(await page.evaluate(() => (window as unknown as { designMeasure: (selector: string) => boolean }).designMeasure('.home__list')), true);
    await panel(page).locator('.tk-panel__heading', { hasText: 'ul.home__list' }).waitFor();
    assert.deepEqual(problems, []);
  });

  test('Copy as CSS writes the declarations with their tokens and says so', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await world.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { page, problems } = await open();
    await pinCard(page);
    await pauseClock(page);
    await panel(page).locator('[data-copy-css]').click();
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toastMessages(page), ['CSS copied']);
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'), 'section.card {\n  padding-top: var(--space-lg);\n  padding-right: var(--space-lg);\n  padding-bottom: var(--space-lg);\n  padding-left: var(--space-lg);\n  gap: normal;\n  font-size: var(--font-size-md);\n  color: var(--color-text);\n  background-color: var(--color-surface);\n  border-radius: var(--radius-md);\n}');
    assert.deepEqual(problems, []);
  });

  test('today: "Edit this element" opens the Edit mode with nothing selected the first time, selected afterwards (DT-143)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pinCard(page);
    await panel(page).locator('[data-edit-element]').click();
    const inspector = page.locator('.tk-dock--right .tk-panel[aria-label="Inspector"]');
    await inspector.locator('.tk-empty-state h3').waitFor();
    assert.equal(await inspector.locator('.tk-empty-state h3').textContent(), 'Select an element');
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'edit');
    assert.equal(await page.locator('.tk-floating-toolbar [data-mode="edit"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.tk-measure').count(), 0);
    // the tokens are read now: the same button selects the element
    await page.keyboard.press('m');
    await panel(page).locator('.tk-empty-state h3', { hasText: 'Nothing pinned' }).waitFor();
    await pinCard(page);
    await panel(page).locator('[data-edit-element]').click();
    await inspector.locator('.tk-panel__heading', { hasText: 'section.card' }).waitFor();
    assert.deepEqual(problems, []);
  });

  for (const [name, fault, problem] of [
    ['refused', refuse, 'status: 400 GET /tokens/tokens.css'],
    ['unreachable', unreachable, 'failed: GET /tokens/tokens.css net::ERR_FAILED'],
  ] as const) {
    test(`with the tokens ${name} the values are given without them`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      // the <link> of the page still gets its stylesheet: only the read by script fails
      const { page, problems } = await open(HOME, async (p) => {
        await p.route((url) => url.pathname === '/tokens/tokens.css', (route) => (route.request().resourceType() === 'fetch' ? (fault === refuse ? route.fulfill({ status: 400, body: 'refused' }) : route.abort()) : route.fallback()));
      });
      await pinCard(page);
      assert.equal(await page.locator('.tk-measure-mode__token').count(), 0);
      assert.equal(await page.locator('.tk-measure-mode__model .tk-mono').nth(2).textContent(), '24');
      assert.deepEqual(problems, [problem]);
    });
  }
});
