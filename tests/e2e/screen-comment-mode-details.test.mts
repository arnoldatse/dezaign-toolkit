// Conditions of the Comment mode that screen-comment-mode does not name (CR-136), pinned before it moved to
// lib/details/screens/modes/. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { countAtDocument, LAB, placeOf, prepareLab, reached, styleOf } from './helpers/modes-lab.mts';
import { openScreen, readDesignFile, refuse, resetDesign, settled, useScreens, writes } from './helpers/screens.mts';

const HOME = '/pages/home/?lang=en';
const BOX = ['left', 'top', 'width', 'height'];

describe('the conditions of the Comment mode', () => {
  const world = useScreens(prepareLab);

  async function open(path = HOME, before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, `${path}&mode=comment`, before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const panel = (page: Page) => page.locator('.tk-dock--right .tk-panel');
  const composer = (page: Page) => page.locator('.tk-comment-mode__composer');
  const heading = (page: Page) => panel(page).locator('.tk-panel__heading').textContent();
  const hoverBox = (page: Page) => styleOf(page, '.tk-overlay-box--hover', ...BOX);
  const focused = (page: Page) => page.evaluate(() => document.querySelector('.tk-host')!.shadowRoot!.activeElement?.tagName);

  /** Comments on elements of the lab page, added to the prepared ones in this test's copy. */
  function onLab(...anchors: { id: string; selector: string; text?: string }[]) {
    const all = JSON.parse(readDesignFile(world, 'comments.json')) as { comments: object[] };
    const added = anchors.map(({ id, selector, text = '' }) => ({
      id, status: 'open', page: '/pages/lab/', state: 'default', lang: 'en', body: `About ${id}`, createdOn: '2026-12-01',
      history: [{ on: '2026-12-01', by: 'Your name', status: 'open', note: '' }], anchor: { selector, marker: '', component: '', i18n: '', text, tag: 'p' },
    }));
    writeFileSync(join(world.dir, 'comments.json'), JSON.stringify({ comments: [...all.comments, ...added] }));
  }

  test('the outline stays over the toolkit and over an SVG; a click and a click on a pin never reach the document', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      onLab({ id: 'C-101', selector: 'body > main > h1' });
      const { page, problems } = await open(LAB);
      await page.locator('.lab__end').hover();
      const end = await placeOf(page, '.lab__end');
      assert.deepEqual(await hoverBox(page), end);
      await panel(page).locator('.tk-panel__heading').hover();
      assert.deepEqual(await hoverBox(page), end);
      await page.locator('#art').hover();
      assert.deepEqual(await hoverBox(page), end);
      await countAtDocument(page, 'click');
      await page.locator('.tk-pins [data-id="C-101"]').click();
      assert.equal(await heading(page), 'C-101');
      assert.equal(await composer(page).count(), 0);
      assert.equal(await reached(page), 0);
      await page.locator('.lab__end').click();
      assert.equal(await composer(page).count(), 1);
      assert.equal(await reached(page), 0);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a link of the page is not followed in the mode, and is once the mode is left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.app-shell__link[href*="settings"]').click();
    await settled(page);
    assert.equal(new URL(page.url()).pathname, '/pages/home/');
    await panel(page).locator('[data-close-mode]').click();
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    await page.locator('.app-shell__link[href*="settings"]').click();
    await page.waitForURL((url) => url.pathname === '/pages/settings/');
    assert.deepEqual(problems, []);
  });

  test('the composer: a blank text takes the focus back, Enter alone sends nothing, Meta Enter sends, a submit is prevented', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open(HOME, (p) => refuse(p, '/__comments', { method: 'POST' }));
    await page.locator('h1').click();
    await composer(page).locator('.tk-comment-mode__composer-context').click();
    await composer(page).locator('[data-send]').click();
    assert.equal(await focused(page), 'TEXTAREA');
    assert.equal(await composer(page).count(), 1);
    await composer(page).locator('textarea').fill('Here');
    await composer(page).locator('textarea').press('Enter');
    await composer(page).locator('.tk-comment-mode__composer-context').click();
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.equal(await composer(page).evaluate((form) => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }))), false);
    await composer(page).locator('textarea').press('Meta+Enter');
    await page.locator('.tk-toast').waitFor();
    assert.equal(writes(requests).length, 1);
    assert.deepEqual(problems, ['status: 400 POST /__comments']);
  });

  test('the composer stays left of the panel, and above its element where the panel covers the bottom of a narrow window', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    await page.locator('.lab__end').click();
    const right = await composer(page).evaluate((card) => Math.round((card as HTMLElement).offsetLeft + (card as HTMLElement).offsetWidth));
    assert.equal(right, 1280 - 320 - 8);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 900, height: 600 });
    await page.locator('.lab__end').evaluate((element) => ((element as HTMLElement).style.marginTop = '300px'));
    await page.locator('.lab__end').dispatchEvent('click');
    const [left, bottom] = await composer(page).evaluate((card) => {
      const box = card as HTMLElement;
      return [box.offsetLeft + box.offsetWidth, parseFloat(box.style.top) + box.offsetHeight];
    });
    const element = await page.locator('.lab__end').evaluate((found) => found.getBoundingClientRect().top + scrollY);
    assert.equal(Math.round(element - bottom!), 8);
    assert.ok(left! > 900 - 320 - 8);
    assert.deepEqual(problems, []);
  });

  test('a comment sent while a thread is shown leaves the thread', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, problems } = await open();
      await page.locator('.tk-pins [data-id="C-001"]').click();
      await panel(page).locator('.tk-panel__heading', { hasText: 'C-001' }).waitFor();
      await page.locator('.home__list').click();
      await composer(page).locator('textarea').fill('More');
      await composer(page).locator('[data-send]').click();
      await page.locator('.tk-toast').waitFor();
      assert.equal(await heading(page), 'C-001');
      assert.equal(await page.locator('.tk-pins .tk-comment-pin').count(), 3);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the pins move when the page grows, and an element under [hidden] is lost even when shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      onLab({ id: 'C-101', selector: '#covered' }, { id: 'C-102', selector: 'body > main > ul' });
      const { page, problems } = await open(LAB);
      assert.equal(await page.locator('#covered').isVisible(), true);
      assert.equal(await page.locator('.tk-pins [data-id="C-101"]').getAttribute('class'), 'tk-comment-pin tk-comment-pin--open tk-pin-lost');
      const before = await styleOf(page, '.tk-pins [data-id="C-102"]', 'top');
      await page.evaluate(() => {
        const room = document.createElement('div');
        room.style.height = '30px';
        document.querySelector('main')!.prepend(room);
      });
      await page.waitForFunction((top) => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-pins [data-id="C-102"]')!.style.top !== top, before[0]!);
      assert.equal(parseFloat((await styleOf(page, '.tk-pins [data-id="C-102"]', 'top'))[0]!), parseFloat(before[0]!) + 30);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a comment opened from the list is brought into view, not one opened from its pin; a lost one leaves the outline where it was', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      onLab({ id: 'C-101', selector: 'body > main > p:nth-of-type(2)' }, { id: 'C-102', selector: '#covered' });
      const { page, problems } = await open(LAB);
      await page.setViewportSize({ width: 1280, height: 420 });
      const scrolled = () => page.evaluate(() => scrollY);
      await page.locator('.tk-pins [data-id="C-101"]').dispatchEvent('click');
      assert.equal(await heading(page), 'C-101');
      assert.equal(await scrolled(), 0);
      await panel(page).locator('[data-back]').click();
      const outlined = await hoverBox(page);
      await panel(page).locator('[data-open="C-102"]').click();
      assert.equal(await heading(page), 'C-102');
      assert.deepEqual(await hoverBox(page), outlined);
      await panel(page).locator('[data-back]').click();
      await panel(page).locator('.tk-comment-mode__tip').click();
      assert.equal(await heading(page), 'Comments');
      await panel(page).locator('[data-open="C-101"]').click();
      assert.ok((await scrolled()) > 0);
      assert.equal(new URL(page.url()).hash, '');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('entering the mode again hides the outline left on an element', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('h1').hover();
    const outline = page.locator('.tk-overlay-box--hover');
    assert.equal(await outline.isVisible(), true);
    await panel(page).locator('[data-close-mode]').click();
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    // where the panel will open: the pointer is over the toolkit once the mode is back
    await page.mouse.move(1200, 300);
    await page.keyboard.press('c');
    await panel(page).waitFor();
    assert.equal(await outline.evaluate((box) => (box as HTMLElement).hidden), true);
    assert.deepEqual(problems, []);
  });

  test('two lost pins stand one under the other, and the pin of a tall element stays near its top', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      onLab({ id: 'C-101', selector: '#covered' }, { id: 'C-102', selector: 'body > p.gone' }, { id: 'C-103', selector: 'body > main > div:nth-of-type(1)' });
      const { page, problems } = await open(LAB);
      assert.deepEqual([await styleOf(page, '.tk-pins [data-id="C-101"]', 'top'), await styleOf(page, '.tk-pins [data-id="C-102"]', 'top')], [['16px'], ['48px']]);
      // .lab__scroll is 60 px high: the pin is 20 px down less half its height, not in the middle
      const [top] = await styleOf(page, '.tk-pins [data-id="C-103"]', 'top');
      assert.equal(Math.round(parseFloat(top!) - await page.locator('.lab__scroll').evaluate((box) => box.getBoundingClientRect().top + scrollY)), 8);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a thread done offers to reopen only, and a resolved one puts Mark done forward', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const buttons = (page: Page) => panel(page).locator('.tk-panel__footer button').allTextContents();
    const settings = await open('/pages/settings/?lang=en');
    await panel(settings.page).locator('.tk-comment-mode__filters [data-value="done"]').click();
    await panel(settings.page).locator('[data-open="C-003"]').click();
    assert.deepEqual(await buttons(settings.page), ['Delete', 'Reopen']);
    const home = await open();
    await home.page.locator('.tk-pins [data-id="C-002"]').click();
    assert.match((await panel(home.page).locator('[data-status="done"]').getAttribute('class'))!, /tk-button--primary/);
    assert.deepEqual([...settings.problems, ...home.problems], []);
  });

  test('the texts of an element are cut in the composer and in a thread, and left out when there is none', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const long = 'abcdefghij'.repeat(10);
      onLab({ id: 'C-101', selector: 'body > main > h1', text: long }, { id: 'C-102', selector: 'body > main > p:nth-of-type(1)' });
      const { page, problems } = await open(LAB);
      await page.locator('.lab__tall').dispatchEvent('click');
      assert.equal(await page.locator('.tk-comment-mode__composer-target').textContent(), 'div');
      await page.locator('.lab__end').evaluate((element, text) => (element.textContent = text), long);
      await page.locator('.lab__end').dispatchEvent('click');
      assert.equal(await page.locator('.tk-comment-mode__composer-target').textContent(), `p · “${long.slice(0, 40)}”`);
      await page.locator('.tk-pins [data-id="C-101"]').dispatchEvent('click');
      assert.deepEqual(await panel(page).locator('.tk-comment-mode__anchor dd').allTextContents(), ['p', `“${long.slice(0, 80)}”`, 'default · en']);
      await page.locator('.tk-pins [data-id="C-102"]').dispatchEvent('click');
      assert.deepEqual(await panel(page).locator('.tk-comment-mode__anchor dt').allTextContents(), ['Element', 'State · language']);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the composer stays 8 px inside the left and the top of the window', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    // an element higher than the window, at its top and its left: no room under it nor above it
    await page.evaluate(() => {
      const huge = document.createElement('div');
      huge.className = 'lab__huge';
      huge.style.height = '2000px';
      document.querySelector('main')!.prepend(huge);
      scrollTo(0, 100);
    });
    await page.locator('.lab__huge').dispatchEvent('click');
    assert.deepEqual(await styleOf(page, '.tk-comment-mode__composer', 'left', 'top'), ['8px', '108px']);
    assert.deepEqual(problems, []);
  });
});
