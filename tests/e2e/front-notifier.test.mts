// The Notifier port on its real adapter (lib/details/dom/notifier), in the browser: the toast each notice gives, with its
// tone, its text in the toolkit's language and its action. The tests need Chrome or Edge (or DESIGN_BROWSER).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Notice, Notifier } from '../../dist/toolkit/lib/app/shared/ports.js';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { openScreen, pauseClock, useScreens } from './helpers/screens.mts';

describe('the notices on the toasts', () => {
  const world = useScreens();

  async function open() {
    const opened = await openScreen(world, '/preferences/?lang=en', pauseClock);
    await opened.page.locator('.tk-tool-shell__top').waitFor();
    return opened;
  }
  // `run` of an action is written here, in the page: a function cannot be given to it
  const say = (page: Page, notice: Notice, label?: string) => page.evaluate(async ([given, key]) => {
    const address = '/lib/details/dom/notifier.js';
    const { notifier } = (await import(address)) as { notifier: Notifier };
    const seen = window as unknown as { runs: number };
    seen.runs = 0;
    notifier.say(key ? { ...given, action: { key, run: () => (seen.runs += 1) } } : given);
  }, [notice, label] as const);
  const toasts = (page: Page) => page.locator('.tk-toast').evaluateAll((elements) => elements.map((element) => ({
    class: element.className,
    role: element.getAttribute('role'),
    message: element.querySelector('.tk-toast__message')!.textContent,
    actions: [...element.querySelectorAll('.tk-toast__action:not([data-toast-close])')].map((button) => button.textContent),
  })));

  test('a failure stays, as an alert', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await say(page, { key: 'folders.failed', params: { error: 'taken' }, tone: 'danger' });
    await page.clock.runFor(60_000);
    assert.deepEqual(await toasts(page), [{ class: 'tk-toast tk-toast--danger', role: 'alert', message: 'Not done: taken', actions: [] }]);
    assert.deepEqual(problems, []);
  });

  for (const [name, notice, given] of [
    ['an information', { key: 'folders.moved', params: { folder: 'the root' }, tone: 'info' }, { class: 'tk-toast tk-toast--info', role: 'status', message: 'Moved into the root', actions: [] }],
    ['a notice with no tone, a success', { key: 'folders.created', params: { folder: 'flows' } }, { class: 'tk-toast tk-toast--success', role: 'status', message: 'Folder flows created', actions: [] }],
  ] as const) {
    test(`${name} leaves after 4 s`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, problems } = await open();
      await say(page, notice);
      await page.clock.runFor(3999);
      assert.deepEqual(await toasts(page), [given]);
      await page.clock.runFor(1);
      assert.deepEqual(await toasts(page), []);
      assert.deepEqual(problems, []);
    });
  }

  test('the action has its text, runs once and takes the toast away', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await say(page, { key: 'folders.created', params: { folder: 'flows' } }, 'folders.create');
    assert.deepEqual(await toasts(page), [{ class: 'tk-toast tk-toast--success', role: 'status', message: 'Folder flows created', actions: ['Create'] }]);
    await page.locator('.tk-toast__action').click();
    assert.deepEqual(await toasts(page), []);
    assert.equal(await page.evaluate(() => (window as unknown as { runs: number }).runs), 1);
    assert.deepEqual(problems, []);
  });
});
