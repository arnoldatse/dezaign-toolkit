// What the board shows and takes that screen-board.test.mts does not look at: the sections a filter or another space leaves,
// their classes and counts, the text of an empty space, the question of a move, the keys it takes from the browser and the
// presses that do not drag. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, changeDesign, openScreen, prepareDesign, settled, useScreens } from './helpers/screens.mts';

describe('the details of the board', () => {
  const world = useScreens(prepareDesign);

  async function open(before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, '/?lang=en', before);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  const visibleSections = (page: Page) => page.locator('.tk-board__plane [data-section]:not([hidden]) .tk-board__heading > span:first-child').allTextContents();
  const visibleCards = (page: Page) => page.locator('.tk-board__card:not([hidden]) .tk-board__name').allTextContents();
  const noMatch = (page: Page) => page.locator('.tk-board__no-match').isVisible();
  const chooseSpace = (page: Page, space: string) => page.locator('[data-board-space]').selectOption(space);
  const transform = (page: Page) => page.locator('.tk-board__plane').evaluate((element) => (element as HTMLElement).style.transform);
  const dragging = (page: Page) => page.locator('.tk-board__canvas--dragging').count();
  /** A point of the canvas that holds no card: its bottom right corner. */
  async function emptyPoint(page: Page) {
    const box = (await page.locator('.tk-board__canvas').boundingBox())!;
    return { x: box.x + box.width - 20, y: box.y + box.height - 20 };
  }

  test('a filter leaves the sections that keep a card, also in a space chosen after it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-filter="open"]').click();
    assert.deepEqual(await visibleSections(page), ['Pages', 'Pages · flows']);
    await chooseSpace(page, 'client/web');
    assert.deepEqual(await visibleCards(page), []);
    assert.deepEqual(await visibleSections(page), []);
    assert.equal(await noMatch(page), true);
    assert.equal(await page.locator('[data-filter="open"]').getAttribute('aria-pressed'), 'true');
    await chooseSpace(page, 'all');
    assert.deepEqual(await visibleSections(page), ['Pages', 'Pages · flows']);
    assert.equal(await noMatch(page), false);
    await page.locator('[data-filter="all"]').click();
    assert.equal((await visibleCards(page)).length, 11);
    assert.deepEqual(problems, []);
  });

  test('the sections of a space alone: their title, their count, the components smaller, those inherited apart', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await chooseSpace(page, 'client/web');
    const found = await page.locator('.tk-board__plane [data-section]').evaluateAll((nodes) => nodes.map((node) => [
      node.querySelector('.tk-board__heading > span')!.textContent,
      node.querySelector('.tk-board__heading > span.tk-text-muted')?.textContent ?? null,
      Boolean(node.querySelector('.tk-board__grid--parts')),
      node.classList.contains('tk-board__section--inherited'),
    ]));
    assert.deepEqual(found, [
      ['Pages', '1', false, false],
      ['Components', '1', true, false],
      ['Specification', null, false, false],
      ['Inherited from Shared', '2', true, true],
      ['Inherited from Client', '1', true, true],
    ]);
    assert.deepEqual(problems, []);
  });

  test('a space with no page, component nor spec says it is empty', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(async (p) => { await changeDesign(p, (design) => design.spaces!.push({ id: 'admin', title: 'Admin' })); });
    assert.deepEqual(await page.locator('.tk-board__space-empty').allTextContents(), ['Nothing in this space yet: drag a page or a component onto it in the sidebar.']);
    assert.deepEqual(problems, []);
  });

  test('the question of a move: its text, every space, the one of the card chosen; unchanged, nothing is written', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    const options = (selector: string) => page.locator(`${selector} option`).evaluateAll((nodes) => nodes.map((node) => [(node as HTMLOptionElement).value, node.textContent]));
    const SPACES = [['', 'Shared'], ['client', '\u2003Client'], ['client/web', '\u2003\u2003Client web']];
    assert.deepEqual(await options('[data-board-space]'), [['all', 'Every space'], ...SPACES]);
    requests.length = 0;
    await page.locator('[data-move-space="components|badge|client"]').click();
    assert.equal(await page.locator('.tk-dialog p').first().textContent(), 'Its folder, its registration, its texts and its comments go with it. Check that the components it uses are seen from the new space (npm run check says so).');
    assert.equal(await page.locator('[data-move-to]').inputValue(), 'client');
    assert.deepEqual(await options('[data-move-to]'), SPACES);
    await page.locator('[data-dialog-value="ok"]').click();
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('the arrows are taken from the browser on the canvas, the keys of the zoom are not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const prevented = await page.evaluate(() => ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0', 'a'].map((key) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.querySelector('.tk-board__canvas')!.dispatchEvent(event);
      return event.defaultPrevented;
    }));
    assert.deepEqual(prevented, [true, true, true, true, false, false, false, false, false]);
    assert.deepEqual(problems, []);
  });

  test('the right button and a press on a button of a card do not drag; a cancelled pointer stops the drag', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const at = await emptyPoint(page);
    const before = await transform(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(at.x - 30, at.y - 30);
    await page.mouse.up({ button: 'right' });
    assert.equal(await transform(page), before);
    const move = page.locator('[data-move-space="pages|home|"]');
    await move.hover();
    const box = (await move.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(box.x - 30, box.y - 30);
    await page.mouse.up();
    assert.equal(await transform(page), before);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 30, at.y - 30);
    assert.equal(await dragging(page), 1);
    const dragged = await transform(page);
    assert.notEqual(dragged, before);
    await page.evaluate(() => dispatchEvent(new PointerEvent('pointercancel')));
    assert.equal(await dragging(page), 0);
    await page.mouse.move(at.x - 60, at.y - 60);
    assert.equal(await transform(page), dragged);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('the wheel and the drag of a link or an image are taken from the browser on the canvas', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const prevented = await page.evaluate(() => [
      new WheelEvent('wheel', { deltaY: 1, bubbles: true, cancelable: true }),
      new DragEvent('dragstart', { bubbles: true, cancelable: true }),
    ].map((event) => {
      document.querySelector('.tk-board__preview')!.dispatchEvent(event);
      return event.defaultPrevented;
    }));
    assert.deepEqual(prevented, [true, true]);
    assert.deepEqual(problems, []);
  });

  test('the reset of the filters empties the filter of the sidebar and brings the whole tree back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const input = page.locator('.tk-design-tree__input');
    await input.fill('nothing of that name');
    assert.equal(await page.locator('.tk-design-tree__list li:not([hidden])').count(), 0);
    await page.locator('[data-reset-filters]').click();
    assert.equal(await input.inputValue(), '');
    assert.equal(await page.locator('.tk-design-tree__list li[hidden]').count(), 0);
    assert.equal((await visibleCards(page)).length, 11);
    assert.deepEqual(problems, []);
  });

  test('the preview of a page with no state says nothing of its states', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(async (p) => { await p.route(atPath('/pages/home/'), async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(' data-states="default empty"', '') });
    }); });
    await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('iframe[data-src^="/pages/home/"]')!.contentDocument?.documentElement?.dataset.ready === 'true');
    await settled(page);
    assert.equal(await page.locator('[data-states-of="/pages/home/"]').textContent(), '');
    assert.deepEqual(problems, []);
  });
});
