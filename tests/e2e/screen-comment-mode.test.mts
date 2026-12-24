// The Comment mode of a design page as it behaves today (DT-19b, P0): the pins, the composer, the list and a comment's
// thread, each write accepted, refused and unreachable, and what a first read that fails leaves. The tests need Chrome or
// Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, sent, settled, toastMessages, unreachable, unreadable, useScreens, writes } from './helpers/screens.mts';

const HOME = '/pages/home/?lang=en';
const ANCHOR = { selector: 'body > ds-app-shell > div > main > header > h1', marker: 'home.header', component: '', i18n: 'home.title', text: 'Home', tag: 'h1' };
const POST = sent('POST', '/__comments', { page: '/pages/home/', state: 'default', lang: 'en', anchor: ANCHOR, body: 'Too small' });

interface Stored { id: string; status: string; body: string; history: { status: string; note: string }[] }

describe('the Comment mode', () => {
  const world = useScreens(prepareDesign);

  const stored = () => (JSON.parse(readDesignFile(world, 'comments.json')) as { comments: Stored[] }).comments;
  const storedOne = (id: string) => stored().find((comment) => comment.id === id);
  async function open(path = HOME, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `${path}&mode=comment`, before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const panel = (page: Page) => page.locator('.tk-dock--right .tk-panel');
  const composer = (page: Page) => page.locator('.tk-comment-mode__composer');
  const pins = (page: Page) => page.locator('.tk-pins .tk-comment-pin').evaluateAll((found) => found.map((pin) => [(pin as HTMLElement).dataset.id, pin.className.replace('tk-comment-pin ', ''), pin.textContent].join(' ')));
  const bodies = (page: Page) => page.locator('.tk-comment-mode__body').allTextContents();
  const filters = (page: Page) => page.locator('.tk-comment-mode__filters .tk-segmented__option').allTextContents();
  const filterBy = (page: Page, value: string) => page.locator(`.tk-comment-mode__filters [data-value="${value}"]`).click();
  const thread = async (page: Page, id: string) => {
    await page.locator(`.tk-pins [data-id="${id}"]`).click();
    await panel(page).locator('.tk-panel__heading', { hasText: id }).waitFor();
  };
  async function write(page: Page, body: string) {
    await page.locator('h1').click();
    await composer(page).locator('textarea').fill(body);
  }
  const send = (page: Page) => composer(page).locator('[data-send]').click();
  const dialogOk = (page: Page) => page.locator('.tk-dialog [data-dialog-value="ok"]').click();

  test('the pins of the page and the list of the open comments, the comments read once more on entering', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    requests.length = 0;
    await page.keyboard.press('c');
    await panel(page).waitFor();
    assert.deepEqual(requests, [get('/__comments')]);
    assert.deepEqual(await pins(page), ['C-001 tk-comment-pin--open 1Open comment 1', 'C-002 tk-comment-pin--resolved 2Comment 2 to check']);
    assert.equal(await page.locator('.tk-pins [data-id="C-001"]').getAttribute('title'), 'C-001: Make the title larger');
    assert.deepEqual(await filters(page), ['Open 1', 'To check 1', 'Done 0', 'All']);
    assert.deepEqual(await bodies(page), ['Make the title larger']);
    assert.equal(await page.locator('.tk-comment-mode__where').textContent(), 'h1');
    assert.equal(await page.locator('.tk-comment-mode__meta').textContent(), 'default · en · Dec 1, 2026');
    assert.equal(await page.locator('.tk-comment-mode__tip span').textContent(), 'Click any element of the page to comment on it.');
    assert.equal(await panel(page).locator('a[aria-label="All comments"]').getAttribute('href'), '/comments/');
    await filterBy(page, 'done');
    assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'No comment with this status');
    await filterBy(page, 'all');
    assert.deepEqual(await bodies(page), ['Show the count on the right', 'Make the title larger']);
    assert.deepEqual(problems, []);
  });

  test('a page without comments says how to leave one, and leaving the mode takes the pins and the composer away', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/client/web/pages/welcome/?lang=en');
    assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'No comment on this page');
    assert.equal(await panel(page).locator('.tk-empty-state p').textContent(), 'Click any element of the page to leave one.');
    assert.equal(await page.locator('.tk-comment-mode__filters').count(), 0);
    await page.locator('h1').click();
    await panel(page).locator('[data-close-mode]').click();
    await page.locator('.tk-dock').waitFor({ state: 'detached' });
    assert.equal(await composer(page).count(), 0);
    assert.equal(await page.locator('.tk-pins').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the composer names what was clicked; Cancel and Escape close it, an empty text sends nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('h1').click();
    assert.equal(await composer(page).getAttribute('aria-label'), 'New comment');
    assert.equal(await page.locator('.tk-comment-mode__composer-target').textContent(), '[home.header] h1 · “Home”');
    assert.equal(await page.locator('.tk-comment-mode__composer-context').textContent(), 'State default · en');
    await composer(page).locator('textarea').fill('   ');
    await send(page);
    await composer(page).locator('textarea').press('Control+Enter');
    assert.equal(await composer(page).count(), 1);
    await composer(page).locator('[data-cancel]').click();
    assert.equal(await composer(page).count(), 0);
    await page.locator('h1').click();
    await page.keyboard.press('Escape');
    assert.equal(await composer(page).count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'comment');
    // one composer at a time, on the last element clicked
    await page.locator('h1').click();
    await page.locator('.app-shell__brand').click();
    assert.equal(await composer(page).count(), 1);
    assert.equal(await page.locator('.tk-comment-mode__composer-target').textContent(), 'p · “My application”');
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  for (const how of ['the button', 'Ctrl Enter'] as const) {
    test(`a comment sent by ${how}: the request with its anchor, the new pin, the list and the toast`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        const { page, requests, problems } = await open();
        await write(page, 'Too small');
        await pauseClock(page);
        if (how === 'the button') await send(page);
        else await composer(page).locator('textarea').press('Control+Enter');
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(requests, [POST]);
        assert.deepEqual(await toastMessages(page), ['C-005 added']);
        assert.equal(await composer(page).count(), 0);
        assert.equal((await pins(page)).length, 3);
        assert.deepEqual(await bodies(page), ['Too small', 'Make the title larger']);
        assert.equal(storedOne('C-005')?.body, 'Too small');
        // the toolbar keeps the count it read at load
        assert.equal(await page.locator('.tk-floating-toolbar__badge').textContent(), '1');
        assert.deepEqual(problems, []);
      } finally {
        resetDesign(world);
      }
    });
  }

  test('a refused comment says so and keeps the composer with its text', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open(HOME, (p) => refuse(p, '/__comments', { method: 'POST' }));
    await write(page, 'Too small');
    await send(page);
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toastMessages(page), ['Not saved: refused']);
    assert.equal(await page.locator('.tk-toast').getAttribute('role'), 'alert');
    assert.equal(await composer(page).locator('textarea').inputValue(), 'Too small');
    assert.equal((await pins(page)).length, 2);
    assert.deepEqual(requests, [POST]);
    assert.deepEqual(problems, ['status: 400 POST /__comments']);
  });

  test('today: with the server stopped a comment sent says nothing (DT-134)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(HOME, (p) => unreachable(p, '/__comments', { method: 'POST' }));
    await write(page, 'Too small');
    const failed = page.waitForEvent('pageerror');
    await send(page);
    await failed;
    assert.equal(await page.locator('.tk-toast').count(), 0);
    assert.equal(await composer(page).locator('textarea').inputValue(), 'Too small');
    assert.deepEqual(problems, ['failed: POST /__comments net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  test('a thread: the text of an open comment, where it is, its history and its buttons', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await thread(page, 'C-001');
    assert.equal(await panel(page).locator('.tk-panel__heading').textContent(), 'C-001');
    assert.equal(await panel(page).locator('[data-body]').inputValue(), 'Make the title larger');
    assert.deepEqual(await panel(page).locator('.tk-comment-mode__anchor dd').allTextContents(), ['h1', '“Home”', 'default · en']);
    assert.deepEqual(await panel(page).locator('.tk-panel__footer button').allTextContents(), ['Delete', 'Save the text', 'Mark done']);
    // today: the pin of the thread is not marked, the pins being drawn again when the panel opens
    assert.equal(await page.locator('.tk-pins [data-id="C-001"]').getAttribute('aria-pressed'), null);
    assert.equal(await page.locator('.tk-overlay-box--hover').isVisible(), true);
    await panel(page).locator('[data-back]').click();
    await panel(page).locator('.tk-comment-mode__list [data-open="C-001"]').click();
    await panel(page).locator('.tk-panel__heading', { hasText: 'C-001' }).waitFor();
    await thread(page, 'C-002');
    assert.equal(await panel(page).locator('.tk-comment-mode__quote').textContent(), 'Show the count on the right');
    assert.deepEqual(await panel(page).locator('.tk-comment-mode__history li > span:nth-child(2)').allTextContents(), ['Your name opened it', 'agent marked it resolvedDone.']);
    assert.deepEqual(await panel(page).locator('.tk-panel__footer button').allTextContents(), ['Delete', 'Reopen', 'Mark done']);
    assert.deepEqual(problems, []);
  });

  test('an open comment edited is written and shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await thread(page, 'C-001');
      await panel(page).locator('[data-body]').fill('Larger');
      await pauseClock(page);
      await panel(page).locator('[data-save-text]').click();
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(requests, [sent('PATCH', '/__comments/C-001', { body: 'Larger' })]);
      assert.deepEqual(await toastMessages(page), ['C-001: text saved']);
      assert.equal(storedOne('C-001')?.body, 'Larger');
      // the thread stays; the pin has the new text
      assert.equal(await panel(page).locator('.tk-panel__heading').textContent(), 'C-001');
      assert.equal(await page.locator('.tk-pins [data-id="C-001"]').getAttribute('title'), 'C-001: Larger');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  for (const [id, button, status, note, said] of [
    ['C-002', '[data-status="done"]', 'done', 'Good', 'C-002 marked done'],
    ['C-002', '[data-status="open"]', 'open', 'Not yet', 'C-002 reopened'],
    ['C-001', '[data-status="done"]', 'done', '', 'C-001 marked done'],
  ] as const) {
    test(`${id} set ${status} with the note "${note}": written, then back to the list`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        const { page, requests, problems } = await open();
        await thread(page, id);
        if (note) await panel(page).locator('[data-note]').fill(note);
        await pauseClock(page);
        await panel(page).locator(button).click();
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(requests, [sent('PATCH', `/__comments/${id}`, { status, note })]);
        assert.deepEqual(await toastMessages(page), [said]);
        assert.equal(await panel(page).locator('.tk-panel__heading').textContent(), 'Comments');
        assert.equal(storedOne(id)?.status, status);
        assert.equal(storedOne(id)?.history.at(-1)?.note, note);
        assert.equal(await page.locator(`.tk-pins [data-id="${id}"]`).getAttribute('class'), `tk-comment-pin tk-comment-pin--${status}`);
        assert.deepEqual(problems, []);
      } finally {
        resetDesign(world);
      }
    });
  }

  test('a comment deleted after its question; cancelled nothing is sent', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await thread(page, 'C-001');
      await panel(page).locator('[data-delete]').click();
      assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Delete this comment?');
      assert.equal(await page.locator('.tk-dialog__body p').textContent(), 'C-001 and its history will be removed from comments.json (only git can bring it back).');
      await page.keyboard.press('Escape');
      await settled(page);
      assert.deepEqual(requests, []);
      await panel(page).locator('[data-delete]').click();
      await pauseClock(page);
      await dialogOk(page);
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(requests, [sent('DELETE', '/__comments/C-001', {})]);
      assert.deepEqual(await toastMessages(page), ['C-001 deleted']);
      assert.equal(storedOne('C-001'), undefined);
      assert.deepEqual(await pins(page), ['C-002 tk-comment-pin--resolved 2Comment 2 to check']);
      assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'No comment with this status');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  const threadWrites = [
    { name: 'the text', method: 'PATCH', act: async (page: Page) => { await panel(page).locator('[data-body]').fill('Larger'); await panel(page).locator('[data-save-text]').click(); } },
    { name: 'the status', method: 'PATCH', act: async (page: Page) => { await panel(page).locator('[data-status="done"]').click(); } },
    { name: 'the deletion', method: 'DELETE', act: async (page: Page) => { await panel(page).locator('[data-delete]').click(); await dialogOk(page); } },
  ];
  for (const { name, method, act } of threadWrites) {
    test(`a refused write of ${name} says so and keeps the thread`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open(HOME, (p) => refuse(p, '/__comments/C-001'));
      await thread(page, 'C-001');
      await act(page);
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), ['Not saved: refused']);
      assert.equal(await panel(page).locator('.tk-panel__heading').textContent(), 'C-001');
      assert.equal(await page.locator('.tk-pins [data-id="C-001"]').getAttribute('title'), 'C-001: Make the title larger');
      assert.equal((await pins(page)).length, 2);
      assert.deepEqual(problems, [`status: 400 ${method} /__comments/C-001`]);
    });

    test(`today: with the server stopped a write of ${name} says nothing (DT-134)`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open(HOME, (p) => unreachable(p, '/__comments/C-001'));
      await thread(page, 'C-001');
      const failed = page.waitForEvent('pageerror');
      await act(page);
      await failed;
      assert.equal(await page.locator('.tk-toast').count(), 0);
      assert.equal(await panel(page).locator('.tk-panel__heading').textContent(), 'C-001');
      assert.equal((await pins(page)).length, 2);
      assert.deepEqual(problems, [`failed: ${method} /__comments/C-001 net::ERR_FAILED`, 'pageerror: Failed to fetch']);
    });
  }

  test('a comment whose element is not there is listed at the edge, and ?comment opens its thread', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en&state=empty&comment=C-004');
    await panel(page).locator('.tk-panel__heading', { hasText: 'C-004' }).waitFor();
    const lost = page.locator('.tk-pins [data-id="C-004"]');
    assert.equal(await lost.getAttribute('class'), 'tk-comment-pin tk-comment-pin--open tk-pin-lost');
    assert.equal(await lost.getAttribute('title'), 'C-004: This sentence is gone (element not shown in this state)');
    assert.equal(await lost.evaluate((pin) => (pin as HTMLElement).style.top), '16px');
    assert.equal(await panel(page).locator('.tk-comment-mode__thread-head .tk-text-muted').textContent(), 'element not shown in this state');
    assert.deepEqual(problems, []);
  });

  test('a comment of another state has no pin here; opened from the list the page is loaded in its state', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('/pages/orders/?lang=en');
    assert.deepEqual(await pins(page), []);
    assert.deepEqual(await bodies(page), ['This sentence is gone']);
    const loaded = page.waitForEvent('load');
    await panel(page).locator('[data-open="C-004"]').click();
    await loaded;
    await panel(page).locator('.tk-panel__heading', { hasText: 'C-004' }).waitFor();
    assert.equal(new URL(page.url()).search, '?lang=en&mode=comment&state=empty&comment=C-004');
    assert.deepEqual(problems, []);
  });

  for (const [name, fault, problem] of [
    ['refused', refuse, 'status: 400 GET /__comments'],
    ['unreachable', unreachable, 'failed: GET /__comments net::ERR_FAILED'],
  ] as const) {
    test(`a ${name} first read shows no comment and no message`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open(HOME, (p) => fault(p, '/__comments'));
      assert.equal(await panel(page).locator('.tk-empty-state h3').textContent(), 'No comment on this page');
      assert.deepEqual(await pins(page), []);
      assert.equal(await page.locator('.tk-toast').count(), 0);
      // the toolbar and the mode each read the list
      assert.deepEqual(problems, [problem, problem]);
    });
  }

  test('an unreadable first read in the mode leaves no panel, with an error nobody catches', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    await unreadable(page, '/__comments');
    const failed = page.waitForEvent('pageerror');
    await page.keyboard.press('c');
    await failed;
    assert.equal(await page.locator('.tk-dock').count(), 0);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  // comments added to the ones prepared, in this test's copy only
  function addComments(extra: object[]) {
    const all = JSON.parse(readDesignFile(world, 'comments.json')) as { comments: object[] };
    writeFileSync(join(world.dir, 'comments.json'), JSON.stringify({ comments: [...all.comments, ...extra] }));
  }
  const commentOn = (id: string, page: string, anchor: object, more: object = {}) => ({
    id, status: 'open', page, state: 'default', lang: 'en', body: `About ${id}`, createdOn: '2026-12-01', history: [{ on: '2026-12-01', by: 'Your name', status: 'open', note: '' }],
    anchor: { selector: '', marker: '', component: '', i18n: '', text: '', tag: 'p', ...anchor }, ...more,
  });
  // the hour of a date is shown in the time zone of the browser
  const inUtc = async (page: Page) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  };

  test('a thread on a component of a page of a space: its marker, its component, its origin and the hour', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const at = '2026-12-01T14:30:00Z';
      addComments([commentOn('C-101', '/client/web/pages/welcome/', { selector: 'body > main > ds-button > button', marker: 'welcome.actions', component: 'ds-button', tag: 'button', text: 'Save' }, {
        createdOn: at, history: [{ on: at, by: 'Your name', status: 'open', note: '' }],
        origin: { selector: '#old', marker: 'welcome.header', component: 'ds-badge', i18n: '', text: 'Before', tag: 'span' },
      })]);
      const { page, problems } = await open('/client/web/pages/welcome/?lang=en', inUtc);
      assert.equal(await page.locator('.tk-comment-mode__where').textContent(), '[welcome.actions]');
      assert.equal(await page.locator('.tk-comment-mode__meta').textContent(), 'default · en · Dec 1, 02:30 PM');
      await thread(page, 'C-101');
      assert.deepEqual(await panel(page).locator('.tk-comment-mode__anchor dt').allTextContents(), ['Element', 'Text shown', 'State · language', 'First pinned on']);
      assert.deepEqual(await panel(page).locator('.tk-comment-mode__anchor dd').allTextContents(), ['[welcome.actions] · ds-button · button', '“Save”', 'default · en', '[welcome.header] · ds-badge · span “Before”']);
      assert.equal(await panel(page).locator('.tk-comment-mode__history li > span:last-child').textContent(), 'Dec 1, 02:30 PM');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  for (const [name, path, selector, component] of [
    ['a component demo', '/components/button/demo.html', 'body > main h1', ''],
    ['a specification', '/client/spec/', '#colors > h2', ''],
  ] as const) {
    test(`a comment on ${name} has its pin and its line`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        addComments([commentOn('C-101', path, { selector, component, tag: 'h2' })]);
        const { page, problems } = await open(`${path}?lang=en`);
        assert.deepEqual(await pins(page), ['C-101 tk-comment-pin--open 101Open comment 101']);
        assert.deepEqual(await bodies(page), ['About C-101']);
        assert.deepEqual(problems, []);
      } finally {
        resetDesign(world);
      }
    });
  }

  for (const [name, path, target, anchor] of [
    ['the second item of a list', '/pages/home/', '.home__item:nth-of-type(2)', { selector: 'body > ds-app-shell > div > main > section:nth-of-type(1) > ul > li:nth-of-type(2)', marker: 'home.list', component: '', i18n: '', text: 'Beta', tag: 'li' }],
    ['the button of a component', '/pages/home/', 'ds-button button', { selector: 'body > ds-app-shell > div > main > header > ds-button > button > span', marker: 'home.header', component: 'ds-button', i18n: 'home.add', text: 'Add', tag: 'span' }],
    ['an element under an id', '/spec/', '#colors h2', { selector: '#colors > h2', marker: 'spec.colors', component: '', i18n: '', text: 'Colors', tag: 'h2' }],
  ] as const) {
    test(`the anchor sent for ${name}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await open(`${path}?lang=en`, (p) => refuse(p, '/__comments', { method: 'POST' }));
      await page.locator(target).click();
      await composer(page).locator('textarea').fill('Here');
      await send(page);
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__comments', { page: path, state: 'default', lang: 'en', anchor, body: 'Here' })]);
      assert.deepEqual(problems, ['status: 400 POST /__comments']);
    });
  }

  // a pin sits left of its element, centred on its first 40 px
  const placeOf = async (page: Page, id: string, selector: string) => {
    const box = (await page.locator(selector).first().boundingBox())!;
    const pin = await page.locator(`.tk-pins [data-id="${id}"]`).evaluate((element) => [(element as HTMLElement).style.left, (element as HTMLElement).style.top]);
    return { pin, expected: [`${Math.max(4, box.x - 28)}px`, `${box.y + Math.min(box.height / 2, 20) - 12}px`] };
  };

  test('a pin stays next to its element, after a change of size too, and a stale selector is found by its text key', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      addComments([
        commentOn('C-101', '/pages/home/', { selector: 'body > p.gone', i18n: 'home.title', tag: 'h1' }),
        commentOn('C-102', '/pages/home/', { selector: ':::', i18n: 'home.list.count' }),
      ]);
      const { page, problems } = await open();
      for (const [id, selector] of [['C-001', 'h1'], ['C-101', 'h1'], ['C-102', '[data-i18n="home.list.count"]']] as const) {
        const { pin, expected } = await placeOf(page, id, selector);
        assert.deepEqual(pin, expected, id);
      }
      const before = (await placeOf(page, 'C-001', 'h1')).pin;
      await page.setViewportSize({ width: 800, height: 720 });
      await page.waitForFunction((left) => document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>('.tk-pins [data-id="C-001"]')!.style.left !== left, before[0]);
      const after = await placeOf(page, 'C-001', 'h1');
      assert.deepEqual(after.pin, after.expected);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the composer opens under its element, and above it at the bottom of the window', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const places = async () => {
      const element = (await page.locator('h1').boundingBox())!;
      const card = (await composer(page).boundingBox())!;
      return { element, card };
    };
    await page.locator('h1').click();
    const under = await places();
    assert.equal(Math.round(under.card.y), Math.round(under.element.y + under.element.height + 8));
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 420 });
    // the toolbar covers the bottom of a window this low: the click is sent to the element
    await page.locator('.home__item').last().scrollIntoViewIfNeeded();
    await page.locator('.home__item').last().dispatchEvent('click');
    const height = await composer(page).evaluate((card) => (card as HTMLElement).offsetHeight);
    const top = await page.locator('.home__item').last().evaluate((item) => item.getBoundingClientRect().top + scrollY);
    assert.equal(await composer(page).evaluate((card) => parseFloat((card as HTMLElement).style.top).toFixed(1)), (top - 8 - height).toFixed(1));
    assert.deepEqual(problems, []);
  });
});
