// The documents screen as it behaves today (DT-19b, P0): what it asks, its three modes, what the Markdown toolbar and the
// visual editor write, the canvases shown in a document, and what each write says when it is accepted, refused or does not
// reach the server. A test named `today: …` pins a known defect. What a drop brings is in documents-drop.test.mts, the
// escaping of a canvas in documents-escape.test.mts. The tests need Chrome or Edge (or DESIGN_BROWSER): helpers/browser.mts.
import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { atPath, get, holdAnswer, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, seedStorage, sent, settled, sorted, toastTexts, unreachable, unreadable, useScreens, writes } from './helpers/screens.mts';

const HOME = 'documents/features/home.md';
const START = 'documents/guides/start.md';
const START_TEXT = '# Start\n\nRead the [home feature](../features/home.md), then the [site](https://example.com/).\n\n- [ ] First task\n- [x] Second task\n\n## Next\n\nSome **bold** text.\n';
const LIST = '/__documents?root=documents';
const FOLDERS = '/__folders?area=documents&space=';
const reading = (path: string) => get(`/__documents?path=${encodeURIComponent(path)}`);

describe('the documents screen', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  const file = (path: string) => readDesignFile(world, path);
  const exists = (path: string) => existsSync(join(world.dir, path));
  const address = (page: Page) => new URL(page.url()).searchParams.get('doc');
  const toast = (page: Page, text: string) => page.locator('.tk-toast', { hasText: text }).waitFor();
  const listed = (page: Page) => page.locator('.tk-docs__item-name').allTextContents();
  const heading = (page: Page) => page.locator('.tk-docs__inspector .tk-panel__heading').textContent();
  const source = (page: Page) => page.locator('.tk-docs__source');
  const preview = (page: Page) => page.locator('.tk-docs__preview');
  const save = (page: Page) => page.locator('[data-doc-save]');
  const unsaved = (page: Page) => page.locator('.tk-docs__state');
  const dialog = (page: Page) => page.locator('.tk-dialog');
  const accept = (page: Page) => page.locator('.tk-dialog__actions .tk-button').last();

  async function open(path = START, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `/documents/?lang=en&doc=${path}`, before);
    await opened.page.locator('.tk-docs__bar').waitFor();
    await opened.page.locator('.tk-tool-shell__nav').waitFor();
    return opened;
  }
  async function inMode(mode: 'visual' | 'edit', path = START, before?: (page: Page) => Promise<void>) {
    const opened = await open(path, before);
    await opened.page.locator(`[data-doc-mode="${mode}"]`).click();
    await (mode === 'edit' ? source(opened.page) : preview(opened.page)).waitFor();
    return opened;
  }
  /** Selects `part` of the Markdown field (the caret at its start when `empty`). */
  const select = (page: Page, part: string, empty = false) => source(page).evaluate((element, [wanted, caret]) => {
    const field = element as HTMLTextAreaElement;
    const start = field.value.indexOf(wanted as string);
    field.focus();
    field.setSelectionRange(start, caret ? start : start + (wanted as string).length);
  }, [part, empty] as const);
  /** The caret at the end of an element of the visual editor. */
  const caretAtEnd = (page: Page, selector: string) => page.locator(selector).evaluate((element) => {
    element.closest<HTMLElement>('[contenteditable="true"]')!.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  const format = (page: Page, name: string) => page.locator(`[data-format="${name}"]`).click();

  // -- what it asks and shows

  test('the data requests in order: the texts, the design, the comments, the spaces, the list twice, the document', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { requests, problems } = await open();
    assert.deepEqual(requests.slice(0, 4), ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'].map(get));
    assert.deepEqual(sorted(requests.slice(4, 6)), sorted([get(LIST), get(FOLDERS)]));
    assert.deepEqual(requests.slice(6), [get(LIST), reading(START)]);
    assert.deepEqual(problems, []);
  });

  test('the list in its folders, the document read, its outline and its place; without ?doc the first one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await page.locator('.tk-folder__name').allTextContents(), ['features', 'guides']);
    assert.deepEqual(await listed(page), ['Home (example feature)', 'Start']);
    assert.equal(await page.locator('.tk-docs__item[aria-current="true"]').getAttribute('data-doc'), START);
    assert.equal(await page.title(), 'Start · Documents');
    assert.equal(await heading(page), 'Start');
    assert.equal(await page.locator('.tk-docs__path').textContent(), `content/${START}`);
    assert.deepEqual(await page.locator('.tk-docs__outline-item').allTextContents(), ['Start', 'Next']);
    assert.equal(await page.locator('[data-doc-place]').inputValue(), 'guides/start.md');
    assert.deepEqual(await page.locator('.tk-docs__read input[type="checkbox"]').evaluateAll((boxes) => boxes.map((box) => [(box as HTMLInputElement).checked, box.hasAttribute('disabled')])), [[false, true], [true, true]]);
    assert.equal(await save(page).count(), 0);
    const first = await openScreen(world, '/documents/?lang=en');
    await first.page.locator('.tk-docs__bar').waitFor();
    assert.equal(address(first.page), HOME);
    assert.equal(await first.page.title(), 'Home (example feature) · Documents');
    assert.deepEqual([...problems, ...first.problems], []);
  });

  test('a document of the list opens in its place; a path that is not there is said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await page.locator('.tk-docs__item', { hasText: 'Home' }).click();
    await page.locator('.tk-docs__read h1', { hasText: 'Home (example feature)' }).waitFor();
    assert.equal(address(page), HOME);
    assert.deepEqual(requests, [reading(HOME)]);
    assert.deepEqual(problems, []);
    const missing = await openScreen(world, '/documents/?lang=en&doc=documents/nope.md');
    await toast(missing.page, 'Cannot read documents/nope.md');
    assert.equal(await missing.page.locator('.tk-docs__bar').count(), 0);
    assert.deepEqual(missing.problems, ['status: 404 GET /__documents?path=documents%2Fnope.md']);
  });

  test('the outline scrolls to its heading', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => {
      Element.prototype.scrollIntoView = function scrollIntoView(this: Element, options?: unknown) {
        document.body.dataset.scrolled = `${this.id} ${JSON.stringify(options)}`;
      };
    });
    const url = page.url();
    await page.locator('.tk-docs__outline-item', { hasText: 'Next' }).click();
    assert.equal(await page.locator('body').getAttribute('data-scrolled'), 'next {"behavior":"smooth","block":"start"}');
    assert.equal(page.url(), url);
    assert.deepEqual(problems, []);
  });

  test('the three modes, their bar and what each one shows', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    const shown = async () => [await page.locator('[data-doc-mode][aria-pressed="true"]').getAttribute('data-doc-mode'), await page.locator('.tk-docs__read').count(), await source(page).count(), await preview(page).count(), await page.locator('[data-format]').count(), await save(page).count()];
    assert.deepEqual(await shown(), ['read', 1, 0, 0, 0, 0]);
    await page.locator('[data-doc-mode="visual"]').click();
    assert.deepEqual(await shown(), ['visual', 0, 0, 1, 15, 1]);
    assert.equal(await save(page).isDisabled(), true);
    assert.equal(await page.locator('.tk-docs__preview input:not([disabled])').count(), 2);
    await page.locator('[data-doc-mode="edit"]').click();
    assert.deepEqual(await shown(), ['edit', 0, 1, 1, 15, 1]);
    assert.equal(await source(page).inputValue(), START_TEXT);
    await page.locator('[data-doc-mode="read"]').click();
    assert.deepEqual(await shown(), ['read', 1, 0, 0, 0, 0]);
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('an empty document says so, and its editor holds an empty paragraph', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), '');
    const { page, problems } = await open();
    assert.equal(await page.locator('.tk-docs__read').textContent(), 'This document is empty: switch to Edit.');
    assert.equal(await heading(page), 'start.md');
    assert.equal(await page.title(), 'documents/guides/start.md · Documents');
    await page.locator('[data-doc-mode="visual"]').click();
    assert.equal(await preview(page).innerHTML(), '<p><br></p>');
    assert.deepEqual(problems, []);
  });

  test('with no document, the button of the empty screen asks for a new one', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    rmSync(join(world.dir, 'documents'), { recursive: true });
    mkdirSync(join(world.dir, 'documents'));
    const { page, problems } = await openScreen(world, '/documents/?lang=en');
    await page.locator('[data-doc-new-main]').click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'New document');
    assert.deepEqual(problems, []);
  });

  // -- the Markdown

  test('each button of the toolbar writes its Markdown in the field', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    // [button, text written, part selected, caret only ('end': at the end of the text), text after, selection start, end]
    const cases = [
      ['h1', 'one\ntwo', 'two', false, 'one\n# two', 9, 9],
      ['h1', 'one\ntwo\nthree', 'two', false, 'one\n# two\nthree', 9, 9],
      ['h2', '- one\n> two\nthree', '- one\n> two', false, '## one\n## two\nthree', 13, 13],
      ['h3', '1. one', 'one', true, '### one', 7, 7],
      ['bold', 'a word b', 'word', false, 'a **word** b', 4, 8],
      ['italic', 'a word b', 'word', false, 'a *word* b', 3, 7],
      ['strike', 'a word b', 'word', false, 'a ~~word~~ b', 4, 8],
      ['code', 'a word b', 'word', true, 'a `text`word b', 3, 7],
      ['link', 'a word b', 'word', false, 'a [word](https://) b', 9, 17],
      ['link', 'a b', 'b', true, 'a [text](https://)b', 9, 17],
      ['bullet', '# one\ntwo', '# one\ntwo', false, '- one\n- two', 11, 11],
      ['numbered', '- [x] one', 'one', true, '1. one', 6, 6],
      ['task', '## one', 'one', true, '- [ ] one', 9, 9],
      ['quote', 'one', 'one', true, '> one', 5, 5],
      ['codeblock', 'one', '', true, '```\n\n```\none', 4, 4],
      ['table', 'one\n', '', true, '| Column | Column |\n| --- | --- |\n|  |  |\none\n', 2, 2],
      ['rule', 'one\n\ntwo', 'two', true, 'one\n\n---\ntwo', 8, 8],
      ['rule', 'one', '', 'end', 'one\n\n---\n', 8, 8],
      ['rule', 'one\n', '', 'end', 'one\n\n---\n', 8, 8],
    ] as const;
    for (const [name, text, part, caret, after, start, end] of cases) {
      await source(page).fill(text);
      if (caret === 'end') await source(page).evaluate((element) => {
        const field = element as HTMLTextAreaElement;
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      });
      else await select(page, part, caret);
      await format(page, name);
      assert.deepEqual(await source(page).evaluate((element) => {
        const field = element as HTMLTextAreaElement;
        return [field.value, field.selectionStart, field.selectionEnd];
      }), [after, start, end], `${name} on ${JSON.stringify(text)}`);
    }
    assert.equal(await unsaved(page).textContent(), 'Unsaved changes');
    assert.equal(await save(page).isDisabled(), false);
    assert.deepEqual(problems, []);
  });

  test('the preview, the outline and the title of the inspector follow the field 250 ms after the last key', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit', START, pauseClock);
    await source(page).fill('# New title\n');
    assert.equal(await unsaved(page).count(), 1);
    await page.clock.runFor(249);
    assert.equal(await preview(page).locator('h1').textContent(), 'Start');
    await page.clock.runFor(1);
    assert.equal(await preview(page).locator('h1').textContent(), 'New title');
    assert.equal(await heading(page), 'New title');
    assert.equal(await page.title(), 'Start · Documents');
    assert.deepEqual(problems, []);
  });

  test('Ctrl B, I and K format the field, Ctrl S saves it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    await source(page).fill('one two three');
    for (const [key, part] of [['Control+b', 'one'], ['Control+i', 'two'], ['Control+k', 'three']] as const) {
      await select(page, part);
      await page.keyboard.press(key);
    }
    assert.equal(await source(page).inputValue(), '**one** *two* [three](https://)');
    requests.length = 0;
    await pauseClock(page);
    await page.keyboard.press('Control+s');
    await toast(page, 'Saved in content/documents/guides/start.md');
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path: START, text: '**one** *two* [three](https://)' })]);
    assert.equal(file(START), '**one** *two* [three](https://)\n');
    // nothing left to save: no request
    requests.length = 0;
    await page.keyboard.press('Control+s');
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('Ctrl S under a dialog saves nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    await source(page).fill('changed');
    await page.locator('[data-doc-new]').click();
    await dialog(page).waitFor();
    requests.length = 0;
    await page.keyboard.press('Control+s');
    await settled(page);
    assert.deepEqual(requests, []);
    assert.equal(file(START), START_TEXT);
    assert.deepEqual(problems, []);
  });

  // -- the visual editor

  test('what is typed in the visual editor becomes Markdown after 200 ms', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('visual', START, pauseClock);
    await caretAtEnd(page, '.tk-docs__preview h2');
    await page.keyboard.type(' steps');
    await page.clock.runFor(199);
    assert.equal(await unsaved(page).count(), 0);
    await page.clock.runFor(1);
    assert.equal(await unsaved(page).count(), 1);
    assert.equal(await page.locator('.tk-docs__outline-item').last().textContent(), 'Next steps');
    requests.length = 0;
    await save(page).click();
    await toast(page, 'Saved in');
    const saved = START_TEXT.replace('## Next', '## Next steps');
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path: START, text: saved })]);
    assert.equal(file(START), saved);
    assert.deepEqual(problems, []);
  });

  test('a save before the 200 ms end takes what was just typed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('visual', START, pauseClock);
    await caretAtEnd(page, '.tk-docs__preview h2');
    await page.keyboard.type(' a');
    await page.clock.runFor(200);
    await page.keyboard.type('b');
    requests.length = 0;
    await page.keyboard.press('Control+s');
    await toast(page, 'Saved in');
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path: START, text: START_TEXT.replace('## Next', '## Next ab') })]);
    assert.deepEqual(problems, []);
  });

  test('a Ctrl S within 200 ms of the first key of a saved document writes nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('visual', START, pauseClock);
    await caretAtEnd(page, '.tk-docs__preview h2');
    await page.keyboard.type('!');
    requests.length = 0;
    await page.keyboard.press('Control+s');
    await page.clock.runFor(200);
    await settled(page);
    assert.deepEqual(requests, []);
    assert.equal(await unsaved(page).count(), 1);
    assert.deepEqual(problems, []);
  });

  test('the Save button acts when the mouse goes down on it, not on a key', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    await source(page).fill('changed');
    requests.length = 0;
    await save(page).focus();
    await page.keyboard.press('Enter');
    await settled(page);
    assert.equal(await unsaved(page).count(), 1);
    assert.deepEqual(requests, []);
    await save(page).hover();
    await pauseClock(page);
    await page.mouse.down();
    await toast(page, 'Saved in');
    await page.mouse.up();
    // the server ends a saved text with a new line
    assert.equal(file(START), 'changed\n');
    assert.deepEqual(problems, []);
  });

  test('a change of mode within the 200 ms keeps what was typed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual', START, pauseClock);
    await caretAtEnd(page, '.tk-docs__preview h2');
    await page.keyboard.type('!');
    await page.locator('[data-doc-mode="edit"]').click();
    assert.equal(await source(page).inputValue(), START_TEXT.replace('## Next', '## Next!'));
    assert.deepEqual(problems, []);
  });

  test('a paste in the visual editor is plain text', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await caretAtEnd(page, '.tk-docs__preview h2');
    const prevented = await preview(page).evaluate((element) => {
      const data = new DataTransfer();
      data.setData('text/html', '<b>bold</b>');
      data.setData('text/plain', ' <b>plain</b>');
      return !element.querySelector('h2')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    assert.equal(prevented, true);
    assert.equal(await preview(page).locator('h2').textContent(), 'Next <b>plain</b>');
    assert.equal(await preview(page).locator('h2 b').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a task box ticked in the visual editor is written', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const boxes = preview(page).locator('input[type="checkbox"]');
    await boxes.nth(0).click();
    await boxes.nth(1).click();
    await unsaved(page).waitFor({ state: 'attached' });
    await pauseClock(page);
    await save(page).click();
    await toast(page, 'Saved in');
    assert.equal(file(START), START_TEXT.replace('- [ ] First', '- [x] First').replace('- [x] Second', '- [ ] Second'));
    assert.deepEqual(problems, []);
  });

  test('the buttons of the toolbar act on the selection of the visual editor', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await preview(page).locator('h2').evaluate((element) => {
      element.closest<HTMLElement>('[contenteditable="true"]')!.focus();
      getSelection()!.selectAllChildren(element);
    });
    await format(page, 'italic');
    assert.equal(await preview(page).locator('h2 :is(i, em)').textContent(), 'Next');
    await format(page, 'h3');
    assert.equal(await preview(page).locator('h3').textContent(), 'Next');
    await format(page, 'h3');
    assert.equal(await preview(page).locator('h3').count(), 0);
    await caretAtEnd(page, '.tk-docs__preview p:last-of-type');
    await format(page, 'rule');
    await unsaved(page).waitFor({ state: 'attached' });
    await pauseClock(page);
    await save(page).click();
    await toast(page, 'Saved in');
    assert.equal(file(START), START_TEXT.replace('## Next', '*Next*').replace('Some **bold** text.\n', 'Some **bold** text.\n\n---\n'));
    assert.deepEqual(problems, []);
  });

  test('Ctrl K and the link button ask for the address; nothing is added when it is left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await preview(page).locator('strong').evaluate((element) => {
      element.closest<HTMLElement>('[contenteditable="true"]')!.focus();
      getSelection()!.selectAllChildren(element);
    });
    await page.keyboard.press('Control+k');
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Link (Ctrl K)');
    assert.equal(await dialog(page).locator('input').inputValue(), 'https://');
    await page.keyboard.press('Escape');
    assert.equal(await preview(page).locator('a').count(), 2);
    await format(page, 'link');
    await dialog(page).locator('input').fill('https://example.org/x');
    await page.keyboard.press('Enter');
    assert.equal(await preview(page).locator('a[href="https://example.org/x"]').textContent(), 'bold');
    await caretAtEnd(page, '.tk-docs__preview h2');
    await format(page, 'link');
    await dialog(page).locator('input').fill('https://example.org/y');
    await accept(page).click();
    assert.equal(await preview(page).locator('h2 a').textContent(), 'https://example.org/y');
    assert.deepEqual(problems, []);
  });

  test('the + of a block opens the menu of blocks: arrows, Escape, and the block added after it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const adder = page.locator('[data-doc-adder]');
    const menu = page.locator('.tk-docs__adder-menu');
    const focused = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.docAdd);
    assert.equal(await adder.isHidden(), true);
    await preview(page).locator('h2').hover();
    await adder.click();
    assert.equal(await adder.getAttribute('aria-expanded'), 'true');
    assert.deepEqual(await menu.locator('[data-doc-add]').evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.docAdd)), ['text', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'task', 'quote', 'codeblock', 'table', 'rule', 'canvas']);
    assert.equal(await focused(), 'text');
    await page.keyboard.press('ArrowUp');
    assert.equal(await focused(), 'canvas');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 'h1');
    await page.keyboard.press('Escape');
    assert.equal(await menu.isHidden(), true);
    assert.equal(await adder.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('tk-docs__preview')), true);
    // a second click on the + closes it; a click elsewhere too
    await preview(page).locator('h2').hover();
    await adder.click();
    await adder.click();
    assert.equal(await menu.isHidden(), true);
    await adder.click();
    await page.evaluate(() => dispatchEvent(new Event('resize')));
    assert.equal(await menu.isHidden(), true);
    await adder.click();
    await menu.locator('[data-doc-add="bullet"]').click();
    assert.equal(await preview(page).locator('h2 + ul li').textContent(), 'text');
    // its text is selected: typing replaces it
    await page.keyboard.type('mine');
    await unsaved(page).waitFor({ state: 'attached' });
    await pauseClock(page);
    await save(page).click();
    await toast(page, 'Saved in');
    assert.equal(file(START), START_TEXT.replace('## Next\n\n', '## Next\n\n- mine\n\n'));
    assert.deepEqual(problems, []);
  });

  test('the menu of blocks closes at a scroll and at a click elsewhere, not at its own scroll', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const menu = page.locator('.tk-docs__adder-menu');
    const openMenu = async () => {
      await preview(page).locator('h2').hover();
      await page.locator('[data-doc-adder]').click();
      assert.equal(await menu.isHidden(), false);
    };
    await openMenu();
    await menu.evaluate((element) => element.dispatchEvent(new Event('scroll')));
    assert.equal(await menu.isHidden(), false);
    await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
    assert.equal(await menu.isHidden(), true);
    await openMenu();
    await preview(page).locator('h1').click();
    assert.equal(await menu.isHidden(), true);
    assert.deepEqual(problems, []);
  });

  test('/ in an empty line opens the menu; in a line with text it is typed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const menu = page.locator('.tk-docs__adder-menu');
    await caretAtEnd(page, '.tk-docs__preview p:last-of-type');
    await page.keyboard.type('/');
    assert.equal(await menu.isHidden(), true);
    assert.match((await preview(page).locator('p').last().textContent())!, /text\.\/$/);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await page.keyboard.press('/');
    assert.equal(await menu.isHidden(), false);
    await menu.locator('[data-doc-add="table"]').click();
    await unsaved(page).waitFor({ state: 'attached' });
    await pauseClock(page);
    await save(page).click();
    await toast(page, 'Saved in');
    // the empty line is replaced by the block
    assert.equal(file(START), `${START_TEXT}\n| Column | Column |\n| --- | --- |\n|  |  |\n`);
    assert.deepEqual(problems, []);
  });

  // -- back to Markdown: everything the editor writes (lib/markdown-dom.ts)

  const ALL_PATH = 'documents/guides/all.md';
  const CONSTRUCTS = [
    '# One', '## Two', '### Three', '#### Four', '##### Five', '###### Six',
    'A **bold** word, an *italic* one, ~~struck~~, `code` and a [link](https://example.com/ "The title").',
    '![An image](/lib/favicon.svg "A title")',
    'first line  \nsecond line',
    '- first\n  - nested\n- second',
    '1. one\n2. two\n  1. inner',
    '- [ ] open\n- [x] done',
    '> quoted\n>\n> again',
    '```js\nconst a = 1;\n```',
    '| Left | Right |\n| :--- | ---: |\n| a | b |',
    '---',
    '![Diagram: Overview](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")',
    '![Wireframe: Home](../../ui/wireframes/home.svg "dezaign:wireframe/home")',
    '[Page: Home, empty](../../ui/pages/home/index.html "dezaign:page/home?state=empty")',
    'Last paragraph.',
  ].join('\n\n');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
  const drawings = async (page: Page) => {
    for (const path of ['/architecture/diagrams/overview.svg', '/ui/wireframes/home.svg', '/wireframes/home.svg']) await page.route(atPath(path), (route) => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
  };
  const writeDocument = (text: string) => writeFileSync(join(world.dir, ALL_PATH), text);
  /** Saves with the button and waits for what follows the write. */
  async function saveNow(page: Page) {
    const written = page.waitForResponse((response) => response.request().method() === 'PUT');
    await save(page).click();
    await written;
    await settled(page);
  }

  test('today: the visual editor writes the whole document back: the title of an image and the alignment of a table are lost, a line break gains a space (DT-147)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeDocument(`${CONSTRUCTS}\n`);
    const { page, problems } = await inMode('visual', ALL_PATH, drawings);
    await caretAtEnd(page, '.tk-docs__preview > p:last-of-type');
    await page.keyboard.type(' Added');
    // a | typed in a cell
    await caretAtEnd(page, '.tk-docs__preview td:last-child');
    await page.keyboard.type('|c');
    await unsaved(page).waitFor({ state: 'attached' });
    await saveNow(page);
    assert.equal(file(ALL_PATH), `${CONSTRUCTS
      .replace('![An image](/lib/favicon.svg "A title")', '![An image](/lib/favicon.svg)')
      .replace('first line  \nsecond line', 'first line  \n second line')
      .replace('| :--- | ---: |\n| a | b |', '| --- | --- |\n| a | b/c |')
      .replace('Last paragraph.', 'Last paragraph. Added')}\n`);
    assert.deepEqual(problems, []);
  });

  test('what the browser leaves in the editor: a bold set to normal is plain, STRIKE and B are marks, spaces stay outside', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await preview(page).evaluate((element) => {
      element.innerHTML = '<p><b style="font-weight: normal">plain</b> <b> bold </b>and <strike>gone</strike> <i> </i>end<br></p><p>typed<br>broken</p><div>in a <span>block</span><div>inside</div></div><ul><li><p>in a paragraph</p></li></ul>';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await unsaved(page).waitFor({ state: 'attached' });
    await saveNow(page);
    assert.equal(file(START), 'plain  **bold** and ~~gone~~  end\n\ntyped  \nbroken\n\nin a block\n\ninside\n\n- in a paragraph\n');
    assert.deepEqual(problems, []);
  });

  // [button, what is saved when it acts on the word "beta" of "alpha beta"]; the </> button has its own test below
  const BUTTONS = [
    ['h1', '# alpha beta\n'],
    ['h2', '## alpha beta\n'],
    ['h3', '### alpha beta\n'],
    ['bold', 'alpha **beta**\n'],
    ['italic', 'alpha *beta*\n'],
    ['strike', 'alpha ~~beta~~\n'],
    ['link', 'alpha [beta](https://example.org/)\n'],
    ['bullet', '- alpha beta\n'],
    ['numbered', '1. alpha beta\n'],
    ['task', 'alpha beta\n\n- [ ] text\n'],
    ['quote', '> alpha beta\n'],
    ['codeblock', 'alpha beta\n\n```\ncode\n```\n'],
    ['table', 'alpha beta\n\n| Column | Column |\n| --- | --- |\n|  |  |\n'],
    ['rule', 'alpha beta\n\n---\n'],
  ] as const;

  test('each button of the toolbar formats the visual editor and is saved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    for (const [name, after] of BUTTONS) {
      writeDocument('alpha beta\n');
      const { page, problems } = await inMode('visual', ALL_PATH);
      await preview(page).locator('p').evaluate((element) => {
        element.closest<HTMLElement>('[contenteditable="true"]')!.focus();
        const range = document.createRange();
        range.setStart(element.firstChild!, 6);
        range.setEnd(element.firstChild!, 10);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(range);
      });
      await format(page, name);
      if (name === 'link') {
        await dialog(page).locator('input').fill('https://example.org/');
        await accept(page).click();
      }
      await unsaved(page).waitFor({ state: 'attached' });
      await saveNow(page);
      assert.equal(file(ALL_PATH), after, name);
      assert.deepEqual(problems, [], name);
      await page.close();
    }
  });

  test('today: the </> button of the visual editor adds no code mark: nothing is written (DT-146)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeDocument('alpha beta\n');
    const { page, problems } = await inMode('visual', ALL_PATH, pauseClock);
    await preview(page).locator('p').evaluate((element) => {
      element.closest<HTMLElement>('[contenteditable="true"]')!.focus();
      const range = document.createRange();
      range.setStart(element.firstChild!, 6);
      range.setEnd(element.firstChild!, 10);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    await format(page, 'code');
    await page.clock.runFor(200);
    // Chrome turns the <code> the button inserts into a styled span, which has no Markdown
    assert.equal(await preview(page).locator('code').count(), 0);
    assert.equal(await preview(page).locator('p > span').textContent(), 'beta');
    assert.equal(await unsaved(page).count(), 0);
    assert.equal(file(ALL_PATH), 'alpha beta\n');
    assert.deepEqual(problems, []);
  });

  test('a button before any click in the document acts at its end', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeDocument('one\n\ntwo\n');
    const { page, problems } = await inMode('visual', ALL_PATH);
    await format(page, 'h2');
    await unsaved(page).waitFor({ state: 'attached' });
    await saveNow(page);
    assert.equal(file(ALL_PATH), 'one\n\n## two\n');
    assert.deepEqual(problems, []);
  });

  // [entry of the menu, what is saved after the block is added to "alpha"]
  const ENTRIES = [
    ['text', 'alpha\n\nnew\n'],
    ['h1', 'alpha\n\n# Title\n'],
    ['h2', 'alpha\n\n## Section\n'],
    ['h3', 'alpha\n\n### Subsection\n'],
    ['bullet', 'alpha\n\n- text\n'],
    ['numbered', 'alpha\n\n1. text\n'],
    ['task', 'alpha\n\n- [ ] text\n'],
    ['quote', 'alpha\n\n> text\n'],
    ['codeblock', 'alpha\n\n```\ncode\n```\n'],
    ['table', 'alpha\n\n| Column | Column |\n| --- | --- |\n|  |  |\n'],
    ['rule', 'alpha\n\n---\n'],
    ['canvas', 'alpha\n\n![Diagram: System overview (example)](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n'],
  ] as const;

  test('each entry of the menu of blocks adds its block and is saved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    for (const [name, after] of ENTRIES) {
      writeDocument('alpha\n');
      const { page, problems } = await inMode('visual', ALL_PATH, drawings);
      await preview(page).locator('p').hover();
      await page.locator('[data-doc-adder]').click();
      await page.locator(`[data-doc-add="${name}"]`).click();
      // an empty paragraph is written as nothing: something is typed in it
      if (name === 'text') await page.keyboard.type('new');
      if (name === 'canvas') await page.locator('[data-insert-option="diagram|overview"]').dblclick();
      await unsaved(page).waitFor({ state: 'attached' });
      await saveNow(page);
      assert.equal(file(ALL_PATH), after, name);
      assert.deepEqual(problems, [], name);
      await page.close();
    }
  });

  test('in the edit mode the right side writes the field, and the toolbar follows the side used last', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeDocument('alpha beta\n');
    const { page, problems } = await inMode('edit', ALL_PATH, async (p) => {
      await drawings(p);
      await pauseClock(p);
    });
    await caretAtEnd(page, '.tk-docs__preview p');
    await page.keyboard.type(' gamma');
    await page.clock.runFor(199);
    assert.equal(await source(page).inputValue(), 'alpha beta\n');
    await page.clock.runFor(1);
    assert.equal(await source(page).inputValue(), 'alpha beta gamma\n');
    await preview(page).locator('p').evaluate((element) => getSelection()!.selectAllChildren(element));
    await format(page, 'italic');
    await page.clock.runFor(200);
    assert.equal(await source(page).inputValue(), '*alpha beta gamma*\n');
    await select(page, 'beta');
    await format(page, 'bold');
    assert.equal(await source(page).inputValue(), '*alpha **beta** gamma*\n');
    await page.clock.runFor(250);
    // the right side used again: a canvas is inserted there, then written in the field
    await caretAtEnd(page, '.tk-docs__preview p');
    await openInsert(page);
    await page.locator('[data-insert-option="diagram|overview"]').dblclick();
    await preview(page).locator('figure.tk-embed--diagram').waitFor();
    await page.clock.runFor(200);
    assert.equal(await source(page).inputValue(), '*alpha **beta** gamma*\n\n![Diagram: System overview (example)](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n');
    assert.deepEqual(problems, []);
  });

  // -- links and leaving

  test('a link to another document opens it here; in the visual editor only with Ctrl', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    assert.equal(await page.locator('.tk-docs__read a', { hasText: 'site' }).getAttribute('target'), '_blank');
    requests.length = 0;
    await page.locator('.tk-docs__read a', { hasText: 'home feature' }).click();
    await page.locator('.tk-docs__read h1', { hasText: 'Home' }).waitFor();
    assert.equal(address(page), HOME);
    assert.deepEqual(requests, [reading(HOME)]);
    const visual = await inMode('visual');
    visual.requests.length = 0;
    const link = preview(visual.page).locator('a', { hasText: 'home feature' });
    await link.click();
    await settled(visual.page);
    assert.equal(address(visual.page), START);
    assert.deepEqual(visual.requests, []);
    await link.click({ modifiers: ['Control'] });
    await visual.page.locator('.tk-docs__read h1', { hasText: 'Home' }).waitFor();
    assert.equal(address(visual.page), HOME);
    assert.deepEqual([...problems, ...visual.problems], []);
  });

  test('leaving a document with unsaved changes is asked', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    await source(page).fill('changed');
    requests.length = 0;
    const other = page.locator('.tk-docs__item', { hasText: 'Home' });
    await other.click();
    assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'Leave without saving?');
    assert.equal(await page.locator('.tk-dialog__body').textContent(), 'The changes to this document are not saved.');
    await page.keyboard.press('Escape');
    await settled(page);
    assert.equal(await source(page).inputValue(), 'changed');
    assert.deepEqual(requests, []);
    await other.click();
    await accept(page).click();
    await page.locator('.tk-docs__read h1', { hasText: 'Home' }).waitFor();
    assert.deepEqual(requests, [reading(HOME)]);
    assert.equal(file(START), START_TEXT);
    assert.deepEqual(problems, []);
  });

  // -- save: accepted above; refused, unreachable, and the rereads

  test('a refused save is said with the server\'s text, and the document stays unsaved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit', START, (p) => refuse(p, '/__documents', { method: 'PUT', body: 'no room' }));
    await source(page).fill('changed');
    requests.length = 0;
    await page.keyboard.press('Control+s');
    await toast(page, 'Not saved: no room');
    assert.equal(await unsaved(page).count(), 1);
    assert.equal(await save(page).isDisabled(), false);
    assert.deepEqual(requests, [sent('PUT', '/__documents', { path: START, text: 'changed' })]);
    assert.equal(file(START), START_TEXT);
    assert.deepEqual(problems, ['status: 400 PUT /__documents']);
  });

  test('today: a save that does not reach the server shows no message (DT-127)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit', START, (p) => unreachable(p, '/__documents', { method: 'PUT' }));
    await source(page).fill('changed');
    const thrown = page.waitForEvent('pageerror');
    await page.keyboard.press('Control+s');
    await thrown;
    assert.deepEqual(await toastTexts(page), []);
    assert.equal(await unsaved(page).count(), 1);
    assert.deepEqual(problems, ['failed: PUT /__documents net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  test('today: what is typed during a save is marked saved (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    let held: Awaited<ReturnType<typeof holdAnswer>>;
    const { page, problems } = await inMode('edit', START, async (p) => { held = await holdAnswer(p, '/__documents', { method: 'PUT' }); });
    await source(page).fill('first');
    await page.keyboard.press('Control+s');
    await held!.asked;
    await source(page).fill('first and more');
    await pauseClock(page);
    held!.release();
    await toast(page, 'Saved in');
    assert.equal(file(START), 'first\n');
    assert.equal(await source(page).inputValue(), 'first and more');
    assert.equal(await unsaved(page).count(), 0);
    assert.equal(await save(page).isDisabled(), true);
    assert.deepEqual(problems, []);
  });

  test('after a save, a refused list empties the list: the save is still said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await refuse(page, '/__documents', { method: 'GET' });
    await source(page).fill('changed');
    await pauseClock(page);
    await page.keyboard.press('Control+s');
    await toast(page, 'Saved in');
    assert.deepEqual(await listed(page), []);
    assert.equal(await unsaved(page).count(), 0);
    assert.deepEqual(problems, [`status: 400 GET ${LIST}`]);
  });

  test('after a save, an unreadable list stops there: nothing is said, the bar is not drawn again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await unreadable(page, '/__documents', { method: 'GET' });
    await source(page).fill('changed');
    const thrown = page.waitForEvent('pageerror');
    await page.keyboard.press('Control+s');
    await thrown;
    assert.deepEqual(await toastTexts(page), []);
    assert.equal(await unsaved(page).count(), 1);
    assert.equal(file(START), 'changed\n');
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  // -- first reads

  test('a refused or unreachable list and folders give an empty screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    for (const fail of [refuse, unreachable]) {
      const { page, requests, problems } = await openScreen(world, '/documents/?lang=en', async (p) => {
        await fail(p, '/__documents');
        await fail(p, '/__folders');
      });
      await page.locator('.tk-docs__empty').waitFor();
      assert.equal(await page.locator('.tk-docs__empty h2').textContent(), "Write the project's documents here");
      assert.equal(await page.locator('.tk-docs__none').textContent(), 'No document yet.');
      assert.deepEqual(requests.slice(6), [get(LIST)]);
      const expected = fail === refuse
        ? [`status: 400 GET ${FOLDERS}`, `status: 400 GET ${LIST}`, `status: 400 GET ${LIST}`]
        : [`failed: GET ${FOLDERS} net::ERR_FAILED`, `failed: GET ${LIST} net::ERR_FAILED`, `failed: GET ${LIST} net::ERR_FAILED`];
      assert.deepEqual(problems.toSorted(), expected.toSorted());
      await page.close();
    }
  });

  test('an unreadable first list stops the screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, '/documents/?lang=en', (p) => unreadable(p, '/__documents', { times: 1 }));
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('.tk-tool-shell__nav').count(), 0);
    assert.equal(await page.locator('.tk-docs__side').textContent(), '');
    assert.deepEqual(requests.map((request) => request.path).slice(4).toSorted(), [LIST, FOLDERS].toSorted());
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  test('an unreachable document throws without a message', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await unreachable(page, '/__documents');
    const thrown = page.waitForEvent('pageerror');
    await page.locator('.tk-docs__item', { hasText: 'Home' }).click();
    await thrown;
    assert.deepEqual(await toastTexts(page), []);
    assert.equal(address(page), START);
    assert.deepEqual(problems, [`failed: GET /__documents?path=${encodeURIComponent(HOME)} net::ERR_FAILED`, 'pageerror: Failed to fetch']);
  });

  // -- create

  const newDocument = async (page: Page, title: string, folder?: string) => {
    await page.locator('[data-doc-new]').click();
    await page.locator('[data-new-title]').fill(title);
    if (folder !== undefined) await page.locator('[data-new-folder]').fill(folder);
    await accept(page).click();
  };

  test('a new document is written in the folder typed, then opened in the visual editor, its title selected', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('[data-doc-new]').click();
    assert.equal(await page.locator('[data-new-folder]').inputValue(), 'guides');
    await page.keyboard.press('Escape');
    requests.length = 0;
    await newDocument(page, 'My Plan é', '/Big Ideas/2027/');
    await preview(page).waitFor();
    const path = 'documents/big-ideas/2027/my-plan-e.md';
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path, text: '# My Plan é\n\n', create: true })]);
    assert.deepEqual(sorted(requests.slice(1, 3)), sorted([get(LIST), get(FOLDERS)]));
    assert.deepEqual(requests.slice(3), [reading(path)]);
    assert.equal(file(path), '# My Plan é\n\n');
    assert.equal(address(page), path);
    assert.equal(await page.locator('[data-doc-mode][aria-pressed="true"]').getAttribute('data-doc-mode'), 'visual');
    assert.equal(await page.evaluate(() => getSelection()!.toString()), 'My Plan é');
    assert.deepEqual(problems, []);
  });

  test('a new document with no title writes nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await newDocument(page, '  ');
    await settled(page);
    assert.equal(await dialog(page).count(), 0);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('a new document on a name taken is refused; one that does not reach the server is silent', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await newDocument(page, 'Start');
    await toast(page, `Not saved: ${START} already exists`);
    assert.equal(file(START), START_TEXT);
    assert.deepEqual(problems, ['status: 400 PUT /__documents']);
    const lost = await open(START, (p) => unreachable(p, '/__documents', { method: 'PUT' }));
    const thrown = lost.page.waitForEvent('pageerror');
    await newDocument(lost.page, 'Other');
    await thrown;
    assert.deepEqual(await toastTexts(lost.page), []);
    assert.deepEqual(lost.problems, ['failed: PUT /__documents net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  test('a new document while one has unsaved changes is written first, then leaving is asked', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await source(page).fill('changed');
    await newDocument(page, 'Other');
    await page.locator('.tk-dialog__heading', { hasText: 'Leave without saving?' }).waitFor();
    assert.equal(exists('documents/guides/other.md'), true);
    await page.keyboard.press('Escape');
    assert.equal(address(page), START);
    assert.equal(await source(page).inputValue(), 'changed');
    assert.deepEqual(problems, []);
  });

  // -- move

  const moveTo = async (page: Page, place: string) => {
    await page.locator('[data-doc-place]').fill(place);
    await page.locator('[data-doc-move]').click();
  };

  test('a move saves first, writes the new place and follows it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    requests.length = 0;
    await moveTo(page, '/guides/start');
    await settled(page);
    assert.deepEqual(requests, []);
    await source(page).fill('changed');
    await pauseClock(page);
    await moveTo(page, 'plans/first');
    await toast(page, 'Moved to content/documents/plans/first.md');
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path: START, text: 'changed' }), sent('POST', '/__documents', { from: START, to: 'documents/plans/first.md' })]);
    assert.equal(file('documents/plans/first.md'), 'changed\n');
    assert.equal(exists(START), false);
    assert.equal(address(page), 'documents/plans/first.md');
    assert.equal(await page.locator('.tk-docs__path').textContent(), 'content/documents/plans/first.md');
    assert.deepEqual(problems, []);
  });

  test('a refused move is said; one that does not reach the server is silent', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await moveTo(page, 'features/home');
    await toast(page, `Not saved: ${HOME} already exists`);
    assert.equal(address(page), START);
    assert.equal(file(START), START_TEXT);
    assert.deepEqual(problems, ['status: 400 POST /__documents']);
    const lost = await open(START, (p) => unreachable(p, '/__documents', { method: 'POST' }));
    const thrown = lost.page.waitForEvent('pageerror');
    await moveTo(lost.page, 'plans/first');
    await thrown;
    assert.deepEqual(await toastTexts(lost.page), []);
    assert.equal(address(lost.page), START);
    assert.deepEqual(lost.problems, ['failed: POST /__documents net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  test('the open document dragged onto a folder is saved, moved and followed; so is it when its folder is renamed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    await source(page).fill('# Start\n\nchanged\n');
    requests.length = 0;
    await page.locator(`[data-folder-item="${START}"]`).dragTo(page.locator('[data-drop="features"]').first());
    await page.waitForFunction(() => new URL(location.href).searchParams.get('doc') === 'documents/features/start.md');
    await page.locator('.tk-docs__path', { hasText: 'content/documents/features/start.md' }).waitFor();
    assert.deepEqual(writes(requests), [sent('PUT', '/__documents', { path: START, text: '# Start\n\nchanged\n' }), sent('POST', '/__folders', { area: 'documents', action: 'move', id: START, to: 'features', space: '' })]);
    await page.locator('[data-folder-rename="features"]').dispatchEvent('click');
    await dialog(page).locator('input').fill('done');
    await accept(page).click();
    await page.waitForFunction(() => new URL(location.href).searchParams.get('doc') === 'documents/done/start.md');
    await page.locator('.tk-docs__path', { hasText: 'content/documents/done/start.md' }).waitFor();
    assert.equal(exists('documents/done/start.md'), true);
    assert.deepEqual(problems, []);
  });

  test('Ctrl S while a drag onto a folder waits for its answer writes the moved document, not the old path again (DT-201)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const answer = Promise.withResolvers<void>();
    const { page, requests, problems } = await inMode('edit', START, async (p) => {
      // the server moves at once; only its answer waits
      await p.route(atPath('/__folders'), async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        await answer.promise;
        await route.fulfill({ response });
      });
    });
    requests.length = 0;
    const asked = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/__folders'));
    await page.locator(`[data-folder-item="${START}"]`).dragTo(page.locator('[data-drop="features"]').first());
    await asked;
    await source(page).fill('typed during the move');
    await page.keyboard.press('Control+s');
    answer.resolve();
    await toast(page, 'Saved');
    assert.equal(file('documents/features/start.md'), 'typed during the move\n');
    assert.equal(exists(START), false);
    assert.deepEqual(writes(requests), [sent('POST', '/__folders', { area: 'documents', action: 'move', id: START, to: 'features', space: '' }), sent('PUT', '/__documents', { path: 'documents/features/start.md', text: 'typed during the move' })]);
    assert.deepEqual(problems, []);
  });

  for (const [failure, fail] of [['refused', refuse], ['unreachable', unreachable]] as const) {
    const lost = failure === 'unreachable';
    test(`today: the Move button when the save before it is ${failure}${lost ? ' (DT-127)' : ' (DT-148)'}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await inMode('edit', START, (p) => fail(p, '/__documents', { method: 'PUT' }));
      await source(page).fill('changed');
      requests.length = 0;
      await pauseClock(page);
      const thrown = lost ? page.waitForEvent('pageerror') : null;
      await moveTo(page, 'plans/first');
      if (lost) await thrown;
      else await toast(page, 'Moved to');
      await settled(page);
      const put = sent('PUT', '/__documents', { path: START, text: 'changed' });
      const post = sent('POST', '/__documents', { from: START, to: 'documents/plans/first.md' });
      assert.deepEqual(writes(requests), lost ? [put] : [put, post]);
      assert.deepEqual(await toastTexts(page), lost ? [] : ['Moved to content/documents/plans/first.md']);
      assert.equal(address(page), lost ? START : 'documents/plans/first.md');
      assert.equal(file(lost ? START : 'documents/plans/first.md'), START_TEXT);
      assert.equal(await unsaved(page).count(), 1);
      assert.equal(await source(page).inputValue(), 'changed');
      assert.deepEqual(problems, lost ? ['failed: PUT /__documents net::ERR_FAILED', 'pageerror: Failed to fetch'] : ['status: 400 PUT /__documents']);
    });

    test(`${lost ? '' : 'today: '}the open document dragged onto a folder when the save before it is ${failure}${lost ? '' : ' (DT-148)'}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await inMode('edit', START, (p) => fail(p, '/__documents', { method: 'PUT' }));
      await source(page).fill('changed');
      requests.length = 0;
      await pauseClock(page);
      await page.locator(`[data-folder-item="${START}"]`).dragTo(page.locator('[data-drop="features"]').first());
      await toast(page, lost ? 'Not done:' : 'Moved into');
      await settled(page);
      const put = sent('PUT', '/__documents', { path: START, text: 'changed' });
      const post = sent('POST', '/__folders', { area: 'documents', action: 'move', id: START, to: 'features', space: '' });
      assert.deepEqual(writes(requests), lost ? [put] : [put, post]);
      assert.deepEqual(await toastTexts(page), [lost ? 'Not done: Failed to fetch' : 'Moved into features']);
      assert.equal(address(page), lost ? START : 'documents/features/start.md');
      assert.equal(file(lost ? START : 'documents/features/start.md'), START_TEXT);
      assert.equal(await source(page).inputValue(), 'changed');
      assert.deepEqual(problems, lost ? ['failed: PUT /__documents net::ERR_FAILED'] : ['status: 400 PUT /__documents']);
    });
  }

  // -- delete

  const askDelete = async (page: Page) => {
    await page.locator('[data-doc-delete]').click();
    await page.locator('.tk-dialog__heading', { hasText: 'Delete this document?' }).waitFor();
  };

  test('a delete is asked, then the first document left opens', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await askDelete(page);
    assert.equal(await page.locator('.tk-dialog__body').textContent(), `content/${START} is deleted. This cannot be undone here (git keeps the last committed version).`);
    await page.keyboard.press('Escape');
    await settled(page);
    assert.deepEqual(requests, []);
    await askDelete(page);
    await pauseClock(page);
    await accept(page).click();
    await page.locator('.tk-docs__read h1', { hasText: 'Home' }).waitFor();
    await toast(page, 'Document deleted');
    assert.deepEqual(writes(requests), [sent('DELETE', '/__documents', { path: START })]);
    assert.equal(exists(START), false);
    assert.equal(address(page), HOME);
    assert.deepEqual(problems, []);
  });

  test('the last document deleted loads the page again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    rmSync(join(world.dir, HOME));
    const { page, problems } = await open();
    const loaded = page.waitForEvent('load');
    await askDelete(page);
    await accept(page).click();
    await loaded;
    await toast(page, `Cannot read ${START}`);
    assert.equal(address(page), START);
    assert.deepEqual(problems, [`status: 404 GET /__documents?path=${encodeURIComponent(START)}`]);
  });

  test('today: a refused delete is announced as done (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(START, (p) => refuse(p, '/__documents', { method: 'DELETE' }));
    await askDelete(page);
    await pauseClock(page);
    await accept(page).click();
    await toast(page, 'Document deleted');
    await page.locator('.tk-docs__read h1', { hasText: 'Home' }).waitFor();
    assert.equal(exists(START), true);
    assert.deepEqual(await listed(page), ['Home (example feature)', 'Start']);
    assert.deepEqual(problems, ['status: 400 DELETE /__documents']);
  });

  test('a delete that does not reach the server is silent, and the document stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(START, (p) => unreachable(p, '/__documents', { method: 'DELETE' }));
    await askDelete(page);
    const thrown = page.waitForEvent('pageerror');
    await accept(page).click();
    await thrown;
    assert.deepEqual(await toastTexts(page), []);
    assert.equal(address(page), START);
    assert.deepEqual(problems, ['failed: DELETE /__documents net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });

  // -- the canvases shown in a document

  const image = (page: Page) => page.locator('.tk-embed--wireframe .tk-embed__view img');
  const view = (page: Page) => page.locator('.tk-embed--wireframe .tk-embed__view');
  const shape = async (page: Page) => {
    const [, x, y, zoom] = /translate\((\S+)px, (\S+)px\) scale\((\S+)\)/.exec(await image(page).evaluate((element) => (element as HTMLElement).style.transform))!;
    return { x: Number(x), y: Number(y), zoom: Number(zoom) };
  };
  const withSvg = async (page: Page) => {
    await page.route(atPath('/ui/wireframes/home.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>' }));
    await page.route(atPath('/wireframes/home.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>' }));
  };

  test('a document shows its canvases: the image of a drawing, the page in a frame, and their links', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.lang': 'fr' });
    const { page, problems } = await open(HOME, withSvg);
    await page.locator('.tk-embed__view img[style]').waitFor();
    assert.deepEqual(await page.locator('.tk-embed__title').allTextContents(), ['Wireframe: Home (example)', 'Page: Home, empty']);
    assert.deepEqual(await page.locator('.tk-embed__open').evaluateAll((links) => links.map((link) => link.getAttribute('href'))), ['/wireframes/?id=home', '/pages/home/?state=empty']);
    assert.deepEqual(await page.locator('.tk-docs__embed-link').allTextContents(), ['Wireframe: Home (example)', 'Page: Home, empty']);
    assert.match((await image(page).getAttribute('src'))!, /^\/wireframes\/home\.svg\?v=\d+$/);
    assert.equal(await page.locator('.tk-embed__frame iframe').getAttribute('src'), '/pages/home/?state=empty&toolbar=none&lang=fr');
    assert.equal(await page.locator('.tk-embed--page [data-embed-zoom]').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('a canvas is fitted, then zoomed by its buttons, the keys and Ctrl + wheel, within its bounds, and moved', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(HOME, withSvg);
    await page.locator('.tk-embed__view img[style]').waitFor();
    const width = await view(page).evaluate((element) => element.clientWidth);
    const fitted = { x: (width - 400) / 2, y: 8, zoom: 1 };
    assert.deepEqual(await shape(page), fitted);
    assert.equal(await view(page).evaluate((element) => element.style.height), '316px');
    const button = (value: string) => page.locator(`.tk-embed--wireframe [data-embed-zoom="${value}"]`);
    await button('1').click();
    assert.equal((await shape(page)).zoom, 1.25);
    await button('-1').click();
    assert.equal((await shape(page)).zoom, 1);
    await view(page).press('+');
    await view(page).press('=');
    assert.equal((await shape(page)).zoom, 1.5625);
    await view(page).press('0');
    assert.deepEqual(await shape(page), fitted);
    await view(page).press('-');
    assert.equal((await shape(page)).zoom, 0.8);
    await button('0').click();
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp']) await view(page).press(key);
    assert.deepEqual(await shape(page), { x: fitted.x + 80, y: 48, zoom: 1 });
    for (const key of ['ArrowRight', 'ArrowDown']) await view(page).press(key);
    assert.deepEqual(await shape(page), { x: fitted.x + 40, y: 8, zoom: 1 });
    for (let count = 0; count < 8; count += 1) await button('1').click();
    assert.equal((await shape(page)).zoom, 4);
    for (let count = 0; count < 18; count += 1) await button('-1').click();
    assert.equal((await shape(page)).zoom, 0.1);
    await button('0').click();
    await view(page).hover();
    await page.mouse.wheel(0, -100);
    assert.equal((await shape(page)).zoom, 1);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => document.querySelector<HTMLElement>('.tk-embed--wireframe img')!.style.transform.endsWith('scale(1.1)'));
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => !document.querySelector<HTMLElement>('.tk-embed--wireframe img')!.style.transform.endsWith('scale(1.1)'));
    await page.keyboard.up('Control');
    assert.equal(Number((await shape(page)).zoom.toFixed(4)), 0.99);
    await button('0').click();
    const box = (await view(page).boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 50, box.y + 45);
    await page.mouse.up();
    await page.mouse.move(box.x + 100, box.y + 100);
    assert.deepEqual(await shape(page), { x: fitted.x + 30, y: 33, zoom: 1 });
    assert.deepEqual(problems, []);
  });

  test('a large, a tall and a small drawing are fitted; a resize fits again, but not one zoomed by hand', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // [width, height of the drawing], then the zoom and the height of the view that follow from the width of the view
    const cases = [
      [[2000, 1000], (width: number) => (width - 16) / 2000, (width: number) => Math.round((width - 16) / 2) + 16],
      [[400, 2000], () => 0.28, () => 576],
      [[100, 80], () => 1, () => 96],
    ] as const;
    for (const [[w, h], zoomOf, heightOf] of cases) {
      const { page, problems } = await open(HOME, async (p) => {
        await p.route(atPath('/wireframes/home.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>` }));
      });
      await page.locator('.tk-embed__view img[style]').waitFor();
      const width = () => view(page).evaluate((element) => element.clientWidth);
      const fitted = async () => {
        const now = await width();
        const found = await shape(page);
        const zoom = zoomOf(now);
        assert.deepEqual([found.x, found.y, found.zoom].map((value) => value.toFixed(2)), [(now - w * zoom) / 2, 8, zoom].map((value) => value.toFixed(2)), `${w} x ${h}`);
        assert.equal(await view(page).evaluate((element) => element.style.height), `${heightOf(now)}px`, `${w} x ${h}`);
      };
      const nextFrames = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await fitted();
      const first = await width();
      await page.setViewportSize({ width: 1000, height: 720 });
      await page.waitForFunction((old) => document.querySelector('.tk-embed--wireframe .tk-embed__view')!.clientWidth !== old, first);
      await nextFrames();
      await fitted();
      await page.locator('.tk-embed--wireframe [data-embed-zoom="1"]').click();
      const zoomed = await shape(page);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.waitForFunction((old) => document.querySelector('.tk-embed--wireframe .tk-embed__view')!.clientWidth === old, first);
      await nextFrames();
      assert.deepEqual(await shape(page), zoomed, `${w} x ${h}`);
      assert.deepEqual(problems, [], `${w} x ${h}`);
      await page.close();
    }
  });

  test('a canvas whose image is not there says so', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    rmSync(join(world.dir, 'ui/wireframes/home.svg'), { force: true });
    const { page, problems } = await open(HOME);
    await page.locator('.tk-embed__missing').waitFor();
    assert.equal(await page.locator('.tk-embed__missing').textContent(), 'This canvas cannot be found: it was renamed, moved or deleted.');
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /^status: 404 GET \/wireframes\/home\.svg\?v=\d+$/);
  });

  test('today: each refresh of a preview with a canvas adds listeners to the window (DT-120)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit', HOME, async (p) => {
      await withSvg(p);
      await pauseClock(p);
      await p.addInitScript(() => {
        const add = window.addEventListener.bind(window);
        window.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?]) => {
          if (type === 'pointermove' || type === 'pointerup') document.documentElement.dataset[type] = String(Number(document.documentElement.dataset[type] ?? 0) + 1);
          add(type, ...rest);
        };
      });
    });
    const counted = () => page.locator('html').evaluate((element) => [Number(element.dataset.pointermove), Number(element.dataset.pointerup)]);
    const [moves, ups] = await counted();
    const text = await source(page).inputValue();
    for (let refresh = 1; refresh <= 3; refresh += 1) {
      await source(page).fill(`${text}\n${'x'.repeat(refresh)}`);
      await page.clock.runFor(250);
      assert.deepEqual(await counted(), [moves! + refresh, ups! + refresh]);
    }
    assert.deepEqual(problems, []);
  });

  // -- insert a canvas

  const lists = [get('/__diagrams'), get('/__wireframes')];
  const chosen = (page: Page) => page.locator('[data-insert-option][aria-selected="true"]').getAttribute('data-insert-option');
  const shownOptions = (page: Page) => page.locator('[data-insert-option]:not([hidden])').evaluateAll((options) => options.map((option) => (option as HTMLElement).dataset.insertOption));
  async function openInsert(page: Page) {
    await page.locator('[data-doc-insert]').click();
    await page.locator('[data-insert-filter]').waitFor();
  }
  const ALL = ['diagram|backend/services', 'diagram|overview', 'wireframe|home', 'wireframe|mobile/sign-in', 'page|home', 'page|settings', 'page|orders', 'page|client/web/welcome'];

  test('the insert window lists the canvases by kind, filters as typed, and the arrows move the choice', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await inMode('edit');
    requests.length = 0;
    await openInsert(page);
    assert.deepEqual(sorted(requests), lists);
    assert.deepEqual(await page.locator('.tk-docs__pick-heading').allTextContents(), ['Diagrams', 'Wireframes', 'Pages of the design']);
    assert.deepEqual(await shownOptions(page), ALL);
    assert.equal(await chosen(page), 'diagram|backend/services');
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-insert-filter')), true);
    await page.keyboard.press('ArrowUp');
    assert.equal(await chosen(page), 'page|client/web/welcome');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    assert.equal(await chosen(page), 'diagram|overview');
    await page.keyboard.type('in MOB');
    assert.deepEqual(await shownOptions(page), ['wireframe|mobile/sign-in']);
    assert.equal(await chosen(page), 'wireframe|mobile/sign-in');
    assert.equal(await page.locator('.tk-docs__pick-group:not([hidden])').count(), 1);
    assert.equal(await page.locator('.tk-docs__pick-none').isHidden(), true);
    await page.locator('[data-insert-filter]').fill('nothing');
    assert.deepEqual(await shownOptions(page), []);
    assert.equal(await page.locator('.tk-docs__pick-none').textContent(), 'Nothing matches');
    assert.equal(await page.locator('.tk-docs__pick-none').isHidden(), false);
    await page.keyboard.press('Escape');
    await settled(page);
    assert.equal(await source(page).inputValue(), START_TEXT);
    assert.deepEqual(problems, []);
  });

  test('Enter or a double click inserts the line of the canvas at the caret of the field, with the state of a page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await source(page).fill('one');
    await select(page, 'one', true);
    await openInsert(page);
    await page.keyboard.type('services');
    await page.keyboard.press('Enter');
    const diagram = '![Diagram: Services](../../architecture/diagrams/backend/services.svg "dezaign:diagram/backend/services")\n';
    assert.equal(await source(page).inputValue(), `${diagram}one`);
    await source(page).fill('');
    await openInsert(page);
    await page.locator('[data-insert-state]').fill(' empty one ');
    await page.locator('[data-insert-option="page|orders"]').dblclick();
    assert.equal(await dialog(page).count(), 0);
    assert.equal(await source(page).inputValue(), '[Page: Orders](../../ui/pages/orders/index.html "dezaign:page/orders?state=empty%20one")\n');
    await source(page).fill('');
    await openInsert(page);
    await page.locator('[data-insert-option="wireframe|home"]').click();
    assert.equal(await chosen(page), 'wireframe|home');
    await accept(page).click();
    assert.match(await source(page).inputValue(), /^!\[Wireframe: Home[^\]]*\]\(\.\.\/\.\.\/ui\/wireframes\/home\.svg "dezaign:wireframe\/home"\)\n$/);
    assert.deepEqual(problems, []);
  });

  test('a canvas inserted in the visual editor is one block, followed by a paragraph', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await caretAtEnd(page, '.tk-docs__preview h2');
    await openInsert(page);
    await page.locator('[data-insert-option="diagram|overview"]').dblclick();
    await preview(page).locator('h2 + figure.tk-embed--diagram + p').waitFor();
    await unsaved(page).waitFor({ state: 'attached' });
    await pauseClock(page);
    await save(page).click();
    await toast(page, 'Saved in');
    assert.match(file(START), /## Next\n\n!\[Diagram: [^\]]*\]\(\.\.\/\.\.\/architecture\/diagrams\/overview\.svg "dezaign:diagram\/overview"\)\n\nSome/);
    assert.deepEqual(problems, []);
  });

  test('refused lists leave only the pages in the window; unreachable ones open none', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await refuse(page, '/__diagrams');
    await refuse(page, '/__wireframes');
    await openInsert(page);
    assert.deepEqual(await shownOptions(page), ALL.slice(4));
    assert.deepEqual(problems.toSorted(), ['status: 400 GET /__diagrams', 'status: 400 GET /__wireframes']);
    const lost = await inMode('edit', START, (p) => unreachable(p, '/__diagrams'));
    const thrown = lost.page.waitForEvent('pageerror');
    await lost.page.locator('[data-doc-insert]').click();
    await thrown;
    assert.equal(await dialog(lost.page).count(), 0);
    assert.deepEqual(await toastTexts(lost.page), []);
    assert.deepEqual(lost.problems, ['failed: GET /__diagrams net::ERR_FAILED', 'pageerror: Failed to fetch']);
  });
});
