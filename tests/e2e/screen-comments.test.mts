// The comments screen as it behaves today (DT-19b, P0): what it asks, its filters, search and groups, the selected comment,
// and what each write says when it is accepted, refused or does not reach the server. A test named `today: …` pins a known
// defect. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, sent, settled, toastTexts, unreachable, unreadable, useScreens } from './helpers/screens.mts';

const READS = ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'].map(get);
type Kept = { id: string; status: string; body: string; history: { status: string; note: string }[] };

describe('the comments screen', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  const kept = (id: string) => (JSON.parse(readDesignFile(world, 'comments.json')) as { comments: Kept[] }).comments.find((comment) => comment.id === id);
  async function open(path = '/comments/?lang=en', before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, path, before);
    await opened.page.locator('.tk-comments__main > *').first().waitFor();
    return opened;
  }
  const ids = (page: Page) => page.locator('.tk-comments__link').evaluateAll((links) => links.map((link) => (link as HTMLElement).dataset.id));
  const groups = (page: Page) => page.locator('.tk-comments__page').allTextContents();
  const selected = (page: Page) => page.locator('.tk-comments__link[aria-current="true"]').getAttribute('data-id');
  const detail = (page: Page) => page.locator('.tk-comments__detail-host .tk-panel__heading').textContent();
  const filters = (page: Page) => page.locator('.tk-comments__bar .tk-segmented__option').allTextContents();
  const filter = (page: Page, value: string) => page.locator(`.tk-comments__bar [data-value="${value}"]`).click();
  const toast = (page: Page, text: string) => page.locator('.tk-toast', { hasText: text }).waitFor();
  const press = (page: Page, attribute: string) => page.locator(`.tk-comments__detail-host [${attribute}]`).click();
  const confirm = (page: Page) => page.locator('.tk-dialog__actions .tk-button').last().click();
  const footer = (page: Page) => page.locator('.tk-panel__footer .tk-button__label').allTextContents();

  test('the data requests in order, and what is to check shown first', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    assert.deepEqual(requests, READS);
    assert.deepEqual(await filters(page), ['To check 1', 'Open 2', 'Done 1', 'All']);
    assert.equal(await page.locator('.tk-comments__summary-line').textContent(), '2 open · 1 to check · 1 done');
    assert.deepEqual(await ids(page), ['C-002']);
    assert.equal(await selected(page), 'C-002');
    assert.equal(await detail(page), 'C-002');
    assert.equal(await page.locator('.tk-comments__detail-host .tk-eyebrow').first().textContent(), 'Waiting for your check');
    assert.equal(await page.locator('.tk-comments__quote').textContent(), 'Show the count on the right');
    assert.equal(await page.locator('[data-body]').count(), 0);
    assert.deepEqual(await page.locator('.tk-comments__anchor dt').allTextContents(), ['Page', 'Element', 'Text key', 'Text shown', 'State · language']);
    assert.deepEqual(await page.locator('.tk-comments__anchor dd').allTextContents(), ['Home', 'p', 'home.list.count', '“3 items”', 'default · en']);
    assert.deepEqual(await page.locator('.tk-comments__history li').allTextContents(), ['Your name opened itDec 1, 2026', 'agent marked it resolvedDone.Dec 2, 2026']);
    assert.deepEqual(await footer(page), ['Delete', 'Go to the element', 'Reopen', 'Mark done']);
    assert.equal(await page.locator('.tk-panel__footer a').getAttribute('href'), '/pages/home/?state=default&lang=en&comment=C-002&mode=comment');
    assert.equal(await page.locator('.tk-tool-shell__count').textContent(), '2');
    assert.deepEqual(problems, []);
  });

  test('the filters and ?status, the groups by page, the newest first, and the one selected', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await filter(page, 'all');
    assert.deepEqual(await ids(page), ['C-004', 'C-003', 'C-002', 'C-001']);
    assert.deepEqual(await groups(page), ['Orders1', 'Settings1', 'Home2']);
    assert.equal(await selected(page), 'C-004');
    await page.locator('.tk-comments__link[data-id="C-001"]').click();
    assert.equal(await selected(page), 'C-001');
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.locator('[data-body]').inputValue(), 'Make the title larger');
    assert.deepEqual(await footer(page), ['Delete', 'Go to the element', 'Save the text', 'Mark done']);
    await filter(page, 'open');
    assert.deepEqual(await ids(page), ['C-004', 'C-001']);
    assert.equal(await selected(page), 'C-004');
    await filter(page, 'done');
    assert.deepEqual(await ids(page), ['C-003']);
    assert.deepEqual(await footer(page), ['Delete', 'Go to the element', 'Reopen']);
    await settled(page);
    assert.deepEqual(requests, []);
    const asked = await open('/comments/?lang=en&status=open');
    assert.deepEqual(await ids(asked.page), ['C-004', 'C-001']);
    const none = await open('/comments/?lang=en&status=nothing');
    assert.equal(await none.page.locator('.tk-comments__main h2').textContent(), 'No comment here');
    assert.equal(await detail(none.page), 'Comment');
    assert.equal(await none.page.locator('.tk-comments__detail-host h3').textContent(), 'No comment selected');
    assert.deepEqual([...problems, ...asked.problems, ...none.problems], []);
  });

  test('the search looks in the id, the text, the element and the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en&status=all');
    const search = page.locator('[data-search]');
    for (const [query, found] of [['c-003', ['C-003']], ['  LARGER ', ['C-001']], ['p', ['C-004', 'C-002']], ['orders', ['C-004']], ['settings', ['C-003']], ['', ['C-004', 'C-003', 'C-002', 'C-001']]] as const) {
      await search.fill(query);
      assert.deepEqual(await ids(page), found, query);
    }
    await search.fill('zzz');
    assert.equal(await page.locator('.tk-comments__main h2').textContent(), 'No comment here');
    assert.equal(await page.locator('.tk-comments__detail-host h3').textContent(), 'No comment selected');
    // the search stays when the filter changes
    await filter(page, 'done');
    assert.equal(await search.inputValue(), 'zzz');
    assert.deepEqual(problems, []);
  });

  test('a comment named by the address is selected among all', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en#C-001');
    assert.equal(await page.locator('.tk-comments__bar [aria-pressed="true"]').getAttribute('data-value'), 'all');
    assert.equal(await selected(page), 'C-001');
    assert.equal(await detail(page), 'C-001');
    assert.deepEqual(problems, []);
  });

  test('comments on a component, a spec and a page of a space: their groups, icons, element, first pin and link', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const anchor = { selector: 'main > ds-button', marker: '', component: '', i18n: '', text: '', tag: 'button' };
    const added = (id: string, page: string, more: object = {}) => ({ id, status: 'open', page, state: 'default', lang: 'en', anchor, body: `Note ${id}`, createdOn: '2026-12-01', history: [{ on: '2026-12-01', by: 'Your name', status: 'open', note: '' }], ...more });
    const file = JSON.parse(readDesignFile(world, 'comments.json')) as { comments: object[] };
    file.comments.push(
      added('C-005', '/components/button/demo.html'),
      added('C-006', '/client/spec/'),
      added('C-007', '/client/web/pages/welcome/', {
        anchor: { ...anchor, marker: 'welcome.header', component: 'ds-button', text: 'Save' },
        origin: { selector: 'main > ds-badge', marker: 'welcome.header', component: 'ds-badge', i18n: '', text: 'Save', tag: 'span' },
        createdOn: '2026-12-05T14:30:00Z',
        history: [{ on: '2026-12-05T14:30:00Z', by: 'Your name', status: 'open', note: '' }],
      }),
    );
    writeFileSync(join(world.dir, 'comments.json'), `${JSON.stringify(file, null, 2)}\n`);
    const { page, problems } = await open('/comments/?lang=en&status=all', async (p) => {
      const session = await p.context().newCDPSession(p);
      await session.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    });
    assert.deepEqual(await groups(page), ['Welcome · Client web1', 'Specification · Client1', 'button1', 'Orders1', 'Settings1', 'Home2']);
    const PAGE_ICON = '<path d="M4 1.5h5.5L12 4v10.5H4z"></path><path d="M9.5 1.5V4H12"></path>';
    const COMPONENT_ICON = '<path d="M8 1.5 11 4.5 8 7.5 5 4.5z"></path><path d="M8 8.5 11 11.5 8 14.5 5 11.5z"></path><path d="M4.5 5 1.5 8l3 3"></path><path d="M11.5 5l3 3-3 3"></path>';
    assert.deepEqual(await page.locator('.tk-comments__page svg').evaluateAll((icons) => icons.map((svg) => svg.innerHTML)), [PAGE_ICON, PAGE_ICON, COMPONENT_ICON, PAGE_ICON, PAGE_ICON, PAGE_ICON]);
    assert.equal(await selected(page), 'C-007');
    assert.deepEqual(await page.locator('.tk-comments__anchor dt').allTextContents(), ['Page', 'Element', 'Text shown', 'State · language', 'First pinned on']);
    assert.deepEqual(await page.locator('.tk-comments__anchor dd').allTextContents(), ['Welcome · Client web', '[welcome.header] · ds-button · button', '“Save”', 'default · en', '[welcome.header] · ds-badge · span “Save”']);
    assert.deepEqual(await page.locator('.tk-comments__history li').allTextContents(), ['Your name opened itDec 5, 02:30 PM']);
    assert.equal(await page.locator('.tk-comments__link[data-id="C-007"] .tk-comments__where .tk-text-muted').textContent(), 'default · en · Dec 5, 02:30 PM');
    assert.equal(await page.locator('.tk-panel__footer a').getAttribute('href'), '/client/web/pages/welcome/?state=default&lang=en&comment=C-007&mode=comment');
    await page.locator('[data-search]').fill('welcome.header');
    assert.deepEqual(await ids(page), ['C-007']);
    assert.deepEqual(problems, []);
  });

  // -- accepted writes

  test('the text of an open comment is saved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open('/comments/?lang=en#C-001');
    requests.length = 0;
    await page.locator('[data-body]').fill('A bigger title');
    await pauseClock(page);
    await press(page, 'data-save-text');
    await toast(page, 'C-001: text saved');
    assert.deepEqual(requests, [sent('PATCH', '/__comments/C-001', { body: 'A bigger title' })]);
    assert.equal(kept('C-001')!.body, 'A bigger title');
    assert.equal(await page.locator('.tk-comments__link[data-id="C-001"] .tk-comments__summary > span').first().textContent(), 'A bigger title');
    assert.deepEqual(problems, []);
  });

  test('a comment is marked done, and reopened with a note', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await pauseClock(page);
    await press(page, 'data-status="done"');
    await toast(page, 'C-002 marked done');
    assert.equal(await page.locator('.tk-comments__main h2').textContent(), 'Nothing to check');
    assert.deepEqual(await filters(page), ['To check 0', 'Open 2', 'Done 2', 'All']);
    await filter(page, 'done');
    await page.locator('.tk-comments__link[data-id="C-002"]').click();
    await page.locator('[data-note]').fill('Still at the left');
    await press(page, 'data-status="open"');
    await toast(page, 'C-002 reopened');
    assert.deepEqual(requests, [sent('PATCH', '/__comments/C-002', { status: 'done', note: '' }), sent('PATCH', '/__comments/C-002', { status: 'open', note: 'Still at the left' })]);
    assert.equal(kept('C-002')!.status, 'open');
    assert.equal(kept('C-002')!.history.at(-1)!.note, 'Still at the left');
    assert.deepEqual(await filters(page), ['To check 0', 'Open 3', 'Done 1', 'All']);
    assert.deepEqual(await ids(page), ['C-003']);
    // the count of the navigation is the one of the arrival
    assert.equal(await page.locator('.tk-tool-shell__count').textContent(), '2');
    assert.deepEqual(problems, []);
  });

  test('a comment is deleted after a question', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await press(page, 'data-delete');
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Delete this comment?');
    assert.equal(await page.locator('.tk-dialog__body').textContent(), 'C-002 and its history will be removed from comments.json (only git can bring it back).');
    await page.keyboard.press('Escape');
    await settled(page);
    assert.deepEqual(requests, []);
    await press(page, 'data-delete');
    await pauseClock(page);
    await confirm(page);
    await toast(page, 'C-002 deleted');
    assert.deepEqual(requests, [sent('DELETE', '/__comments/C-002', {})]);
    assert.equal(kept('C-002'), undefined);
    assert.deepEqual(await filters(page), ['To check 0', 'Open 2', 'Done 1', 'All']);
    assert.equal(await page.locator('.tk-comments__main h2').textContent(), 'Nothing to check');
    assert.deepEqual(problems, []);
  });

  // -- refused writes

  test('a text refused by the server is said with its text, and what was typed stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en#C-001', (p) => refuse(p, '/__comments/C-001', { body: 'no room' }));
    await page.locator('[data-body]').fill('A bigger title');
    await press(page, 'data-save-text');
    await toast(page, 'Not saved: no room');
    assert.equal(await page.locator('[data-body]').inputValue(), 'A bigger title');
    assert.equal(kept('C-001')!.body, 'Make the title larger');
    assert.deepEqual(problems, ['status: 400 PATCH /__comments/C-001']);
  });

  test('a refused change of status or delete is said, and the comment stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en', (p) => refuse(p, '/__comments/C-002', { body: 'no' }));
    await press(page, 'data-status="done"');
    await toast(page, 'Not saved: no');
    await page.locator('[data-toast-close]').click();
    await press(page, 'data-delete');
    await confirm(page);
    await toast(page, 'Not saved: no');
    assert.equal(await detail(page), 'C-002');
    assert.deepEqual(await filters(page), ['To check 1', 'Open 2', 'Done 1', 'All']);
    assert.equal(kept('C-002')!.status, 'resolved');
    assert.deepEqual(problems, ['status: 400 PATCH /__comments/C-002', 'status: 400 DELETE /__comments/C-002']);
  });

  // -- writes that do not reach the server

  test('today: with the server stopped, no write of a comment shows a message (DT-134)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const cases = [
      ['#C-001', 'data-save-text', 'PATCH', 'C-001'],
      ['#C-002', 'data-status="done"', 'PATCH', 'C-002'],
      ['#C-003', 'data-status="open"', 'PATCH', 'C-003'],
      ['#C-002', 'data-delete', 'DELETE', 'C-002'],
    ] as const;
    for (const [hash, attribute, method, id] of cases) {
      const { page, problems } = await open(`/comments/?lang=en${hash}`, (p) => unreachable(p, `/__comments/${id}`));
      const thrown = page.waitForEvent('pageerror');
      await press(page, attribute);
      if (method === 'DELETE') await confirm(page);
      await thrown;
      assert.deepEqual(await toastTexts(page), []);
      assert.equal(await detail(page), id);
      assert.deepEqual(problems, [`failed: ${method} /__comments/${id} net::ERR_FAILED`, 'pageerror: Failed to fetch']);
      await page.close();
    }
  });

  test('an accepted write with an unreadable answer shows nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/comments/?lang=en', (p) => unreadable(p, '/__comments/C-002'));
    const thrown = page.waitForEvent('pageerror');
    await press(page, 'data-status="done"');
    await thrown;
    assert.deepEqual(await toastTexts(page), []);
    assert.deepEqual(await filters(page), ['To check 1', 'Open 2', 'Done 1', 'All']);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  // -- the first read

  test('a refused or unreachable list shows no comment', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    for (const [fail, line] of [[refuse, 'status: 400 GET /__comments'], [unreachable, 'failed: GET /__comments net::ERR_FAILED']] as const) {
      const { page, requests, problems } = await open('/comments/?lang=en', (p) => fail(p, '/__comments'));
      assert.deepEqual(requests, READS);
      assert.deepEqual(await filters(page), ['To check 0', 'Open 0', 'Done 0', 'All']);
      assert.equal(await page.locator('.tk-comments__main h2').textContent(), 'Nothing to check');
      assert.deepEqual(problems, [line]);
      await page.close();
    }
  });

  test('an unreadable list stops the screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, '/comments/?lang=en', (p) => unreadable(p, '/__comments'));
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('.tk-comments__bar').textContent(), '');
    assert.deepEqual(requests, READS.slice(0, 3));
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });
});
