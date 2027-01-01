// The comments screen: what screen-comments does not pin (DT-19b-5). A test named `today: …` pins a known defect. The tests
// need Chrome or Edge (or DESIGN_BROWSER): helpers/browser.mts.
import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { MARKUP, TYPED } from './helpers/canvas-details.mts';
import { atPath, changeDesign, openScreen, prepareDesign, resetDesign, settled, useScreens, writes } from './helpers/screens.mts';

describe('the details of the comments screen', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  async function open(path: string) {
    const opened = await openScreen(world, path);
    await opened.page.locator('.tk-comments__main > *').first().waitFor();
    return opened;
  }
  const ids = (page: Page) => page.locator('.tk-comments__link').evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.id));

  test('today: after a write, the search field holds the search without its spaces and capitals (DT-194)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en&status=all');
    const search = page.locator('[data-search]');
    await search.fill('  SETTINGS ');
    assert.deepEqual(await ids(page), ['C-003']);
    assert.equal(await search.inputValue(), '  SETTINGS ');
    await page.locator('.tk-comments__detail-host [data-status="open"]').click();
    await page.locator('.tk-toast', { hasText: 'C-003' }).waitFor();
    assert.equal(await search.inputValue(), 'settings');
    assert.deepEqual(await ids(page), ['C-003']);
    assert.deepEqual(problems, []);
  });

  test('a note typed is not kept when another comment is selected, and nothing is written', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('/comments/?lang=en&status=all');
    requests.length = 0;
    await page.locator('[data-note]').fill('Not sent');
    await page.locator('.tk-comments__link[data-id="C-001"]').click();
    await page.locator('.tk-comments__link[data-id="C-004"]').click();
    assert.equal(await page.locator('[data-note]').inputValue(), '');
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  // -- what the design writes, at each place it is shown (CR-147)

  test('the texts of comments are written as text in the list, the detail, its fields and the search', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const anchor = { selector: MARKUP, marker: MARKUP, component: MARKUP, i18n: MARKUP, text: MARKUP, tag: MARKUP };
    const comment = (id: string, status: string) => ({ id, status, page: '/pages/home/', state: MARKUP, lang: MARKUP, anchor, origin: { ...anchor, on: '2026-12-01' }, body: TYPED, createdOn: '2026-12-01', history: [{ on: '2026-12-01', by: MARKUP, status: 'open', note: MARKUP }] });
    const { page, problems } = await openScreen(world, '/comments/?lang=en&status=all', async (p) => {
      await p.route(atPath('/__comments'), (route) => route.fulfill({ json: route.request().method() === 'GET' ? [comment('C-001', 'open'), comment('C-002', 'done')] : comment('C-002', 'open') }));
      await changeDesign(p, (design) => { design.pages.find((item) => item.id === 'home')!.title = MARKUP; });
    });
    await page.locator('.tk-comments__link').first().waitFor();
    const texts = (selector: string) => page.locator(selector).allTextContents();
    const made = () => page.locator('.tk-comments__bar b, .tk-comments__main b, .tk-comments__detail-host b').count();
    const where = `[${MARKUP}] · ${MARKUP} · ${MARKUP}`;
    for (const id of ['C-001', 'C-002']) {
      await page.locator(`.tk-comments__link[data-id="${id}"]`).click();
      assert.deepEqual(await texts('.tk-comments__page > span:not(.tk-comments__count)'), [MARKUP]);
      assert.deepEqual(await texts('.tk-comments__summary > span:first-child'), [TYPED, TYPED]);
      assert.deepEqual(await texts('.tk-comments__where > .tk-mono'), [where, where]);
      assert.ok((await texts('.tk-comments__where > .tk-text-muted'))[0]!.startsWith(`${MARKUP} · ${MARKUP} · `));
      assert.deepEqual(await texts('.tk-comments__anchor dd'), [MARKUP, where, MARKUP, `“${MARKUP}”`, `${MARKUP} · ${MARKUP}`, `${where} “${MARKUP}”`]);
      assert.deepEqual(await page.locator('.tk-comments__anchor dd[title]').evaluateAll((all) => all.map((item) => item.getAttribute('title'))), [MARKUP, MARKUP]);
      assert.deepEqual(await texts('.tk-comments__history strong'), [MARKUP]);
      assert.deepEqual(await texts('.tk-comments__note'), [MARKUP]);
      assert.equal(id === 'C-001' ? await page.locator('[data-body]').inputValue() : await page.locator('.tk-comments__quote').textContent(), TYPED);
      assert.equal(await made(), 0);
    }
    await page.locator('[data-search]').fill(MARKUP);
    // a write draws the bar again, with the search in its field
    await page.locator('.tk-comments__detail-host [data-status="open"]').click();
    await page.locator('.tk-toast').waitFor();
    assert.equal(await page.locator('[data-search]').inputValue(), MARKUP);
    assert.equal(await made(), 0);
    assert.deepEqual(problems, []);
  });

  // -- what is drawn

  test('a comment not to check has a plain heading, and "Mark done" stands out only on one to check', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en&status=all');
    const eyebrow = () => page.locator('.tk-comments__detail-host .tk-panel__header .tk-eyebrow').textContent();
    const primary = () => page.locator('.tk-comments__detail-host [data-status="done"]').evaluate((element) => element.classList.contains('tk-button--primary'));
    await page.locator('.tk-comments__link[data-id="C-002"]').click();
    assert.equal(await eyebrow(), 'Waiting for your check');
    assert.equal(await primary(), true);
    await page.locator('.tk-comments__link[data-id="C-001"]').click();
    assert.equal(await eyebrow(), 'Comment');
    assert.equal(await primary(), false);
    assert.deepEqual(problems, []);
  });

  test('an empty list shows a check on what is to check, a comment on the other filters', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/comments/?lang=en', (p) => p.route(atPath('/__comments'), (route) => route.fulfill({ json: [] })));
    await page.locator('.tk-comments__main .tk-empty-state').waitFor();
    // the icon shown, and the two it can be, as the page writes them
    const icons = () => page.evaluate(async () => {
      const { icon } = await import(String('/lib/ui.js'));
      const written = (html: string) => Object.assign(document.createElement('div'), { innerHTML: html }).innerHTML;
      const shown = document.querySelector('.tk-comments__main .tk-empty-state__icon')!.innerHTML;
      return ['check', 'comment'].filter((name) => written(icon(name, 'lg')) === shown);
    });
    assert.deepEqual(await icons(), ['check']);
    await page.locator('.tk-comments__bar [data-value="open"]').click();
    assert.deepEqual(await icons(), ['comment']);
    assert.deepEqual(problems, []);
  });

  test('the text shown is cut after 80 characters, that of the origin after 40', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const comment = (id: string, over: number) => {
      const anchor = { selector: 'h1', marker: '', component: '', i18n: '', text: 'a'.repeat(80 + over), tag: 'h1' };
      return { id, status: 'open', page: '/pages/home/', state: 'default', lang: 'en', anchor, origin: { ...anchor, text: 'o'.repeat(40 + over), on: '2026-12-01' }, body: id, createdOn: '2026-12-01', history: [] };
    };
    const { page, problems } = await openScreen(world, '/comments/?lang=en&status=all', (p) => p.route(atPath('/__comments'), (route) => route.fulfill({ json: [comment('C-001', 0), comment('C-002', 1)] })));
    await page.locator('.tk-comments__link').first().waitFor();
    for (const id of ['C-001', 'C-002']) {
      await page.locator(`.tk-comments__link[data-id="${id}"]`).click();
      const shown = await page.locator('.tk-comments__anchor dd').allTextContents();
      assert.deepEqual([shown[2], shown[4]], [`“${'a'.repeat(80)}”`, `h1 “${'o'.repeat(40)}”`], id);
    }
    assert.deepEqual(problems, []);
  });
});
