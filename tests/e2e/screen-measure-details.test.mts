// Conditions of the Measure mode that screen-measure does not name (CR-136), pinned before it moved to
// lib/details/screens/modes/. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { countAtDocument, fromCorner, keysSeen, LAB, prepareLab, reached, styleOf, watchKeys } from './helpers/modes-lab.mts';
import { get, openScreen, settled, useScreens } from './helpers/screens.mts';

const WELCOME = '/client/web/pages/welcome/?lang=en';
type Measuring = { designMeasure: (selector: string) => boolean };

describe('the conditions of the Measure mode', () => {
  const world = useScreens(prepareLab);

  async function open(path = LAB) {
    const opened = await openScreen(world, `${path}&mode=measure`);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel[aria-label="Measure"]').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const label = (page: Page) => page.locator('.tk-measure__label');
  const panelHeading = (page: Page) => page.locator('.tk-dock--right .tk-panel__heading').textContent();
  const measure = (page: Page, selector: string) => page.evaluate((found) => (window as unknown as Measuring).designMeasure(found), selector);
  const pin = async (page: Page, selector: string, position?: { x: number; y: number }) => {
    await page.locator(selector).first().click(position ? { position } : {});
    await label(page).filter({ hasText: selector }).waitFor();
  };
  const distanceHidden = (page: Page) => page.locator('.tk-measure-mode__distance').evaluate((line) => (line as HTMLElement).hidden);

  test('the label stays over the toolkit and over an SVG, and a child of the pinned element gives no distance', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.lab__top').hover();
    const top = await label(page).textContent();
    await page.locator('.tk-dock--right .tk-panel__heading').hover();
    assert.equal(await label(page).textContent(), top);
    await page.locator('#art').hover();
    assert.equal(await label(page).textContent(), top);
    await pin(page, '.lab__plain', { x: 110, y: 5 });
    await page.locator('.lab__child').hover();
    assert.equal(await distanceHidden(page), true);
    await page.locator('.lab__box').hover();
    assert.equal(await distanceHidden(page), false);
    await page.locator('.lab__child').hover();
    await watchKeys(page);
    await page.keyboard.press('x');
    assert.deepEqual(await keysSeen(page), [['x', false]]);
    assert.equal(await panelHeading(page), 'div.lab__plain');
    assert.deepEqual(problems, []);
  });

  test('after leaving the mode the page does what it does, nothing is measured and nothing pinned', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/home/?lang=en');
    await page.locator('h1').hover();
    const seen = await label(page).textContent();
    await page.locator('.tk-dock--right [data-close-mode]').click();
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    await page.locator('.home__list').hover();
    assert.equal(await measure(page, '.home__list'), true);
    assert.equal(await page.locator('.tk-dock').count(), 0);
    // where the panel will open: the pointer is over the toolkit once the mode is back
    await page.mouse.move(1200, 300);
    await page.keyboard.press('m');
    await page.locator('.tk-dock--right .tk-empty-state').waitFor();
    assert.equal(await label(page).textContent(), seen);
    assert.equal(await page.locator('.tk-measure__hint').isVisible(), true);
    await page.locator('.tk-dock--right [data-close-mode]').click();
    await page.locator('.app-shell__link[href*="settings"]').click();
    await page.waitForURL((url) => url.pathname === '/pages/settings/');
    assert.deepEqual(problems, []);
  });

  test('a click and Escape on a pinned element stop there; entering again keeps what is pinned', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await countAtDocument(page, 'click');
    await pin(page, '.lab__box');
    assert.equal(await reached(page), 0);
    await page.evaluate(async () => (await import('/lib/details/screens/modes/measure-mode.js' as string) as { setMeasuring: (on: boolean) => void }).setMeasuring(true));
    assert.equal(await panelHeading(page), 'div.lab__box');
    assert.equal(await page.locator('.tk-measure__hint').isVisible(), false);
    // the first Escape unpins and stops there; the second reaches the window, where the toolbar listens
    await page.evaluate(() => {
      const seen = window as unknown as { escaped: number };
      seen.escaped = 0;
      addEventListener('keydown', (event) => event.key === 'Escape' && (seen.escaped += 1));
    });
    const escaped = () => page.evaluate(() => (window as unknown as { escaped: number }).escaped);
    await page.keyboard.press('Escape');
    assert.deepEqual([await escaped(), await panelHeading(page)], [0, 'Measure']);
    await page.keyboard.press('Escape');
    assert.equal(await escaped(), 1);
    assert.deepEqual(problems, []);
  });

  test('an element pinned and left at once is not drawn', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => {
      (window as unknown as Measuring).designMeasure('.lab__box');
      document.querySelector('.lab__box')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await label(page).textContent(), '');
    assert.deepEqual(problems, []);
  });

  test('the label of the pinned element follows a scrolled box, and stays once the element is gone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pin(page, '.lab__inside');
    await settled(page);
    const before = await styleOf(page, '.tk-measure__label', 'top');
    const scroll = (top: number) => page.locator('.lab__scroll').evaluate(async (box, value) => {
      box.scrollTop = value;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, top);
    await scroll(15);
    assert.equal(parseFloat((await styleOf(page, '.tk-measure__label', 'top'))[0]!), parseFloat(before[0]!) - 15);
    await page.locator('.lab__inside').evaluate((element) => element.remove());
    const text = await label(page).textContent();
    await scroll(0);
    assert.equal(await label(page).textContent(), text);
    assert.deepEqual(problems, []);
  });

  test('the label goes above its element at the bottom of the window, and stays inside at the end of a line', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.locator('.lab__bottom').scrollIntoViewIfNeeded();
    await page.locator('.lab__bottom').dispatchEvent('mouseover');
    const gap = await page.locator('.lab__bottom').evaluate((element) => {
      const found = document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-measure__label')!;
      return Math.round(element.getBoundingClientRect().top + scrollY - parseFloat(found.style.top) - found.offsetHeight);
    });
    assert.equal(gap, 8 + 16);
    await page.locator('.lab__end').scrollIntoViewIfNeeded();
    await page.locator('.lab__end').dispatchEvent('mouseover');
    const fit = await page.evaluate(() => {
      const found = document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-measure__label')!;
      return Math.round(parseFloat(found.style.left) + found.offsetWidth - scrollX - innerWidth);
    });
    // 320 px are left to the panel
    assert.equal(fit, -328);
    assert.deepEqual(problems, []);
  });

  test('the panel of a box without color nor radius, with unequal sides; the swatches take their color', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pin(page, '.lab__box');
    const terms = () => page.locator('.tk-measure-mode__values dt').allTextContents();
    assert.deepEqual(await terms(), ['Size', 'Font', 'Text', 'Gap', 'Distance']);
    // today: the content size keeps the border, 82 × 34 is what the box drawn on the page says (Debt ticket)
    assert.deepEqual(await page.locator('.tk-measure-mode__model .tk-mono').allTextContents(), ['1 / 4 · --space-xs', '2', '5', '86 × 38', '8 · --space-sm / 6']);
    assert.equal(await page.locator('[data-color]').evaluate((swatch) => (swatch as HTMLElement).style.getPropertyValue('--tk-measure-swatch')), 'rgb(11, 16, 32)');
    await pin(page, '.lab__plain', { x: 110, y: 5 });
    assert.deepEqual(await terms(), ['Size', 'Font', 'Text', 'Distance']);
    assert.deepEqual(problems, []);
  });

  test('in a screenshot there is no panel, the label of the pinned element says everything, and only its own', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, `${LAB}&shot=1&measure=1`);
    await page.locator('html[data-ready]').waitFor();
    // nothing pinned: the short label
    await page.locator('.lab__box').dispatchEvent('mouseover');
    assert.equal(await label(page).textContent(), 'div.lab__box · 100 × 50');
    const drawn = async (selector: string) => {
      assert.equal(await measure(page, selector), true);
      await page.locator('.tk-measure__label--full strong', { hasText: selector }).waitFor();
      return page.locator('.tk-measure__label > span').allTextContents();
    };
    assert.deepEqual(await drawn('.lab__box'), [
      'size', '100 × 50',
      'margin', '1px 2px 3px 4px --space-xs',
      'padding', '5px 6px 7px 8px --space-sm',
      'gap', '8px --space-sm',
      'font', '16px --font-size-md / 24px · 400',
      'color', '#0b1020 --color-text',
      'border', '2px #2f6bff --color-accent',
    ]);
    assert.deepEqual((await drawn('.lab__even')).slice(2, 6), ['margin', '8px --space-sm', 'padding', '4px --space-xs']);
    assert.deepEqual(await drawn('.lab__plain'), ['size', '120 × 24', 'font', '16px --font-size-md / 24px · 400', 'color', '#0b1020 --color-text']);
    assert.equal(await page.locator('.tk-dock').count(), 0);
    assert.equal(await page.locator('.tk-measure__hint').evaluate((hint) => (hint as HTMLElement).hidden), true);
    const text = await label(page).textContent();
    await page.locator('.lab__box').dispatchEvent('mouseover');
    assert.equal(await label(page).textContent(), text);
    assert.deepEqual(problems, []);
  });

  test('on a page of a space the tokens are read level by level, and a token of the space is named', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, WELCOME);
    await page.locator('html[data-ready]').waitFor();
    requests.length = 0;
    await page.keyboard.press('m');
    await page.locator('.tk-dock--right .tk-empty-state').waitFor();
    assert.deepEqual(requests, [get('/tokens/tokens.css'), get('/__spaces'), get('/client/tokens/tokens.css'), get('/client/web/tokens/tokens.css')]);
    await page.locator('.chip').click();
    await page.locator('.tk-dock--right .tk-panel__heading', { hasText: 'span.chip' }).waitFor();
    assert.equal(await page.locator('.tk-measure-mode__values dd').nth(2).locator('.tk-measure-mode__token').textContent(), '--color-accent');
    assert.deepEqual(problems, []);
  });

  test('the three boxes of an element with margin, border and padding, and its label under the margin', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.lab__box').hover({ position: { x: 3, y: 3 } });
    assert.deepEqual(await fromCorner(page, '.tk-measure-box--margin', '.lab__box'), [-4, -1, 106, 54]);
    assert.deepEqual(await fromCorner(page, '.tk-measure-box--padding', '.lab__box'), [2, 2, 96, 46]);
    assert.deepEqual(await fromCorner(page, '.tk-measure-box--content', '.lab__box'), [10, 7, 82, 34]);
    assert.equal(await page.evaluate(() => Math.round(parseFloat(document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-measure__label')!.style.top) - document.querySelector('.lab__box')!.getBoundingClientRect().top - scrollY)), 50 + 3 + 8);
    assert.deepEqual(problems, []);
  });

  test('the line of a distance, down or to the right, hidden once unpinned or another element drawn', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pin(page, '.lab__box');
    await page.locator('.lab__even').hover({ position: { x: 5, y: 5 } });
    assert.deepEqual(await fromCorner(page, '.tk-measure-mode__distance', '.lab__box'), [54, 50, 0, 8]);
    await page.keyboard.press('Escape');
    assert.equal(await distanceHidden(page), true);
    await pin(page, '.lab__left');
    await page.locator('.lab__right').hover();
    assert.deepEqual(await fromCorner(page, '.tk-measure-mode__distance', '.lab__left'), [40, 10, 16, 0]);
    assert.equal(await distanceHidden(page), false);
    await pin(page, '.lab__plain', { x: 110, y: 5 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    assert.equal(await distanceHidden(page), true);
    assert.deepEqual(problems, []);
  });

  test('a flex box without gap, with three classes, a background and a radius: in the panel and in a screenshot', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pin(page, '.lab__row');
    assert.equal(await panelHeading(page), 'div.lab__row.lab__row--a');
    assert.deepEqual(await page.locator('.tk-measure-mode__values dt').allTextContents(), ['Size', 'Font', 'Text', 'Background', 'Radius', 'Distance']);
    const shot = await openScreen(world, `${LAB}&shot=1&measure=1`);
    await shot.page.locator('html[data-ready]').waitFor();
    await measure(shot.page, '.lab__row');
    await shot.page.locator('.tk-measure__label--full').waitFor();
    assert.deepEqual(await shot.page.locator('.tk-measure__label > span').allTextContents(), ['size', '200 × 24', 'font', '16px --font-size-md / 24px · 400', 'color', '#0b1020 --color-text', 'background', '#ffffff --color-surface', 'radius', '12px --radius-md']);
    assert.deepEqual([...problems, ...shot.problems], []);
  });

  test('the label stays 8 px inside the left and the top of the window', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.lab__plain').hover({ position: { x: 3, y: 3 } });
    assert.deepEqual(await styleOf(page, '.tk-measure__label', 'left'), ['8px']);
    // an element higher than the window, at its top: no room under it nor above it
    await page.evaluate(() => {
      const huge = document.createElement('div');
      huge.className = 'lab__huge';
      huge.style.height = '2000px';
      document.querySelector('main')!.prepend(huge);
      scrollTo(0, 100);
    });
    await page.locator('.lab__huge').dispatchEvent('mouseover');
    assert.deepEqual(await styleOf(page, '.tk-measure__label', 'left', 'top'), ['8px', '108px']);
    assert.deepEqual(problems, []);
  });
});
