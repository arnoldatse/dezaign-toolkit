// The Edit mode of a design page as it behaves today (DT-19b, P0): where a change of a class goes, how it is shown, taken
// back, saved and undone, the texts, and what happens when the server refuses or cannot be reached. The tests need Chrome or
// Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, holdAnswer, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, sent, settled, sorted, toastMessages, unreachable, unreadable, useScreens, writes } from './helpers/screens.mts';

const HOME = '/pages/home/?lang=en';
const HEADER = '.home__header';
const NOT_JSON = `pageerror: Unexpected token 'o', "not json" is not valid JSON`;

describe('the Edit mode', () => {
  const world = useScreens(prepareDesign);

  const file = (path: string) => readDesignFile(world, `ui/${path}`);
  const change = (path: string, from: string, to: string) => {
    const full = join(world.dir, 'ui', path);
    const text = file(path);
    assert.ok(text.includes(from), `${path} holds ${from}`);
    writeFileSync(full, text.replace(from, to));
  };
  async function open(path = HOME, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `${path}&mode=edit`, before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel[aria-label="Inspector"]').waitFor();
    opened.requests.length = 0;
    return opened;
  }
  const inspector = (page: Page) => page.locator('.tk-dock--right');
  // the panel is drawn again when the texts arrive, which closes an open list
  const textsRead = (page: Page) => page.locator('.tk-edit-mode__text p', { hasText: 'Reading the texts…' }).first().waitFor({ state: 'detached' });
  const heading = (page: Page) => inspector(page).locator('.tk-panel__heading').textContent();
  const target = (page: Page) => page.locator('.tk-edit-mode__file span').textContent();
  const notes = (page: Page) => page.locator('.tk-edit-mode__target .tk-edit-mode__uses > *').allTextContents();
  // the margin of the header is outside its two children
  async function selectHeader(page: Page) {
    await page.locator(HEADER).click({ position: { x: 300, y: 5 } });
    await textsRead(page);
  }
  async function selectCard(page: Page) {
    await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
    await textsRead(page);
  }
  const computed = (page: Page, selector: string, property: string) => page.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
  const row = (page: Page, property: string) => page.locator(`[data-prop-row="${property}"]`);
  const openGroup = (page: Page, group: string) => page.locator(`details[data-group="${group}"] summary`).click();
  async function pick(page: Page, property: string, value: string) {
    await page.locator(`[data-picker="${property}"]`).click();
    await page.locator(`[data-list="${property}"] [data-value="${value}"]`).click();
  }
  async function type(page: Page, property: string, value: string) {
    await page.locator(`[data-picker="${property}"]`).click();
    await page.locator(`[data-free="${property}"]`).fill(value);
    await page.locator(`[data-free="${property}"]`).press('Enter');
  }
  const unsaved = async (page: Page) => {
    const group = page.locator('.tk-floating-toolbar__save');
    const enabled = await group.locator('button:not([disabled])').count();
    return [await group.getAttribute('data-unsaved'), await group.locator('.tk-floating-toolbar__pending').textContent(), enabled];
  };
  const saveButton = (page: Page) => page.locator('[data-toolbar-save]');
  const toastAction = (page: Page) => page.locator('.tk-toast .tk-toast__action:not([data-toast-close])');
  const accept = (page: Page) => page.locator('.tk-dialog [data-dialog-value="ok"]').click();
  const style = (path: string, selector: string, property: string, value: string) => sent('PATCH', '/__styles', { file: path, selector, property, value });
  const text = (lang: string, key: string, value: string) => sent('PATCH', '/__texts', { lang, key, value, space: '' });
  const gap = (value: string) => style('pages/home/page.css', '.home__header', 'gap', value);
  const textField = (page: Page, id: string) => page.locator(`[data-text="${id}"]`);
  // one change of each kind on the header: the text first, so that the order of the writes is not the order of the changes
  async function changeBoth(page: Page) {
    await selectHeader(page);
    await textField(page, 'en|home.title').fill('Start');
    await pick(page, 'gap', 'var(--space-lg)');
  }

  test('entering the mode reads the tokens and the config, then the layers and an empty inspector', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    requests.length = 0;
    await page.keyboard.press('e');
    await inspector(page).locator('.tk-empty-state h3').waitFor();
    assert.deepEqual(requests, [get('/tokens/tokens.css'), get('/design.json')]);
    assert.equal(await inspector(page).locator('.tk-empty-state h3').textContent(), 'Select an element');
    assert.deepEqual(await page.locator('.tk-dock--left .tk-edit-mode__layer').allTextContents(), ['header.home__header', 'h1Home', 'ds-button', 'button.button', 'spanAdd', 'section.card', 'p.text-secondary3 items', 'ul.home__list', 'li.home__itemAlpha', 'li.home__itemBeta', 'li.home__itemGamma']);
    assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
    assert.deepEqual(problems, []);
  });

  test('a click or a layer selects an element without doing what the page does; its texts are read once', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('.app-shell__link[href*="settings"]').click();
    assert.equal(new URL(page.url()).pathname, '/pages/home/');
    assert.equal(await heading(page), 'a.app-shell__link');
    requests.length = 0;
    await selectHeader(page);
    assert.deepEqual(sorted(requests), sorted([get('/__texts?key=home.title&space='), get('/__texts?key=home.add&space=')]));
    assert.equal(await heading(page), 'header.home__header');
    assert.equal(await page.locator('.tk-overlay-box--selected .tk-overlay-box__label').textContent(), 'header.home__header · 376 × 44');
    requests.length = 0;
    await page.locator('.tk-dock--left [data-node]', { hasText: 'button.button' }).click();
    assert.equal(await heading(page), 'button.button');
    assert.equal(await page.locator('.tk-dock--left [aria-current="true"]').textContent(), 'button.button');
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('the five rules that say which file a change of a class goes to', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    // 1. a class of a component
    await page.locator('ds-button button').click();
    assert.equal(await target(page), 'components/button/button.css');
    assert.deepEqual(await notes(page), ['Component: every page using it', '2 elements on this page']);
    assert.deepEqual(await page.locator('[data-class]').allTextContents(), ['.button', '.button--primary']);
    await page.locator('[data-class="button--primary"]').click();
    assert.equal(await target(page), 'components/button/button.css');
    assert.equal(await page.locator('[data-class="button--primary"]').getAttribute('aria-pressed'), 'true');
    // 3. a class of the page
    await selectHeader(page);
    assert.equal(await target(page), 'pages/home/page.css');
    assert.deepEqual(await notes(page), ['1 element on this page']);
    // 4. a class styled elsewhere
    await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
    assert.equal(await target(page), 'styles/base.css');
    assert.deepEqual(await notes(page), ['Shared by the whole design', '2 elements on this page']);
    assert.deepEqual(problems, []);
  });

  test('a class a component styles, a class nothing styles, and a page that styles a shared class too', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      appendFileSync(join(world.dir, 'ui/components/button/button.css'), '.pill {\n  padding: var(--space-xs);\n}\n');
      appendFileSync(join(world.dir, 'ui/pages/home/page.css'), '.card {\n  margin: 0;\n}\n');
      change('pages/home/index.html', '<!-- [home.list]', '<span class="pill">Pill</span>\n      <span class="mystery">Mystery</span>\n      <!-- [home.list]');
      change('components/button/demo.html', '</main>', '<span class="note">Note</span>\n    </main>');
      const { page, problems } = await open();
      // 2. a class already styled in a component's stylesheet
      await page.locator('.pill').click();
      assert.equal(await target(page), 'components/button/button.css');
      assert.deepEqual(await notes(page), ['Component: every page using it', '1 element on this page']);
      // 5. an unknown class of the page
      await page.locator('.mystery').click();
      assert.equal(await target(page), 'pages/home/page.css');
      assert.deepEqual(await notes(page), ['New rule', '1 element on this page']);
      await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
      assert.equal(await target(page), 'styles/base.css');
      assert.deepEqual(await notes(page), ['Shared by the whole design', 'Also styled in pages/home/page.css', '2 elements on this page']);
      const demo = await open('/components/button/demo.html?lang=en');
      await demo.page.locator('.note').click();
      assert.equal(await target(demo.page), 'components/button/button.css');
      assert.deepEqual([...problems, ...demo.problems], []);
    } finally {
      resetDesign(world);
    }
  });

  test('inside a component of a space an unknown class goes to that component, and a class of a space component too', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      // without its data-i18n, which would write over what the span holds
      change('client/components/badge/badge.js', ' data-i18n="${attrs.label}"></span>', '><b class="inner">i</b></span>');
      const { page, problems } = await open('/client/web/pages/welcome/?lang=en');
      await page.locator('.inner').click();
      assert.equal(await target(page), 'client/components/badge/badge.css');
      assert.deepEqual(await notes(page), ['Component: every page using it', 'New rule', '1 element on this page']);
      await page.locator('.chip').click();
      assert.equal(await target(page), 'client/web/components/chip/chip.css');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a class whose stylesheet the page does not load cannot be changed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      change('client/web/pages/welcome/index.html', '<h1 ', '<h1 class="welcome__title" ');
      const { page, requests, problems } = await open('/client/web/pages/welcome/?lang=en');
      await page.locator('h1').click();
      await textsRead(page);
      assert.equal(await target(page), 'client/web/pages/welcome/page.css');
      await pick(page, 'gap', 'var(--space-lg)');
      assert.deepEqual(await toastMessages(page), ['client/web/pages/welcome/page.css is not loaded by this page: the change cannot be shown here.']);
      assert.equal(await page.locator('.tk-toast').getAttribute('role'), 'alert');
      assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
      await settled(page);
      assert.deepEqual(writes(requests), []);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('an element without class, and a text written in the markup', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const orders = await open('/pages/orders/?lang=en');
    await orders.page.locator('h1').click();
    assert.equal(await inspector(orders.page).locator('.tk-empty-state p').textContent(), 'This element has no class: select its parent or give it a class in the markup (an agent can).');
    const home = await open();
    await home.page.locator('.home__item').first().click();
    assert.equal(await home.page.locator('.tk-edit-mode__texts-note p').textContent(), ' This text is sample data written in the markup, not a text key: an agent changes it in the page.');
    assert.deepEqual([...orders.problems, ...home.problems], []);
  });

  test('a change applies to the class at once, is counted, and going back to the value takes it off', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await selectHeader(page);
    requests.length = 0;
    await pick(page, 'gap', 'var(--space-lg)');
    assert.equal(await computed(page, HEADER, 'column-gap'), '24px');
    assert.equal(await row(page, 'gap').locator('.tk-token-field').getAttribute('class'), 'tk-token-field tk-token-field--changed');
    assert.equal(await row(page, 'gap').locator('.tk-token-field__token').first().textContent(), '--space-lg');
    assert.equal(await page.locator('[data-group="layout"] .tk-edit-mode__dot').count(), 1);
    assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
    await pick(page, 'gap', 'var(--space-md)');
    assert.equal(await computed(page, HEADER, 'column-gap'), '16px');
    assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('a typed value: a raw size or color is said, the empty one removes the declaration, and the gradient helper', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    await type(page, 'gap', ' 20px ');
    assert.equal(await computed(page, HEADER, 'column-gap'), '20px');
    assert.equal(await row(page, 'gap').locator('.tk-token-field').getAttribute('class'), 'tk-token-field tk-token-field--raw');
    assert.equal(await row(page, 'gap').locator('.tk-token-field__hint span').textContent(), 'A raw size: the check refuses it. Pick a token.');
    await type(page, 'background-color', '#ff0000');
    assert.equal(await row(page, 'background-color').locator('.tk-token-field__hint span').textContent(), 'A raw color: the check refuses it. Pick a token.');
    await pick(page, 'gap', '');
    assert.equal(await computed(page, HEADER, 'column-gap'), 'normal');
    await page.locator('[data-picker="background-image"]').click();
    await page.locator('[data-gradient="background-image"]').click();
    assert.equal(await page.locator('[data-free="background-image"]').inputValue(), 'linear-gradient(180deg, var(--color-bg-base), var(--color-bg-base))');
    assert.deepEqual(await unsaved(page), ['3', '3 unsaved changes', 2]);
    assert.deepEqual(problems, []);
  });

  test('Ctrl Z takes the last style change back, not while typing, and Discard takes every change back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await changeBoth(page);
    await pick(page, 'flex-wrap', 'nowrap');
    requests.length = 0;
    await textField(page, 'en|home.title').focus();
    await page.keyboard.press('Control+z');
    assert.equal(await computed(page, HEADER, 'flex-wrap'), 'nowrap');
    await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement).blur());
    await page.keyboard.press('Control+z');
    assert.equal(await computed(page, HEADER, 'flex-wrap'), 'wrap');
    assert.deepEqual(await unsaved(page), ['2', '2 unsaved changes', 2]);
    await page.locator('[data-toolbar-discard]').click();
    assert.equal(await computed(page, HEADER, 'column-gap'), '16px');
    assert.equal(await page.locator('h1').textContent(), 'Home');
    assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('leaving the page asks first only while a change is not saved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const asked = () => page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(await asked(), false);
    await selectHeader(page);
    await pick(page, 'gap', 'var(--space-lg)');
    assert.equal(await asked(), true);
    assert.deepEqual(problems, []);
  });

  test('a change of the page alone is saved without question, by Ctrl S, then undone from the toast', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await selectHeader(page);
      await pick(page, 'gap', 'var(--space-lg)');
      requests.length = 0;
      await pauseClock(page);
      await page.keyboard.press('Control+s');
      await page.locator('.tk-toast').waitFor();
      assert.equal(await page.locator('.tk-dialog').count(), 0);
      assert.deepEqual(await toastMessages(page), ['1 change saved in pages/home/page.css']);
      assert.deepEqual(writes(requests), [gap('var(--space-lg)')]);
      assert.deepEqual(sorted(requests.slice(1)), sorted([get('/__texts?key=home.title&space='), get('/__texts?key=home.add&space=')]));
      assert.match(file('pages/home/page.css'), /gap: var\(--space-lg\);/);
      assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
      requests.length = 0;
      await toastAction(page).click();
      await page.locator('.tk-toast', { hasText: 'Undone' }).waitFor();
      assert.deepEqual(await toastMessages(page), ['Undone in pages/home/page.css']);
      assert.deepEqual(writes(requests), [gap('var(--space-md)')]);
      assert.match(file('pages/home/page.css'), /gap: var\(--space-md\);/);
      assert.equal(await computed(page, HEADER, 'column-gap'), '16px');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a change beyond the page asks first: cancelled nothing is written, accepted it is', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await selectCard(page);
      await pick(page, 'padding', 'var(--space-sm)');
      requests.length = 0;
      await pauseClock(page);
      await saveButton(page).click();
      assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Change it beyond this page?');
      assert.equal(await page.locator('.tk-dialog__body p').first().textContent(), 'These changes go to a component’s or a shared stylesheet: every page that uses it changes.');
      assert.equal(await page.locator('.tk-dialog .tk-edit-mode__file span').textContent(), 'styles/base.css');
      assert.deepEqual(await page.locator('.tk-edit-mode__diff li').allTextContents(), ['.card padding var(--space-lg) → var(--space-sm)']);
      await page.locator('.tk-dialog .tk-button--secondary').click();
      assert.equal(await page.locator('.tk-dialog').count(), 0);
      await settled(page);
      assert.deepEqual(requests, []);
      assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
      await saveButton(page).click();
      await accept(page);
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), ['1 change saved in styles/base.css']);
      assert.deepEqual(writes(requests), [style('styles/base.css', '.card', 'padding', 'var(--space-sm)')]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a text shows at once in the language shown, plural forms included, and a shared key is said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
    await textField(page, 'fr|home.list.count.other').waitFor();
    requests.length = 0;
    await textField(page, 'en|home.list.count.other').fill('{count} things');
    assert.equal(await page.locator('[data-i18n="home.list.count"]').textContent(), '3 things');
    await textField(page, 'fr|home.list.count.other').fill('{count} choses');
    assert.equal(await page.locator('[data-i18n="home.list.count"]').textContent(), '3 things');
    await textField(page, 'en|home.list.label').fill('Your things');
    assert.equal(await page.locator('.card:not([hidden])').getAttribute('aria-label'), 'Your things');
    assert.deepEqual(await unsaved(page), ['3', '3 unsaved changes', 2]);
    await textField(page, 'fr|home.list.count.other').fill('{count} éléments');
    await textField(page, 'en|home.list.count.other').fill('{count} items');
    await textField(page, 'en|home.list.label').fill('Your items');
    assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
    await page.locator('.app-shell__brand').click();
    await textField(page, 'en|app.name').waitFor();
    assert.equal(await page.locator('.tk-edit-mode__text .tk-edit-mode__uses .tk-badge').textContent(), 'Shared beyond this page');
    assert.equal(await page.locator('.tk-edit-mode__hint').count(), 1);
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  test('today: the preview of a text with {constructor} writes what every object has (DT-114)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    await textField(page, 'en|home.title').fill('A {constructor} {other}');
    assert.equal(await page.locator('h1').textContent(), 'A function Object() { [native code] } {other}');
    assert.deepEqual(problems, []);
  });

  test('styles are written before texts, and Undo writes the values before', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await changeBoth(page);
      requests.length = 0;
      await pauseClock(page);
      await saveButton(page).click();
      await page.locator('.tk-toast').waitFor();
      assert.deepEqual(await toastMessages(page), ['2 changes saved in pages/home/page.css, i18n/en']);
      assert.deepEqual(writes(requests), [gap('var(--space-lg)'), text('en', 'home.title', 'Start')]);
      assert.equal((JSON.parse(file('i18n/en.json')) as Record<string, string>)['home.title'], 'Start');
      requests.length = 0;
      await toastAction(page).click();
      await page.locator('.tk-toast', { hasText: 'Undone' }).waitFor();
      assert.deepEqual(writes(requests), [gap('var(--space-md)'), text('en', 'home.title', 'Home')]);
      assert.equal(await page.locator('h1').textContent(), 'Home');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a shared text asks first and names its files', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('.app-shell__brand').click();
    await textField(page, 'en|app.name').fill('Ours');
    requests.length = 0;
    await saveButton(page).click();
    assert.equal(await page.locator('.tk-dialog__body > p').textContent(), 'These texts are used beyond this page: every page and component that uses them changes.');
    assert.equal(await page.locator('.tk-edit-mode__diff li .tk-text-muted').first().textContent(), 'app.name · en');
    assert.equal(await page.locator('.tk-edit-mode__diff li .tk-text-muted').nth(1).textContent(), 'Used in components/app-shell/app-shell.js');
    await page.keyboard.press('Escape');
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  for (const [name, fault, message, problem] of [
    ['refused', refuse, 'Not saved: refused', 'status: 400 PATCH /__styles'],
    ['unreachable', unreachable, 'Not saved: Failed to fetch', 'failed: PATCH /__styles net::ERR_FAILED'],
  ] as const) {
    test(`a ${name} save of a style keeps the change, and Retry saves it`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        const { page, requests, problems } = await open(HOME, (p) => fault(p, '/__styles', { times: 1 }));
        await selectHeader(page);
        await pick(page, 'gap', 'var(--space-lg)');
        requests.length = 0;
        await pauseClock(page);
        await saveButton(page).click();
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(await toastMessages(page), [message]);
        assert.equal(await page.locator('.tk-toast').getAttribute('role'), 'alert');
        assert.equal(await computed(page, HEADER, 'column-gap'), '24px');
        assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
        await toastAction(page).click();
        await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
        assert.deepEqual(writes(requests), [gap('var(--space-lg)'), gap('var(--space-lg)')]);
        assert.deepEqual(problems, [problem]);
      } finally {
        resetDesign(world);
      }
    });
  }

  for (const [name, fault, message, problem] of [
    ['refused', refuse, 'Not saved: home.title (en): refused', 'status: 400 PATCH /__texts'],
    ['unreachable', unreachable, 'Not saved: Failed to fetch', 'failed: PATCH /__texts net::ERR_FAILED'],
  ] as const) {
    test(`a ${name} save of a text after a saved style keeps both changes, and Retry writes both again`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        const { page, requests, problems } = await open(HOME, (p) => fault(p, '/__texts', { method: 'PATCH', times: 1 }));
        await changeBoth(page);
        requests.length = 0;
        await pauseClock(page);
        await saveButton(page).click();
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(await toastMessages(page), [message]);
        assert.match(file('pages/home/page.css'), /gap: var\(--space-lg\);/);
        assert.deepEqual(await unsaved(page), ['2', '2 unsaved changes', 2]);
        await toastAction(page).click();
        await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
        const both = [gap('var(--space-lg)'), text('en', 'home.title', 'Start')];
        assert.deepEqual(writes(requests), [...both, ...both]);
        assert.deepEqual(problems, [problem]);
      } finally {
        resetDesign(world);
      }
    });
  }

  for (const [name, fault, message, problem] of [
    ['refused', refuse, 'Not saved: refused', 'status: 400 PATCH /__styles'],
    ['unreachable', unreachable, 'Not saved: Failed to fetch', 'failed: PATCH /__styles net::ERR_FAILED'],
  ] as const) {
    test(`a ${name} Undo says so and keeps what was saved`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      try {
        const { page, problems } = await open();
        await selectHeader(page);
        await pick(page, 'gap', 'var(--space-lg)');
        await pauseClock(page);
        await saveButton(page).click();
        await page.locator('.tk-toast').waitFor();
        await fault(page, '/__styles');
        await toastAction(page).click();
        await page.locator('.tk-toast--danger').waitFor();
        assert.deepEqual(await toastMessages(page), [message]);
        assert.equal(await toastAction(page).count(), 0);
        assert.equal(await computed(page, HEADER, 'column-gap'), '24px');
        assert.match(file('pages/home/page.css'), /gap: var\(--space-lg\);/);
        assert.deepEqual(problems, [problem]);
      } finally {
        resetDesign(world);
      }
    });
  }

  for (const [name, fault, shown, problem] of [
    ['refused', refuse, 'refused', 'status: 400 GET /__texts?key=home.title&space='],
    ['unreachable', unreachable, 'The texts can only be changed through npm run serve.', 'failed: GET /__texts?key=home.title&space= net::ERR_FAILED'],
  ] as const) {
    test(`texts that are ${name} say so in their place`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open(HOME, (p) => fault(p, '/__texts'));
      await page.locator('h1').click();
      await page.locator('.tk-edit-mode__text p.tk-text-muted', { hasText: shown }).first().waitFor();
      assert.deepEqual(await page.locator('.tk-edit-mode__text p.tk-text-muted').allTextContents(), [shown, shown]);
      assert.equal(await page.locator('[data-text]').count(), 0);
      assert.deepEqual(problems.toSorted(), [problem.replace('home.title', 'home.add'), problem]);
    });
  }

  test('texts that cannot be read stay loading, with an error nobody catches', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(HOME, (p) => unreadable(p, '/__texts'));
    const failed = page.waitForEvent('pageerror');
    await page.locator('h1').click();
    await failed;
    assert.deepEqual(await page.locator('.tk-edit-mode__text p.tk-text-muted').allTextContents(), ['Reading the texts…', 'Reading the texts…']);
    assert.deepEqual(problems, [NOT_JSON]);
  });

  test('today: after an unreadable design.json the mode shows no panel, and on the next try opens without reading it again (DT-141)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    await unreadable(page, '/design.json', { times: 1 });
    const failed = page.waitForEvent('pageerror');
    await page.keyboard.press('e');
    await failed;
    // the mode is not awaited by the toolbar: its button is pressed all the same
    await page.locator('.tk-floating-toolbar [data-mode="edit"][aria-pressed="true"]').waitFor();
    assert.equal(await page.locator('.tk-dock').count(), 0);
    await page.keyboard.press('Escape');
    // the mode left is still the current one for a moment: an `e` sent then is dropped (DT-163)
    await page.locator('.tk-floating-toolbar [data-mode="edit"][aria-pressed="false"]').waitFor();
    requests.length = 0;
    await page.keyboard.press('e');
    await inspector(page).locator('.tk-empty-state h3').waitFor();
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, [NOT_JSON]);
  });

  test('the field with the focus keeps it, and its caret, when the panel is drawn again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    await textField(page, 'en|home.title').focus();
    await textField(page, 'en|home.title').evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(1, 3));
    // a choice made by script does not move the focus
    await page.locator('[data-list="gap"] [data-value="var(--space-lg)"]').evaluate((option: HTMLElement) => option.click());
    assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
    assert.deepEqual(await page.evaluate(() => {
      const field = document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLTextAreaElement;
      return [field.dataset.text, field.selectionStart, field.selectionEnd];
    }), ['en|home.title', 1, 3]);
    assert.deepEqual(problems, []);
  });

  test('the groups left open are kept for the tab, and the filter shows the rows that match', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    const openGroups = () => page.locator('details[data-group]').evaluateAll((groups) => groups.filter((group) => (group as HTMLDetailsElement).open).map((group) => (group as HTMLElement).dataset.group));
    assert.deepEqual(await openGroups(), ['texts', 'layout', 'spacing', 'fill']);
    await page.locator('details[data-group="size"] summary').click();
    await page.locator('details[data-group="layout"] summary').click();
    await page.waitForFunction(() => sessionStorage.getItem('design.edit-groups') === '["texts","spacing","fill","size"]');
    await page.reload();
    await page.locator('html[data-ready]').waitFor();
    await selectHeader(page);
    assert.deepEqual(await openGroups(), ['texts', 'spacing', 'fill', 'size']);
    await page.locator('[data-filter]').fill(' GAP ');
    assert.deepEqual(await page.locator('[data-prop-row]:visible').evaluateAll((rows) => rows.map((item) => (item as HTMLElement).dataset.propRow)), ['gap']);
    assert.deepEqual(await page.locator('details[data-group]:visible').evaluateAll((groups) => groups.map((group) => (group as HTMLElement).dataset.group)), ['texts', 'layout']);
    assert.deepEqual(problems, []);
  });

  test('leaving the mode keeps the unsaved changes, which show again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    await pick(page, 'gap', 'var(--space-lg)');
    await page.locator('.tk-dock--right [data-close-mode]').click();
    await page.locator('.tk-dock').first().waitFor({ state: 'detached' });
    assert.equal(await page.locator('.tk-dock').count(), 0);
    assert.equal(await page.locator('.tk-overlay-box').count(), 0);
    assert.equal(await computed(page, HEADER, 'column-gap'), '24px');
    await page.keyboard.press('e');
    await inspector(page).locator('[data-prop-row="gap"]').waitFor({ state: 'attached' });
    assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
    assert.deepEqual(problems, []);
  });

  test('leaving the mode while its tokens load opens nothing over the next mode', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, HOME);
    await page.locator('html[data-ready]').waitFor();
    const held = await holdAnswer(page, '/design.json');
    await page.keyboard.press('e');
    await held.asked;
    await page.keyboard.press('m');
    await page.locator('.tk-dock--right .tk-panel[aria-label="Measure"]').waitFor();
    held.release();
    await settled(page);
    assert.deepEqual(await page.locator('.tk-dock .tk-panel').evaluateAll((panels) => panels.map((panel) => panel.getAttribute('aria-label'))), ['Measure']);
    await page.locator('.card:not([hidden])').click({ position: { x: 5, y: 5 } });
    assert.equal(await heading(page), 'section.card');
    assert.equal(await page.locator('.tk-overlay-box--selected').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a property the stylesheet did not declare is taken back, discarded and undone by removing it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await selectHeader(page);
      const opacity = () => computed(page, HEADER, 'opacity');
      await openGroup(page, 'effects');
      await pick(page, 'opacity', '0.5');
      assert.equal(await opacity(), '0.5');
      await page.evaluate(() => (document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('Control+z');
      assert.equal(await opacity(), '1');
      assert.deepEqual(await unsaved(page), ['0', '0 unsaved changes', 0]);
      await pick(page, 'opacity', '0.5');
      await page.locator('[data-toolbar-discard]').click();
      assert.equal(await opacity(), '1');
      await pick(page, 'opacity', '0.5');
      requests.length = 0;
      await pauseClock(page);
      await saveButton(page).click();
      await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
      assert.match(file('pages/home/page.css'), /opacity: 0\.5;/);
      await toastAction(page).click();
      await page.locator('.tk-toast', { hasText: 'Undone' }).waitFor();
      assert.deepEqual(writes(requests), [style('pages/home/page.css', HEADER, 'opacity', '0.5'), style('pages/home/page.css', HEADER, 'opacity', '')]);
      assert.equal(file('pages/home/page.css').includes('opacity'), false);
      assert.equal(await opacity(), '1');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('today: a text a language does not have keeps what was typed after Discard and Undo, and Undo writes nothing for it (DT-151)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const french = JSON.parse(file('i18n/fr.json')) as Record<string, string>;
      delete french['home.title'];
      writeFileSync(join(world.dir, 'ui/i18n/fr.json'), `${JSON.stringify(french, null, 2)}\n`);
      const { page, requests, problems } = await open('/pages/home/?lang=fr');
      const title = page.locator('h1');
      const before = await title.textContent();
      // between the title and the button, which is wider in French
      await page.locator(HEADER).click({ position: { x: 150, y: 5 } });
      await textsRead(page);
      assert.equal(await heading(page), 'header.home__header');
      const field = textField(page, 'fr|home.title');
      assert.equal(await field.inputValue(), '');
      assert.equal(await field.getAttribute('placeholder'), 'Missing in this language');
      await field.fill('Début');
      assert.deepEqual(await unsaved(page), ['1', '1 unsaved change', 2]);
      await page.locator('[data-toolbar-discard]').click();
      assert.deepEqual([before, await title.textContent()], ['Home', 'Début']);
      await textField(page, 'fr|home.title').fill('Début');
      requests.length = 0;
      await pauseClock(page);
      await saveButton(page).click();
      await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
      assert.deepEqual(writes(requests), [text('fr', 'home.title', 'Début')]);
      assert.equal((JSON.parse(file('i18n/fr.json')) as Record<string, string>)['home.title'], 'Début');
      requests.length = 0;
      await toastAction(page).click();
      await page.locator('.tk-toast', { hasText: 'Undone' }).waitFor();
      await settled(page);
      assert.deepEqual(writes(requests), []);
      assert.equal(await title.textContent(), 'Début');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the groups and their properties, and what each property offers', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    assert.deepEqual(await page.locator('details[data-group]:not([data-group="texts"])').evaluateAll((groups) => groups.map((group) => [(group as HTMLElement).dataset.group, [...group.querySelectorAll<HTMLElement>('[data-prop-row]')].map((item) => item.dataset.propRow).join(' ')])), [
      ['layout', 'display flex-direction flex-wrap align-items justify-content gap'],
      ['spacing', 'padding padding-block padding-inline margin margin-block margin-inline'],
      ['fill', 'background-color background-image border-width border-style border-color border-radius'],
      ['text', 'color font-size font-weight text-align'],
      ['size', 'width max-width min-height'],
      ['effects', 'opacity box-shadow backdrop-filter'],
      ['position', 'position top right bottom left z-index'],
    ]);
    const offered = (property: string) => page.locator(`[data-list="${property}"] [data-value]`).evaluateAll((options) => options.map((option) => (option as HTMLElement).dataset.value).filter(Boolean).join(' '));
    const found: [string, string][] = [];
    for (const property of ['gap', 'width', 'color', 'border-radius', 'box-shadow', 'font-size', 'font-weight', 'z-index', 'backdrop-filter', 'background-image', 'display']) found.push([property, await offered(property)]);
    const spacing = 'var(--space-xs) var(--space-sm) var(--space-md) var(--space-lg) var(--space-xl) var(--layout-sidebar-width) var(--layout-content-max-width)';
    assert.deepEqual(found, [
      ['gap', spacing],
      ['width', `auto 100% max-content min-content ${spacing}`],
      ['color', 'var(--color-bg-base) var(--color-surface) var(--color-border) var(--color-text) var(--color-text-secondary) var(--color-accent) var(--color-accent-hover) var(--color-on-accent) var(--color-danger) var(--color-focus-ring)'],
      ['border-radius', 'var(--radius-sm) var(--radius-md) var(--radius-full)'],
      ['box-shadow', 'none var(--shadow-card)'],
      ['font-size', 'var(--font-size-sm) var(--font-size-md) var(--font-size-lg) var(--font-size-xl)'],
      ['font-weight', 'var(--font-weight-regular) var(--font-weight-bold)'],
      ['z-index', ''],
      ['backdrop-filter', 'none'],
      ['background-image', 'none'],
      ['display', 'block flex grid inline-flex inline-block none'],
    ]);
    assert.deepEqual(problems, []);
  });

  test('today: which typed values are said raw, the thin borders excepted but not a typed zero (DT-152)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    for (const group of ['size', 'text']) await openGroup(page, group);
    const seen: [string, string, string | null][] = [];
    for (const [property, value] of [['border-width', '1px'], ['border-width', '2px'], ['border-width', '0'], ['border-width', '3px'], ['padding', '1rem'], ['padding', '1.5em'], ['padding', 'var(--space-lg)'], ['width', 'calc(100% - 4px)'], ['color', 'rgb(0, 0, 0)'], ['color', 'oklch(0.5 0.1 200)'], ['color', 'transparent']] as const) {
      await type(page, property, value);
      const hint = row(page, property).locator('.tk-token-field__hint span');
      seen.push([property, value, (await hint.count()) ? (await hint.textContent())!.split(':')[0]! : null]);
    }
    // a typed 0 is said raw too: the stylesheet of the browser gives it back as "0px", which the exception for 0 misses
    assert.deepEqual(seen, [
      ['border-width', '1px', null],
      ['border-width', '2px', null],
      ['border-width', '0', 'A raw size'],
      ['border-width', '3px', 'A raw size'],
      ['padding', '1rem', 'A raw size'],
      ['padding', '1.5em', 'A raw size'],
      ['padding', 'var(--space-lg)', null],
      ['width', 'calc(100% - 4px)', 'A raw size'],
      ['color', 'rgb(0, 0, 0)', 'A raw color'],
      ['color', 'oklch(0.5 0.1 200)', 'A raw color'],
      ['color', 'transparent', null],
    ]);
    assert.deepEqual(problems, []);
  });

  test('a class nothing styles on the specification page goes to styles/base.css', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      change('spec/index.html', '<p class="spec__lead">', '<p class="mystery">Mystery</p>\n        <p class="spec__lead">');
      const { page, problems } = await open('/spec/?lang=en');
      await page.locator('.mystery').click();
      assert.equal(await target(page), 'styles/base.css');
      assert.deepEqual(await notes(page), ['Shared by the whole design', 'New rule', '1 element on this page']);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the texts of a page of a space are read and written with that space', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open('/client/web/pages/welcome/?lang=en');
      await page.locator('h1').click();
      await textsRead(page);
      assert.deepEqual(requests, [get('/__texts?key=welcome.title&space=client%2Fweb')]);
      await textField(page, 'en|welcome.title').fill('Hello');
      requests.length = 0;
      await pauseClock(page);
      await saveButton(page).click();
      await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
      assert.deepEqual(writes(requests), [sent('PATCH', '/__texts', { lang: 'en', key: 'welcome.title', value: 'Hello', space: 'client/web' })]);
      assert.deepEqual(await toastMessages(page), ['1 change saved in i18n/en']);
      assert.equal((JSON.parse(file('i18n/en.json')) as Record<string, string>)['welcome.title'], 'Hello');
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a text alone asks before leaving the page, no more once saved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, problems } = await open();
      const asked = () => page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        dispatchEvent(event);
        return event.defaultPrevented;
      });
      await selectHeader(page);
      await textField(page, 'en|home.title').fill('Start');
      assert.equal(await asked(), true);
      await pauseClock(page);
      await saveButton(page).click();
      await page.locator('.tk-toast', { hasText: 'saved in' }).waitFor();
      assert.equal(await asked(), false);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the filter keeps the focus when the panel is drawn again, a free value of a list that closes does not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await selectHeader(page);
    const chooseByScript = (value: string) => page.locator(`[data-list="gap"] [data-value="${value}"]`).evaluate((option: HTMLElement) => option.click());
    const focused = () => page.evaluate(() => {
      const active = document.querySelector('.tk-host')!.shadowRoot!.activeElement as HTMLElement | null;
      return active ? Object.keys(active.dataset).join(' ') : null;
    });
    await page.locator('[data-filter]').focus();
    await chooseByScript('var(--space-lg)');
    assert.equal(await focused(), 'filter');
    await page.locator('[data-picker="gap"]').click();
    assert.equal(await focused(), 'free');
    await chooseByScript('var(--space-sm)');
    assert.equal(await focused(), null);
    assert.deepEqual(problems, []);
  });
});
