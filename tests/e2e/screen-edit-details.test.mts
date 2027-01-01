// Conditions of the Edit mode that screen-edit does not name (CR-136), pinned before it moved to
// lib/details/screens/modes/. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { countAtDocument, drawnIcons, keysSeen, LAB, placeOf, prepareLab, reached, styleOf, watchKeys } from './helpers/modes-lab.mts';
import { get, openScreen, refuse, settled, resetDesign, sent, sorted, unreadable, useScreens, writes } from './helpers/screens.mts';

const HOME = '/pages/home/?lang=en';
const BARE = '/pages/bare/?lang=en';
const WELCOME = '/client/web/pages/welcome/?lang=en';
const BOX = ['left', 'top', 'width', 'height'];

describe('the conditions of the Edit mode', () => {
  const world = useScreens(prepareLab);

  async function open(path = HOME, before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, `${path}&mode=edit`, before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel[aria-label="Inspector"]').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const textsRead = (page: Page) => page.locator('.tk-edit-mode__text p', { hasText: 'Reading the texts…' }).first().waitFor({ state: 'detached' });
  async function select(page: Page, selector: string, position?: { x: number; y: number }) {
    await page.locator(selector).click(position ? { position } : {});
    await textsRead(page);
  }
  const heading = (page: Page) => page.locator('.tk-dock--right .tk-panel__heading').textContent();
  const hoverBox = (page: Page) => styleOf(page, '.tk-overlay-box--hover', ...BOX);
  const selectedBox = (page: Page) => styleOf(page, '.tk-overlay-box--selected', ...BOX);
  const lists = (page: Page) => page.locator('[data-list]:not([hidden])').evaluateAll((found) => found.map((list) => (list as HTMLElement).dataset.list));
  const expanded = (page: Page) => page.locator('[data-picker][aria-expanded="true"]').evaluateAll((found) => found.map((picker) => (picker as HTMLElement).dataset.picker));
  // by script: an open list covers the rows under it
  const press = (page: Page, selector: string) => page.locator(selector).evaluate((element: HTMLElement) => element.click());
  // a closed group hides its rows: the free value is typed by script
  const typeFree = (page: Page, property: string, value: string) => page.locator(`[data-free="${property}"]`).evaluate((field: HTMLInputElement, typed) => {
    field.value = typed;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }, value);
  async function pick(page: Page, property: string, value: string) {
    await page.locator(`[data-picker="${property}"]`).click();
    await page.locator(`[data-list="${property}"] [data-value="${value}"]`).click();
  }

  test('the outline stays on the last element of the page over the toolkit and over an SVG', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    await page.locator('.lab__top').hover();
    const top = await placeOf(page, '.lab__top');
    assert.deepEqual(await hoverBox(page), top);
    await page.locator('.tk-dock--right .tk-panel__heading').hover();
    assert.deepEqual(await hoverBox(page), top);
    await page.locator('#art').hover();
    assert.deepEqual(await hoverBox(page), top);
    assert.deepEqual(problems, []);
  });

  test('after leaving the mode the page does what it does, and Save, Discard and the keys do nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    await pick(page, 'gap', 'var(--space-lg)');
    await page.locator('.tk-dock--right [data-close-mode]').click();
    await page.locator('.tk-dock').first().waitFor({ state: 'detached' });
    requests.length = 0;
    await watchKeys(page);
    await page.keyboard.press('Control+s');
    await page.keyboard.press('Control+z');
    assert.deepEqual(await keysSeen(page), [['s', false], ['z', false]]);
    await page.evaluate(() => {
      dispatchEvent(new Event('tk-save'));
      dispatchEvent(new Event('tk-discard'));
    });
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.equal(await page.locator('.home__header').evaluate((header) => getComputedStyle(header).columnGap), '24px');
    await page.locator('.app-shell__link[href*="settings"]').click();
    await page.waitForURL((url) => url.pathname === '/pages/settings/');
    assert.deepEqual(problems, []);
  });

  test('Meta Z takes a style change back, as Ctrl Z does', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    const gap = () => page.locator('.home__header').evaluate((header) => getComputedStyle(header).columnGap);
    const before = await gap();
    await pick(page, 'gap', 'var(--space-lg)');
    assert.notEqual(await gap(), before);
    await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement | null)?.blur());
    await watchKeys(page);
    await page.keyboard.press('Meta+z');
    assert.deepEqual(await keysSeen(page), [['z', true]]);
    assert.equal(await gap(), before);
    assert.deepEqual(problems, []);
  });

  test('Ctrl S and Meta S are prevented even with nothing to save; Ctrl Z only with a style change and outside a field', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    requests.length = 0;
    await watchKeys(page);
    for (const key of ['Control+s', 'Meta+s', 'Control+z', 'x', 'Control+x']) await page.keyboard.press(key);
    assert.deepEqual(await keysSeen(page), [['s', true], ['s', true], ['z', false], ['x', false], ['x', false]]);
    await page.locator('[data-text="en|home.title"]').fill('Start');
    await page.locator('.tk-dock--right .tk-panel__heading').click();
    await keysSeen(page);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await keysSeen(page), [['z', false]]);
    await pick(page, 'gap', 'var(--space-lg)');
    await page.locator('[data-text="en|home.title"]').focus();
    await page.keyboard.press('Control+z');
    assert.deepEqual(await keysSeen(page), [['z', false]]);
    await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement).blur());
    await page.keyboard.press('Control+z');
    assert.deepEqual(await keysSeen(page), [['z', true]]);
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('the selection box follows the window and a scrolled box, its label below at the top and at the end near the panel', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    const label = () => page.locator('.tk-overlay-box--selected').evaluate((box) => [box.classList.contains('tk-overlay-box--label-below'), box.classList.contains('tk-overlay-box--label-end')]);
    await select(page, '.lab__top');
    assert.deepEqual(await label(), [true, false]);
    await select(page, '.lab__end');
    assert.deepEqual(await label(), [false, true]);
    const wide = await selectedBox(page);
    await page.setViewportSize({ width: 1100, height: 720 });
    await page.waitForFunction((left) => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-overlay-box--selected')!.style.left !== left, wide[0]!);
    assert.deepEqual(await selectedBox(page), await placeOf(page, '.lab__end'));
    await select(page, '.lab__inside');
    const before = await selectedBox(page);
    await page.locator('.lab__scroll').evaluate((box) => (box.scrollTop = 15));
    await page.waitForFunction((top) => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-overlay-box--selected')!.style.top !== top, before[1]!);
    assert.deepEqual(await selectedBox(page), await placeOf(page, '.lab__inside'));
    assert.deepEqual(problems, []);
  });

  test('one list open at a time; a click elsewhere or Escape closes it, a click in it or Enter outside the free value does not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    requests.length = 0;
    await press(page, '[data-picker="display"]');
    await press(page, '[data-picker="flex-wrap"]');
    assert.deepEqual([await lists(page), await expanded(page)], [['flex-wrap'], ['flex-wrap']]);
    await page.locator('[data-free="flex-wrap"]').click();
    assert.deepEqual(await lists(page), ['flex-wrap']);
    await press(page, '[data-picker="flex-wrap"]');
    assert.deepEqual([await lists(page), await expanded(page)], [[], []]);
    await page.locator('[data-picker="gap"]').click();
    await page.evaluate(() => {
      const seen = window as unknown as { escaped: number };
      seen.escaped = 0;
      addEventListener('keydown', (event) => event.key === 'Escape' && (seen.escaped += 1));
    });
    await page.keyboard.press('Escape');
    assert.deepEqual(await lists(page), []);
    assert.equal(await page.evaluate(() => (window as unknown as { escaped: number }).escaped), 0);
    await page.locator('.tk-dock--right .tk-panel__heading').click();
    await page.locator('[data-picker="gap"]').click();
    await page.locator('.tk-dock--right .tk-panel__heading').click();
    assert.deepEqual(await lists(page), []);
    await page.locator('[data-filter]').fill('gap');
    await page.locator('[data-filter]').press('Enter');
    assert.equal(await heading(page), 'header.home__header');
    const count = () => page.locator('.tk-floating-toolbar__save').getAttribute('data-unsaved');
    const gap = () => page.locator('.home__header').evaluate((header) => getComputedStyle(header).columnGap);
    assert.equal(await count(), '0');
    // in the free value, only Enter applies
    await press(page, '[data-picker="gap"]');
    await page.locator('[data-free="gap"]').fill('20px');
    await page.locator('[data-free="gap"]').press('End');
    assert.deepEqual([await gap(), await count(), await lists(page)], ['16px', '0', ['gap']]);
    await page.locator('[data-free="gap"]').press('Enter');
    assert.deepEqual([await gap(), await count()], ['20px', '1']);
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('a redraw keeps the scroll of the inspector and the focused picker', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    const body = page.locator('.tk-dock--right .tk-panel__body');
    await page.locator('[data-picker="gap"]').focus();
    // a little further than where the focus brought it
    const kept = await body.evaluate((element) => (element.scrollTop += 20));
    await page.locator('[data-list="gap"] [data-value="var(--space-lg)"]').evaluate((option: HTMLElement) => option.click());
    assert.equal(await body.evaluate((element) => element.scrollTop), kept);
    assert.equal(await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement | null)?.dataset.picker), 'gap');
    assert.deepEqual(problems, []);
  });

  test('a row: a value not declared is muted, with no resolved value and no Remove; the swatches take their color', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    const row = (property: string) => page.locator(`[data-prop-row="${property}"]`).evaluate((element) => [
      element.querySelector('.tk-token-field__value .tk-token-field__token')!.className,
      element.querySelector('.tk-token-field__resolved')!.textContent,
      String(element.querySelectorAll('[data-value=""]').length),
      String(element.querySelectorAll('[data-gradient]').length),
    ]);
    assert.deepEqual(await row('gap'), ['tk-token-field__token', '16px', '1', '0']);
    assert.deepEqual(await row('display'), ['tk-token-field__token', '', '1', '0']);
    assert.deepEqual(await row('top'), ['tk-token-field__token tk-text-muted', '', '0', '0']);
    assert.deepEqual(await row('background-image'), ['tk-token-field__token tk-text-muted', '', '0', '1']);
    assert.equal(await page.locator('[data-prop-row="color"] [data-value="var(--color-text)"] [data-swatch]').evaluate((swatch) => (swatch as HTMLElement).style.getPropertyValue('--tk-token-field-swatch')), 'var(--color-text)');
    assert.deepEqual(problems, []);
  });

  test('the texts of an element: at most eight keys, each once, attributes named, the language shown first and marked', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, '/pages/lab/?lang=fr&mode=edit');
    await page.locator('html[data-ready]').waitFor();
    await page.locator('.tk-dock--right .tk-panel').waitFor();
    requests.length = 0;
    await select(page, '.lab__keys', { x: 1, y: 1 });
    const keys = ['home.title', 'home.add', 'common.save', 'common.cancel', 'app.name', 'nav.settings', 'home.empty.title', 'home.empty.hint'];
    assert.deepEqual(await page.locator('.tk-edit-mode__text-key .tk-mono').allTextContents(), keys);
    assert.deepEqual(sorted(requests), sorted(keys.map((key) => get(`/__texts?key=${key}&space=`))));
    assert.deepEqual(await page.locator('.tk-edit-mode__text-key .tk-text-muted').allTextContents(), ['attribute aria-label']);
    const first = page.locator('.tk-edit-mode__text').first();
    assert.deepEqual(await first.locator('.tk-edit-mode__text-lang').allTextContents(), ['FrenchfrShown', 'Englishen']);
    assert.deepEqual(await first.locator('textarea').evaluateAll((fields) => fields.map((field) => [(field as HTMLElement).dataset.text, field.getAttribute('rows')])), [['fr|home.title', '1'], ['en|home.title', '1']]);
    assert.equal(await first.locator('.tk-edit-mode__uses .tk-text-secondary').getAttribute('title'), 'pages/home/index.html, pages/lab/index.html');
    assert.equal(await first.locator('.tk-edit-mode__uses .tk-text-secondary').textContent(), 'Used in 2 files');
    await first.locator('textarea').first().fill('x'.repeat(200));
    await page.locator('[data-picker="display"]').evaluate((picker: HTMLElement) => picker.click());
    await page.locator('[data-list="display"] [data-value="block"]').evaluate((option: HTMLElement) => option.click());
    assert.equal(await page.locator('[data-text="fr|home.title"]').getAttribute('rows'), '4');
    assert.equal(await page.locator('[data-group="texts"] .tk-edit-mode__dot').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('the layers: scripts and hidden elements left out, long texts cut, depth opened below three only around the selection', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    const layers = () => page.locator('.tk-dock--left .tk-edit-mode__layer').allTextContents();
    // shown by a style of their own, so that only their name leaves them out
    await page.evaluate(() => document.querySelector('main')!.append(...['script', 'style', 'template'].map((tag) => {
      const element = document.createElement(tag);
      element.style.display = 'block';
      return element;
    })));
    await select(page, '.lab__top');
    const closed = await layers();
    assert.deepEqual(closed.filter((text) => /script|style|template|covered/.test(text)), ['div.lab__covered']);
    assert.deepEqual(closed.filter((text) => text.startsWith('div.d')), ['div.d16', 'div.d15', 'div.d14', 'div.d13']);
    // the panels cover it: the click is sent to it
    const selectLeaf = async () => {
      await page.locator('.leaf').dispatchEvent('click');
      await textsRead(page);
    };
    await selectLeaf();
    assert.equal((await layers()).filter((text) => text.startsWith('div.d')).length, 15);
    await page.evaluate(() => document.querySelector('.leaf')!.classList.remove('leaf'));
    await select(page, '.lab__top');
    await page.locator('.d13 >> nth=0').evaluate((element) => (element.innerHTML = '<span class="leaf">A leaf text that is much too long to be listed</span>'));
    await selectLeaf();
    assert.deepEqual((await layers()).filter((text) => text.startsWith('span')), ['span.lab__leftl', 'span.lab__rightr', 'span.leafA leaf text that is much']);
    assert.deepEqual(problems, []);
  });

  test('on a page of a space the tokens are read level by level before the design', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, WELCOME);
    await page.locator('html[data-ready]').waitFor();
    requests.length = 0;
    await page.keyboard.press('e');
    await page.locator('.tk-dock--right .tk-empty-state h3').waitFor();
    assert.deepEqual(requests, [get('/tokens/tokens.css'), get('/__spaces'), get('/client/tokens/tokens.css'), get('/client/web/tokens/tokens.css'), get('/design.json')]);
    assert.deepEqual(problems, []);
  });

  for (const [name, fault, problem, read] of [
    ['refused', refuse, 'status: 400 GET /__spaces', ['/tokens/tokens.css', '/__spaces', '/design.json']],
    ['unreadable', unreadable, `pageerror: Unexpected token 'o', "not json" is not valid JSON`, ['/tokens/tokens.css', '/__spaces']],
  ] as const) {
    test(`with the spaces ${name} on a page of a space the mode ${name === 'refused' ? 'has the shared tokens' : 'stops'}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await openScreen(world, WELCOME);
      await page.locator('html[data-ready]').waitFor();
      requests.length = 0;
      await fault(page, '/__spaces');
      const failed = name === 'unreadable' ? page.waitForEvent('pageerror') : page.waitForResponse((response) => response.url().endsWith('/design.json'));
      await page.keyboard.press('e');
      await failed;
      await settled(page);
      assert.deepEqual(requests, read.map(get));
      assert.deepEqual(problems, [problem]);
    });
  }

  test('a click in the mode stops there: the document never gets it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await countAtDocument(page, 'click');
    await page.locator('h1').click();
    assert.equal(await reached(page), 0);
    assert.deepEqual(problems, []);
  });

  test('today: a list closed by a click elsewhere or by Escape keeps its picker marked open', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    await press(page, '[data-picker="gap"]');
    await page.locator('.tk-dock--right .tk-panel__heading').click();
    assert.deepEqual([await lists(page), await expanded(page)], [[], ['gap']]);
    await press(page, '[data-picker="display"]');
    await page.keyboard.press('Escape');
    assert.deepEqual([await lists(page), await expanded(page)], [[], ['display']]);
    assert.deepEqual(problems, []);
  });

  test('the language shown is the one of the page when the mode was loaded', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => (document.documentElement.lang = 'fr'));
    await select(page, '.home__header', { x: 300, y: 5 });
    assert.deepEqual(await page.locator('.tk-edit-mode__text').first().locator('.tk-edit-mode__text-lang').allTextContents(), ['EnglishenShown', 'Frenchfr']);
    assert.deepEqual(problems, []);
  });

  test('today: a text whose preview fails is still marked changed and counted, on the field', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    await page.locator('.lab__bad').dispatchEvent('click');
    await textsRead(page);
    const failed = page.waitForEvent('pageerror');
    await page.locator('[data-text="en|orders.title"]').fill('Other');
    await failed;
    assert.equal(await page.locator('.tk-edit-mode__text-field--changed [data-text="en|orders.title"]').count(), 1);
    assert.deepEqual(problems, ["pageerror: Failed to execute 'setAttribute' on 'Element': '' is not a valid attribute name."]);
  });

  test('a changed text keeps its mark when the panel is drawn again, and the box of the selection follows its size', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    const marked = () => page.locator('.tk-edit-mode__text-field--changed textarea').evaluateAll((fields) => fields.map((field) => (field as HTMLElement).dataset.text));
    const before = await selectedBox(page);
    await page.locator('[data-text="en|home.title"]').fill('A very long title that takes several lines of the header. '.repeat(3));
    assert.deepEqual(await marked(), ['en|home.title']);
    assert.deepEqual(await selectedBox(page), await placeOf(page, '.home__header'));
    assert.notDeepEqual(await selectedBox(page), before);
    await press(page, '[data-picker="gap"]');
    await press(page, '[data-list="gap"] [data-value="var(--space-lg)"]');
    assert.deepEqual(await marked(), ['en|home.title']);
    await page.locator('[data-text="en|home.title"]').fill('Home');
    assert.deepEqual(await marked(), []);
    assert.deepEqual(problems, []);
  });

  test('the filter and what was typed in it stay when the panel is drawn again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    await page.locator('[data-filter]').fill('gap');
    await press(page, '[data-list="gap"] [data-value="var(--space-lg)"]');
    assert.equal(await page.locator('[data-filter]').inputValue(), 'gap');
    assert.deepEqual(await page.locator('[data-prop-row]:visible').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.propRow)), ['gap']);
    assert.deepEqual(problems, []);
  });

  test('entering the mode again hides the outline left on an element', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('h1').hover();
    const outline = page.locator('.tk-overlay-box--hover');
    assert.equal(await outline.isVisible(), true);
    await page.locator('.tk-dock--right [data-close-mode]').click();
    await page.locator('.tk-dock').first().waitFor({ state: 'detached' });
    // where the panel will open: the pointer is over the toolkit once the mode is back
    await page.mouse.move(1200, 300);
    await page.keyboard.press('e');
    await page.locator('.tk-dock--right .tk-panel').waitFor();
    assert.equal(await outline.evaluate((box) => (box as HTMLElement).hidden), true);
    assert.deepEqual(problems, []);
  });

  test('Ctrl Shift S is Save too, and Ctrl Z in an input is left to the field', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    try {
      await select(page, '.home__header', { x: 300, y: 5 });
      await pick(page, 'gap', 'var(--space-lg)');
      await page.locator('[data-filter]').focus();
      await watchKeys(page);
      await page.keyboard.press('Control+z');
      assert.deepEqual(await keysSeen(page), [['z', false]]);
      requests.length = 0;
      await page.keyboard.press('Control+Shift+S');
      assert.deepEqual(await keysSeen(page), [['S', true]]);
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(writes(requests), [sent('PATCH', '/__styles', { file: 'pages/home/page.css', selector: '.home__header', property: 'gap', value: 'var(--space-lg)' })]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a row: the option declared is selected, long values are cut, and each file and kind has its icon', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    assert.deepEqual(await page.locator('[data-list="gap"] [aria-selected="true"]').allTextContents(), ['var(--space-md)']);
    assert.deepEqual(await drawnIcons(page, '.tk-edit-mode__file', 'page'), [true]);
    assert.deepEqual(await drawnIcons(page, '[data-picker="gap"] .tk-token-field__glyph, [data-picker="width"] .tk-token-field__glyph, [data-picker="border-radius"] .tk-token-field__glyph', 'measure'), [true, true, true]);
    assert.deepEqual(await drawnIcons(page, '[data-picker="display"] .tk-token-field__glyph', 'layers'), [true]);
    const free = (property: string, value: string) => typeFree(page, property, value);
    await free('width', 'calc(var(--space-lg) + var(--space-lg) + var(--space-lg))');
    assert.equal(await page.locator('[data-picker="width"] .tk-token-field__token').textContent(), 'calc(var(--space-lg) + var(--space-lg) +');
    await free('box-shadow', 'var(--shadow-card)');
    assert.equal((await page.locator('[data-picker="box-shadow"] .tk-token-field__resolved').textContent())!.length, 18);
    await select(page, 'ds-button button');
    assert.deepEqual(await drawnIcons(page, '.tk-edit-mode__file', 'component'), [true]);
    assert.deepEqual(problems, []);
  });

  test('the gradient goes from the first color to the second, with its angle', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, '.home__header', { x: 300, y: 5 });
    // the first color, the second, then the angle
    assert.deepEqual(await page.locator('.tk-edit-mode__gradient select').evaluateAll((selects) => selects.map((select) => Object.keys((select as HTMLElement).dataset).join())), ['gradientFrom', 'gradientTo', 'gradientAngle']);
    await page.locator('[data-gradient-from]').selectOption('var(--color-surface)', { force: true });
    await page.locator('[data-gradient-to]').selectOption('var(--color-accent)', { force: true });
    await page.locator('[data-gradient-angle]').selectOption('90deg', { force: true });
    await press(page, '[data-gradient="background-image"]');
    assert.equal(await page.locator('[data-free="background-image"]').inputValue(), 'linear-gradient(90deg, var(--color-surface), var(--color-accent))');
    assert.deepEqual(problems, []);
  });

  test('a language no browser names, a plural form, the files of a key and a missing text in the question', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const values = { en: 'Home', a_b: null };
    const { page, requests, problems } = await open(HOME, (p) => p.route((url) => url.pathname === '/__texts', (route) => route.fulfill({ json: { forms: ['home.title', 'home.title.one'], languages: ['en', 'a_b'], values: { 'home.title': values, 'home.title.one': values }, uses: ['components/a/a.js', 'components/b/b.js'] } })));
    await select(page, '.home__header', { x: 300, y: 5 });
    assert.deepEqual(await page.locator('.tk-edit-mode__text').first().locator('.tk-edit-mode__text-lang').allTextContents(), ['EnglishenShown', 'a_ba_b', 'Englishen · oneShown', 'a_ba_b · one']);
    requests.length = 0;
    await page.locator('[data-text="a_b|home.title"]').first().fill('New');
    await page.locator('[data-picker="gap"]').evaluate((picker: HTMLElement) => picker.click());
    await select(page, 'ds-button button');
    for (const property of ['width', 'color']) {
      await typeFree(page, property, property === 'width' ? '100%' : 'var(--color-text)');
    }
    await page.locator('[data-toolbar-save]').click();
    assert.equal(await page.locator('.tk-dialog .tk-edit-mode__file span').textContent(), 'components/button/button.css');
    assert.deepEqual((await page.locator('.tk-edit-mode__diff li').allTextContents()).map((line) => line.split('Used in')[0]), ['.button width — → 100%', '.button color var(--button-fg) → var(--color-text)', 'home.title · a_b — → New']);
    await page.keyboard.press('Escape');
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('the question shows a declaration removed with a dash', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page, 'ds-button button');
    await press(page, '[data-list="color"] [data-value=""]');
    await page.locator('[data-toolbar-save]').click();
    assert.deepEqual(await page.locator('.tk-edit-mode__diff li').allTextContents(), ['.button color var(--button-fg) → —']);
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  test('today: a refusal of the texts that says nothing leaves them being read, with an error nobody catches', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(HOME, (p) => refuse(p, '/__texts', { body: '' }));
    const failed = page.waitForEvent('pageerror');
    await page.locator('h1').click();
    await failed;
    assert.deepEqual(await page.locator('.tk-edit-mode__text p.tk-text-muted').allTextContents(), ['Reading the texts…', 'Reading the texts…']);
    assert.deepEqual(problems.filter((problem) => problem.startsWith('pageerror')), ["pageerror: Cannot read properties of undefined (reading 'some')"]);
  });

  test('without <main> the layers are those of the body, and an element with no class anywhere is selected itself', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(BARE, (p) => p.route('http://other.invalid/pages/bare/page.css', (route) => route.fulfill({ contentType: 'text/css', body: '.note { color: red; }' })));
    await page.evaluate(() => document.body.append(Object.assign(document.createElement('link'), { style: 'display: block' })));
    await page.locator('#deep').click();
    assert.equal(await heading(page), 'span');
    assert.deepEqual(await page.locator('.tk-dock--left .tk-edit-mode__layer').allTextContents(), ['div', 'spanDeep', 'p.blank', 'b', 'p.noteBare']);
    await page.locator('p.blank').dispatchEvent('click');
    assert.equal(await page.locator('.tk-edit-mode__texts-note').count(), 0);
    // the stylesheet of another origin has the path of the page's own: it is neither read nor written
    await page.locator('p.note').click();
    assert.equal(await page.locator('.tk-edit-mode__file span').textContent(), 'pages/bare/page.css');
    assert.deepEqual(await page.locator('.tk-edit-mode__target .tk-edit-mode__uses > *').allTextContents(), ['New rule', '1 element on this page']);
    assert.deepEqual(problems, []);
  });

  test('the layers are indented by depth up to three, and the current one is brought into view', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(LAB);
    await page.locator('.leaf').dispatchEvent('click');
    await textsRead(page);
    const depths = await page.locator('.tk-dock--left .tk-edit-mode__layer').evaluateAll((layers) => [...new Set(layers.map((layer) => [...layer.classList].find((name) => name.startsWith('tk-edit-mode__layer--d'))))]);
    assert.deepEqual(depths, ['tk-edit-mode__layer--d0', 'tk-edit-mode__layer--d1', 'tk-edit-mode__layer--d2', 'tk-edit-mode__layer--d3']);
    await page.setViewportSize({ width: 1280, height: 320 });
    await page.locator('.lab__bottom').dispatchEvent('click');
    await textsRead(page);
    assert.equal(await page.locator('.tk-dock--left').evaluate((panel) => {
      const box = panel.getBoundingClientRect();
      const current = panel.querySelector('[aria-current="true"]')!.getBoundingClientRect();
      return current.top >= box.top && current.bottom <= box.bottom;
    }), true);
    assert.deepEqual(problems, []);
  });
});
