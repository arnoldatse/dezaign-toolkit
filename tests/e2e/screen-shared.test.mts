// The pieces every screen and page of the toolkit share, as they behave today (DT-19b, P0): the dialogs, the toasts and
// defineComponent. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, pauseClock, prepareDesign, refuse, sent, settled, useScreens, writes } from './helpers/screens.mts';

const SLOTS = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page: slots</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <script type="module">
      import { defineComponent } from '/lib/component.js';
      let renders = 0;
      defineComponent('x-box', ({ attrs, slots }) => \`<div data-render="\${++renders}" data-kind="\${attrs.kind ?? 'none'}"><header>\${slots.head ?? '-'}</header><section>\${slots.default}</section></div>\`);
    </script>
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body>
    <main>
      <x-box kind="a" id="full"><b slot="head">One</b><i slot="head">Two</i>a &lt; b &amp; c<!-- [slots.mark] --><em data-i18n="common.save"></em></x-box>
      <x-box id="empty"></x-box>
    </main>
  </body>
</html>
`;

function prepare(dir: string) {
  prepareDesign(dir);
  mkdirSync(join(dir, 'ui/pages/slots'), { recursive: true });
  writeFileSync(join(dir, 'ui/pages/slots/index.html'), SLOTS);
}

describe('the shared pieces', () => {
  const world = useScreens(prepare);

  // the board: its "New space" opens a dialog with a field
  async function board(before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, '/?lang=en', before);
    await opened.page.locator('.tk-design-tree__new-space').waitFor();
    return opened;
  }
  async function comments(before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, '/pages/home/?lang=en&mode=comment', before);
    await opened.page.locator('html[data-ready]').waitFor();
    await opened.page.locator('.tk-dock--right .tk-panel').waitFor();
    return opened;
  }
  const newSpace = (page: Page) => page.locator('.tk-design-tree__new-space');
  const field = (page: Page) => page.locator('.tk-dialog [data-dialog-field]');
  // what has the focus, in the document or in the toolkit's shadow root: its label, its text or its tag
  const focused = (page: Page) => page.evaluate(() => {
    const active = (document.querySelector('.tk-host')?.shadowRoot?.activeElement ?? document.activeElement)!;
    return active.getAttribute('aria-label') ?? (active.matches('input') ? 'field' : active.textContent.trim());
  });

  test('a dialog with a field: the focus goes to it, Tab and Shift Tab loop, the focus returns to what opened it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await board();
    requests.length = 0;
    await newSpace(page).click();
    assert.equal(await page.locator('.tk-dialog').getAttribute('aria-label'), 'New space');
    assert.equal(await page.locator('.tk-dialog').getAttribute('aria-modal'), 'true');
    const order = ['field'];
    for (let step = 0; step < 4; step += 1) {
      assert.equal(await focused(page), order.at(-1));
      await page.keyboard.press('Tab');
      order.push(await focused(page));
    }
    assert.deepEqual(order, ['field', 'Cancel', 'Create', 'Close', 'field']);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focused(page), 'Close');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focused(page), 'Create');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.className), 'tk-design-tree__item tk-design-tree__new-space');
    await settled(page);
    assert.deepEqual(writes(requests), []);
    assert.deepEqual(problems, []);
  });

  for (const [how, cancel] of [
    ['its close button', (page: Page) => page.locator('.tk-dialog__close').click()],
    ['its Cancel', (page: Page) => page.locator('.tk-dialog .tk-button--secondary').click()],
    ['a click on the backdrop', (page: Page) => page.mouse.click(5, 5)],
  ] as const) {
    test(`a dialog is cancelled by ${how}: nothing is sent`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await board();
      requests.length = 0;
      await newSpace(page).click();
      await field(page).fill('Back office');
      await cancel(page);
      assert.equal(await page.locator('.tk-dialog').count(), 0);
      await settled(page);
      assert.deepEqual(writes(requests), []);
      assert.deepEqual(problems, []);
    });
  }

  test('Enter in a field validates, without opening the dialog again; an empty field gives nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await board((p) => refuse(p, '/__spaces', { method: 'POST' }));
    requests.length = 0;
    await newSpace(page).click();
    await field(page).press('Enter');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    await settled(page);
    assert.deepEqual(writes(requests), []);
    await newSpace(page).click();
    await field(page).fill('  Back office  ');
    await field(page).press('Enter');
    await page.locator('.tk-toast').waitFor();
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(writes(requests), [sent('POST', '/__spaces', { action: 'create', id: 'back-office', title: 'Back office' })]);
    assert.deepEqual(problems, ['status: 400 POST /__spaces']);
  });

  test('a question before a deletion: the focus on the button that accepts, Escape keeps the mode, the focus returns', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await comments();
    await page.locator('.tk-pins [data-id="C-001"]').click();
    await page.locator('[data-delete]').click();
    assert.equal(await page.locator('.tk-dialog').getAttribute('class'), 'tk-dialog tk-dialog--danger');
    assert.equal(await focused(page), 'Delete');
    assert.equal(await page.locator('.tk-host .tk-dialog-backdrop').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-tk-mode'), 'comment');
    assert.equal(await page.evaluate(() => document.querySelector('.tk-host')!.shadowRoot!.activeElement?.hasAttribute('data-delete')), true);
    assert.deepEqual(problems, []);
  });

  test('an error toast stays until it is closed, inside the toolkit on a page, and a new one takes its place', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await comments(async (p) => {
      await pauseClock(p);
      await refuse(p, '/__comments', { method: 'POST' });
    });
    const send = async () => {
      await page.locator('h1').click();
      await page.locator('.tk-comment-mode__composer textarea').fill('Too small');
      await page.locator('[data-send]').click();
      await page.locator('.tk-toast').waitFor();
    };
    await send();
    assert.equal(await page.locator('.tk-host .tk-toast').count(), 1);
    assert.equal(await page.locator('.tk-toast').getAttribute('class'), 'tk-toast tk-toast--danger');
    await page.clock.runFor(60_000);
    assert.equal(await page.locator('.tk-toast').count(), 1);
    await send();
    assert.equal(await page.locator('.tk-toast').count(), 1);
    await page.locator('[data-toast-close]').click();
    assert.equal(await page.locator('.tk-toast').count(), 0);
    assert.deepEqual(problems, ['status: 400 POST /__comments', 'status: 400 POST /__comments']);
  });

  test('the action of a toast runs once and takes the toast away', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, '/pages/home/?lang=en&mode=edit', (p) => refuse(p, '/__styles'));
    await page.locator('html[data-ready]').waitFor();
    await page.locator('.home__header').click({ position: { x: 300, y: 5 } });
    await page.locator('.tk-edit-mode__text p', { hasText: 'Reading the texts…' }).first().waitFor({ state: 'detached' });
    await page.locator('[data-picker="gap"]').click();
    await page.locator('[data-list="gap"] [data-value="var(--space-lg)"]').click();
    await page.locator('[data-toolbar-save]').click();
    await page.locator('.tk-toast').waitFor();
    assert.equal(writes(requests).length, 1);
    const toast = await page.locator('.tk-toast').elementHandle();
    await page.locator('.tk-toast__action:not([data-toast-close])').click();
    await page.waitForFunction((first) => !first!.isConnected, toast);
    await page.locator('.tk-toast').waitFor();
    assert.equal(await page.locator('.tk-toast').count(), 1);
    assert.equal(writes(requests).length, 2);
    assert.deepEqual(problems, ['status: 400 PATCH /__styles', 'status: 400 PATCH /__styles']);
  });

  test('defineComponent: the named slots, the rest with its comments and escaped text, the attributes, rendered once', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/pages/slots/?lang=en&toolbar=none');
    await page.locator('html[data-ready]').waitFor();
    assert.equal(await page.locator('#full').innerHTML(), '<div data-render="1" data-kind="a"><header><b>One</b><i>Two</i></header><section>a &lt; b &amp; c<!-- [slots.mark] --><em data-i18n="common.save">Save</em></section></div>');
    assert.equal(await page.locator('#empty').innerHTML(), '<div data-render="2" data-kind="none"><header>-</header><section></section></div>');
    assert.equal(await page.locator('#full').getAttribute('data-rendered'), 'true');
    await page.evaluate(() => document.body.append(document.querySelector('#full')!));
    assert.equal(await page.locator('#full > div').getAttribute('data-render'), '1');
    assert.deepEqual(problems, []);
  });
});
