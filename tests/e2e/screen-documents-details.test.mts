// The documents screen: what screen-documents does not pin (DT-19b-5). A test named `today: …` pins a known defect. The
// tests need Chrome or Edge (or DESIGN_BROWSER): helpers/browser.mts.
import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { MARKUP, TYPED, served } from './helpers/canvas-details.mts';
import { atPath, changeDesign, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, settled, toastMessages, useScreens } from './helpers/screens.mts';

const START = 'documents/guides/start.md';
/** A canvas of a size the tests know. */
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"></svg>';

describe('the details of the documents screen', () => {
  const world = useScreens(prepareDesign);
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  async function inMode(mode: 'visual' | 'edit', before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `/documents/?lang=en&doc=${START}`, before);
    await opened.page.locator('.tk-tool-shell__nav').waitFor();
    await opened.page.locator(`[data-doc-mode="${mode}"]`).click();
    await opened.page.locator('.tk-docs__preview').waitFor();
    return opened;
  }
  const source = (page: Page) => page.locator('.tk-docs__source');
  async function openInsert(page: Page) {
    await page.locator('[data-doc-insert]').click();
    await page.locator('[data-insert-filter]').waitFor();
  }
  const accept = (page: Page) => page.locator('.tk-dialog__actions .tk-button').last();

  test('today: a choice hidden by the filter stays chosen, and Insert inserts it (DT-193)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await source(page).fill('');
    await openInsert(page);
    await page.locator('[data-insert-option="diagram|overview"]').click();
    await page.locator('[data-insert-filter]').fill('nothing matches this');
    assert.equal(await page.locator('[data-insert-option]:not([hidden])').count(), 0);
    await accept(page).click();
    assert.match(await source(page).inputValue(), /^!\[Diagram: [^\]]*\]\(\.\.\/\.\.\/architecture\/diagrams\/overview\.svg "dezaign:diagram\/overview"\)\n$/);
    assert.deepEqual(problems, []);
  });

  test('the state typed is left out of a drawing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await source(page).fill('');
    await openInsert(page);
    await page.locator('[data-insert-state]').fill('empty');
    await page.locator('[data-insert-option="diagram|overview"]').dblclick();
    assert.match(await source(page).inputValue(), /"dezaign:diagram\/overview"\)\n$/);
    assert.deepEqual(problems, []);
  });

  test('with no canvas and no page, no window opens and it is said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const design = JSON.parse(readDesignFile(world, 'design.json')) as object;
    const { page, problems } = await inMode('edit', async (p) => {
      await p.route('**/design.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...design, pages: [] }) }));
      await refuse(p, '/__diagrams');
      await refuse(p, '/__wireframes');
    });
    await pauseClock(page);
    await page.locator('[data-doc-insert]').click();
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toastMessages(page), ['Nothing to insert yet: draw a diagram or a wireframe, or design a page.']);
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(problems.toSorted(), ['status: 400 GET /__diagrams', 'status: 400 GET /__wireframes']);
  });

  test('a paste in the Markdown field is left to the browser', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    const prevented = await source(page).evaluate((element) => {
      const data = new DataTransfer();
      data.setData('text/plain', 'x');
      return !element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    assert.equal(prevented, false);
    assert.deepEqual(problems, []);
  });

  test('the + stays where its menu opened while the menu is open, and does not show while reading', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const adder = page.locator('[data-doc-adder]');
    const at = () => adder.evaluate((element) => (element as HTMLElement).style.top);
    await page.locator('.tk-docs__preview h2').hover();
    await adder.click();
    const top = await at();
    await page.locator('.tk-docs__preview h1').dispatchEvent('mousemove');
    assert.equal(await at(), top);
    await page.keyboard.press('Escape');
    await page.locator('.tk-docs__preview h1').dispatchEvent('mousemove');
    assert.notEqual(await at(), top);
    await page.locator('[data-doc-mode="read"]').click();
    await page.locator('.tk-docs__read h2').hover();
    assert.equal(await adder.count(), 0);
    await settled(page);
    assert.deepEqual(problems, []);
  });

  test('the New item button of a folder proposes that folder', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await page.locator('[data-folder-new-item="features"]').dispatchEvent('click');
    assert.equal(await page.locator('[data-new-folder]').inputValue(), 'features');
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  // -- what the design writes, at each place it is shown (CR-147)

  test('the texts of a document are written as text in the list, the field, the inspector, the canvases and the windows', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const path = `documents/${MARKUP}/${MARKUP}.md`;
    const text = [`# ${MARKUP}`, `## ${MARKUP}`, `![${MARKUP}](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")`, `![${MARKUP}](../../ui/pages/home/index.html "dezaign:page/home")`, TYPED].join('\n\n');
    const { page, problems } = await openScreen(world, `/documents/?lang=en&doc=${encodeURIComponent(path)}`, async (p) => {
      await p.route(atPath('/__documents'), (route) => {
        const query = new URL(route.request().url()).searchParams;
        return route.fulfill({ json: query.has('path') ? { path, text } : [{ path, title: MARKUP, folder: '', updated: '2026-12-01' }] });
      });
      await p.route(atPath('/__folders'), (route) => route.fulfill({ json: [MARKUP] }));
      await served(p, '/__diagrams', [{ id: MARKUP, title: MARKUP }], {});
      await p.route(atPath('/architecture/diagrams/overview.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG }));
      await changeDesign(p, (design) => { design.pages.find((item) => item.id === 'home')!.title = MARKUP; });
    });
    await page.locator('.tk-docs__read .tk-embed').first().waitFor();
    const texts = (selector: string) => page.locator(selector).allTextContents();
    const made = () => page.locator('.tk-docs__side b, .tk-docs__main b, .tk-docs__inspector b, .tk-dialog b').count();
    assert.equal(await page.locator('.tk-docs__item').getAttribute('data-doc'), path);
    assert.deepEqual(await texts('.tk-docs__item-name'), [MARKUP]);
    assert.deepEqual(await texts('.tk-docs__inspector .tk-panel__heading'), [MARKUP]);
    assert.deepEqual(await texts('.tk-docs__path'), [`content/${path}`]);
    assert.deepEqual(await texts('.tk-docs__outline-item'), [MARKUP, MARKUP]);
    assert.equal(await page.locator('[data-doc-place]').inputValue(), `${MARKUP}/${MARKUP}.md`);
    assert.deepEqual(await texts('.tk-embed__title span'), [MARKUP, MARKUP]);
    assert.equal(await page.locator('.tk-embed__view img').getAttribute('alt'), MARKUP);
    assert.equal(await page.locator('.tk-embed__frame iframe').getAttribute('title'), MARKUP);
    await page.locator('[data-doc-mode="edit"]').click();
    assert.equal(await source(page).inputValue(), text);
    assert.equal(await made(), 0);
    await openInsert(page);
    const option = page.locator(`.tk-docs__pick-option`).first();
    assert.equal(await option.getAttribute('data-insert-option'), `diagram|${MARKUP}`);
    assert.equal(await option.getAttribute('data-name'), `${MARKUP} ${MARKUP}`.toLowerCase());
    assert.equal(await option.locator('.tk-docs__pick-name').textContent(), MARKUP);
    assert.equal(await option.locator('.tk-docs__pick-id').textContent(), MARKUP);
    assert.ok((await texts('.tk-docs__pick-name')).filter((name) => name === MARKUP).length >= 2, 'the diagram and the page');
    assert.equal(await made(), 0);
    await page.keyboard.press('Escape');
    await page.locator('[data-doc-new]').click();
    assert.equal(await page.locator('[data-new-folder]').inputValue(), MARKUP);
    assert.deepEqual(await page.locator('#tk-docs-folders option').evaluateAll((options) => options.map((item) => (item as HTMLOptionElement).value)), [MARKUP]);
    assert.equal(await made(), 0);
    await page.keyboard.press('Escape');
    await page.locator('[data-doc-delete]').click();
    assert.equal(await page.locator('.tk-dialog__body').textContent(), `content/${path} is deleted. This cannot be undone here (git keeps the last committed version).`);
    assert.equal(await made(), 0);
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  test('today: the inspector writes the name of a canvas escaped twice (DT-197)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), `![${MARKUP}](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n`);
    const { page, problems } = await openScreen(world, `/documents/?lang=en&doc=${START}`, (p) => p.route(atPath('/architecture/diagrams/overview.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG })));
    await page.locator('.tk-embed').waitFor();
    assert.equal(await page.locator('.tk-docs__embed-link span').textContent(), `&lt;b title=&quot;x&quot;&gt;&amp;'`);
    assert.equal(await page.locator('.tk-embed__title span').textContent(), MARKUP);
    assert.deepEqual(problems, []);
  });

  // -- what is drawn

  test('the Save button stays while reading when changes remain, and only the visual editor alone is centred', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    const alone = () => page.locator('.tk-docs__visual-host--alone').count();
    assert.equal(await alone(), 0);
    await page.locator('[data-doc-mode="visual"]').click();
    assert.equal(await alone(), 1);
    await page.locator('[data-doc-mode="read"]').click();
    assert.equal(await page.locator('[data-doc-save]').count(), 0);
    await page.locator('[data-doc-mode="edit"]').click();
    await source(page).fill('# Changed\n');
    await page.locator('[data-doc-mode="read"]').click();
    assert.equal(await page.locator('[data-doc-save]').count(), 1);
    assert.equal(await page.locator('[data-doc-save]').isDisabled(), false);
    assert.deepEqual(problems, []);
  });

  test('a single heading gets no outline, and a level past four is drawn as the fourth', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    const outline = page.locator('.tk-docs__outline');
    assert.equal(await outline.count(), 1);
    await source(page).fill('# Only\n');
    await outline.waitFor({ state: 'detached' });
    await source(page).fill('# One\n\n### Three\n\n##### Five\n');
    await outline.waitFor();
    assert.deepEqual(await page.locator('.tk-docs__outline-item').evaluateAll((items) => items.map((item) => item.classList[1])), ['tk-docs__outline-item--h1', 'tk-docs__outline-item--h3', 'tk-docs__outline-item--h4']);
    assert.deepEqual(problems, []);
  });

  test('a canvas with no name is called by its kind and its id', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), '![](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n\n![](../../ui/pages/home/index.html "dezaign:page/home")\n');
    const { page, problems } = await openScreen(world, `/documents/?lang=en&doc=${START}`, (p) => p.route(atPath('/architecture/diagrams/overview.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG })));
    await page.locator('.tk-embed__frame iframe').waitFor();
    assert.deepEqual(await page.locator('.tk-docs__embed-link span').allTextContents(), ['diagram overview', 'page home']);
    assert.deepEqual(await page.locator('.tk-embed__title span').allTextContents(), ['diagram overview', 'page home']);
    assert.equal(await page.locator('.tk-embed__view img').getAttribute('alt'), 'overview');
    assert.equal(await page.locator('.tk-embed__frame iframe').getAttribute('title'), 'home');
    assert.deepEqual(problems, []);
  });

  test('a page shown is in the language of the design when the browser keeps none', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), '![Home](../../ui/pages/home/index.html "dezaign:page/home")\n');
    const { page, problems } = await openScreen(world, `/documents/?doc=${START}`, (p) => changeDesign(p, (design) => { design.defaultLanguage = 'fr'; }));
    const frame = page.locator('.tk-embed__frame iframe');
    await frame.waitFor();
    assert.equal(new URL((await frame.getAttribute('src'))!, page.url()).searchParams.get('lang'), 'fr');
    assert.deepEqual(problems, []);
  });

  test('the new document window offers the folders of the list', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await page.locator('[data-doc-new]').click();
    assert.deepEqual(await page.locator('#tk-docs-folders option').evaluateAll((options) => options.map((item) => (item as HTMLOptionElement).value)), ['features', 'guides']);
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  // -- typing

  test('the Markdown field that has the focus is not rewritten by what the visual editor gives', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await pauseClock(page);
    const before = await source(page).inputValue();
    await page.locator('.tk-docs__preview h1').evaluate((heading) => {
      heading.textContent = 'Typed';
      heading.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await source(page).focus();
    await page.clock.runFor(200);
    assert.equal(await page.locator('.tk-docs__state').count(), 1);
    assert.equal(await source(page).inputValue(), before);
    assert.deepEqual(problems, []);
  });

  test('reading before the preview follows what was typed breaks nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await pauseClock(page);
    await source(page).fill('# Typed\n');
    await page.locator('[data-doc-mode="read"]').click();
    await page.clock.runFor(250);
    assert.equal(await page.locator('.tk-docs__read h1').textContent(), 'Typed');
    assert.deepEqual(problems, []);
  });

  // -- the toolbar, the links and the keys

  test('a press on a format button is kept from the browser, a press on a mode button is not', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const prevented = (selector: string) => page.locator(selector).evaluate((element) => !element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })));
    assert.equal(await prevented('[data-format="bold"]'), true);
    assert.equal(await prevented('[data-doc-mode="edit"]'), false);
    assert.deepEqual(problems, []);
  });

  test('a change of a task box is kept in its markup', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const box = page.locator('.tk-docs__preview input[type="checkbox"]').first();
    const checked = () => box.evaluate((element) => element.hasAttribute('checked'));
    assert.equal(await checked(), false);
    await box.evaluate((element) => {
      (element as HTMLInputElement).checked = true;
      element.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await checked(), true);
    assert.deepEqual(problems, []);
  });

  test('in the visual editor a link is followed with ⌘ as with Ctrl, not by a plain click', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    const link = page.locator('.tk-docs__preview a', { hasText: 'home feature' });
    const open = () => page.locator('.tk-docs__item[aria-current="true"]').getAttribute('data-doc');
    await link.click();
    await settled(page);
    assert.equal(await open(), START);
    await link.click({ modifiers: ['Meta'] });
    await page.locator('.tk-docs__item[aria-current="true"][data-doc="documents/features/home.md"]').waitFor();
    assert.deepEqual(problems, []);
  });

  test('⌘ does what Ctrl does: B in the Markdown, K for a link, S to save', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    await source(page).fill('word');
    await source(page).selectText();
    await page.keyboard.press('Meta+b');
    assert.equal(await source(page).inputValue(), '**word**');
    await source(page).fill('word');
    await source(page).selectText();
    await page.keyboard.press('Meta+i');
    assert.equal(await source(page).inputValue(), '*word*');
    await page.locator('.tk-docs__preview').click();
    await page.keyboard.press('Meta+k');
    await page.locator('.tk-dialog [data-dialog-field]').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Meta+s');
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(readDesignFile(world, START), '*word*\n');
    assert.deepEqual(problems, []);
  });

  // -- the canvas shown

  const placeOf = async (image: Locator) => {
    const found = /translate\((\S+)px, (\S+)px\) scale\((\S+)\)/.exec(await image.evaluate((element) => (element as HTMLElement).style.transform))!;
    return { x: Number(found[1]), y: Number(found[2]), zoom: Number(found[3]) };
  };
  const near = (seen: object, expected: object) => Object.entries(expected).forEach(([name, value]) => {
    const got = (seen as Record<string, number>)[name]!;
    assert.ok(Math.abs(got - (value as number)) < 0.01, `${name}: ${got}, expected ${value}`);
  });
  async function shownCanvas() {
    writeFileSync(join(world.dir, START), '![One](../../architecture/diagrams/overview.svg "dezaign:diagram/overview")\n');
    const { page, problems } = await openScreen(world, `/documents/?lang=en&doc=${START}`, (p) => p.route(atPath('/architecture/diagrams/overview.svg'), (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG })));
    const view = page.locator('.tk-embed__view');
    const image = view.locator('img');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('.tk-embed__view img')?.style.transform);
    await view.scrollIntoViewIfNeeded();
    return { page, problems, view, image };
  }

  test('a canvas is zoomed around the centre by its button, around the pointer by the wheel with Ctrl or ⌘', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems, view, image } = await shownCanvas();
    const [width, height] = await view.evaluate((element) => [element.clientWidth, element.clientHeight]);
    const fitted = { x: (width! - 400) / 2, y: 8, zoom: 1 };
    near(await placeOf(image), fitted);
    await page.locator('[data-embed-zoom="1"]').click();
    const [cx, cy] = [width! / 2, height! / 2];
    let expected = { x: cx - (cx - fitted.x) * 1.25, y: cy - (cy - fitted.y) * 1.25, zoom: 1.25 };
    near(await placeOf(image), expected);
    const wheel = (keys: object) => view.evaluate((element, more) => {
      const box = element.getBoundingClientRect();
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, clientX: Math.round(box.left) + 100, clientY: Math.round(box.top) + 50, ...more });
      element.dispatchEvent(event);
      return { px: event.clientX - box.left, py: event.clientY - box.top, prevented: event.defaultPrevented };
    }, keys);
    assert.equal((await wheel({})).prevented, false);
    near(await placeOf(image), expected);
    for (const keys of [{ ctrlKey: true }, { metaKey: true }]) {
      const { px, py, prevented } = await wheel(keys);
      assert.equal(prevented, true);
      expected = { x: px - (px - expected.x) * 1.1, y: py - (py - expected.y) * 1.1, zoom: expected.zoom * 1.1 };
      near(await placeOf(image), expected);
    }
    assert.deepEqual(problems, []);
  });

  test('a canvas follows each move of a drag until the pointer is released', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems, view, image } = await shownCanvas();
    const start = await placeOf(image);
    const box = (await view.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const dragging = () => view.evaluate((element) => element.classList.contains('tk-embed__view--dragging'));
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.equal(await dragging(), true);
    await page.mouse.move(x + 30, y + 20);
    near(await placeOf(image), { x: start.x + 30, y: start.y + 20 });
    await page.mouse.move(x + 50, y + 45);
    await page.mouse.up();
    assert.equal(await dragging(), false);
    await page.mouse.move(x + 90, y + 90);
    near(await placeOf(image), { x: start.x + 50, y: start.y + 45 });
    assert.deepEqual(problems, []);
  });

  test('today: a pointer cancelled does not end the drag of a canvas (DT-183)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems, view, image } = await shownCanvas();
    const start = await placeOf(image);
    const box = (await view.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await view.dispatchEvent('pointercancel', { bubbles: true, pointerId: 1 });
    await page.mouse.move(x + 30, y + 20);
    near(await placeOf(image), { x: start.x + 30, y: start.y + 20 });
    assert.equal(await view.evaluate((element) => element.classList.contains('tk-embed__view--dragging')), true);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  // -- the visual editor

  const addAfter = async (page: Page, block: string, name: string) => {
    await page.locator(block).hover();
    // a scroll closes the menu, and its event comes a frame after the scroll of the hover
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await page.locator('[data-doc-adder]').click();
    await page.locator(`[data-doc-add="${name}"]`).click();
  };

  test('a paragraph that holds only an image stays when a block is added after it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), '![x](/lib/favicon.svg)\n');
    const { page, problems } = await inMode('visual');
    // the image still loading moves the page under the menu
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('.tk-docs__preview p img')?.complete);
    await addAfter(page, '.tk-docs__preview p', 'h2');
    await page.locator('.tk-docs__state').waitFor();
    await page.locator('[data-doc-save]').click();
    await page.locator('.tk-toast--success').waitFor();
    assert.equal(readDesignFile(world, START), '![x](/lib/favicon.svg)\n\n## Section\n');
    assert.deepEqual(problems, []);
  });

  test('the text of a new task is selected after its box', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await addAfter(page, '.tk-docs__preview h1', 'task');
    assert.equal(await page.evaluate(() => getSelection()!.toString()), ' text');
    await page.keyboard.type('done');
    assert.equal(await page.locator('.tk-docs__preview h1 + ul input[type="checkbox"]').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('the menu of the + is above it when there is no room below', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual');
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.locator('.tk-docs__preview > :last-child').hover();
    await page.locator('[data-doc-adder]').click();
    const [menu, adder] = [(await page.locator('.tk-docs__adder-menu').boundingBox())!, (await page.locator('[data-doc-adder]').boundingBox())!];
    assert.ok(menu.y + menu.height <= adder.y, `menu ${menu.y} + ${menu.height}, + at ${adder.y}`);
    assert.deepEqual(problems, []);
  });

  test('a canvas added from the + of a block that left the page goes after the block of the caret', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('visual', async (p) => { await p.route('**/architecture/diagrams/**.svg*', (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG })); });
    await page.locator('.tk-docs__preview h1').click();
    await page.locator('.tk-docs__preview h2').hover();
    await page.locator('[data-doc-adder]').click();
    await page.locator('.tk-docs__preview h2').evaluate((element) => element.remove());
    await page.locator('[data-doc-add="canvas"]').click();
    await page.locator('[data-insert-filter]').waitFor();
    await accept(page).click();
    await page.locator('.tk-docs__preview .tk-embed').waitFor();
    assert.equal(await page.locator('.tk-docs__preview h1 + .tk-embed, .tk-docs__preview h1 + p > .tk-embed').count(), 1);
    assert.deepEqual(problems, []);
  });

  test('a drag begun in the Markdown field is left to the browser where it is dropped', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    const prevented = (begun: boolean) => page.evaluate((own) => {
      const data = new DataTransfer();
      data.setData('text/plain', 'x');
      const event = (type: string) => new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
      if (own) document.querySelector('.tk-docs__source')!.dispatchEvent(event('dragstart'));
      const drop = event('drop');
      document.querySelector('.tk-docs__preview h1')!.dispatchEvent(drop);
      return drop.defaultPrevented;
    }, begun);
    assert.equal(await prevented(true), false);
    assert.equal(await prevented(false), true);
    assert.deepEqual(problems, []);
  });

  // -- the address, and what is brought into view

  test('opening a document takes the id and the diagram out of the address', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/documents/?lang=en&id=x&diagram=y');
    await page.locator('.tk-docs__item[aria-current="true"]').waitFor();
    await page.evaluate(() => history.replaceState(null, '', '?lang=en&id=x&diagram=y'));
    await page.locator(`.tk-docs__item[data-doc="${START}"]`).click();
    await page.locator(`.tk-docs__item[aria-current="true"][data-doc="${START}"]`).waitFor();
    assert.equal(new URL(page.url()).search, `?lang=en&doc=${encodeURIComponent(START)}`);
    assert.deepEqual(problems, []);
  });

  test('the choice the arrows take out of sight is brought into the list', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const diagrams = Array.from({ length: 30 }, (_, index) => ({ id: `d${index}`, title: `Diagram ${index}` }));
    const { page, problems } = await inMode('edit', async (p) => { await served(p, '/__diagrams', diagrams, {}); });
    await openInsert(page);
    const last = page.locator('[data-insert-option]').last();
    const inList = () => last.evaluate((option) => {
      const [box, list] = [option.getBoundingClientRect(), option.closest('.tk-docs__pick-list')!.getBoundingClientRect()];
      return box.top >= list.top - 1 && box.bottom <= list.bottom + 1;
    });
    assert.equal(await inList(), false);
    await page.locator('[data-insert-filter]').press('ArrowUp');
    assert.equal(await last.getAttribute('aria-selected'), 'true');
    assert.equal(await inList(), true);
    await page.keyboard.press('Escape');
    assert.deepEqual(problems, []);
  });

  /** The caret at the end of an element of the visual editor. */
  const caretAtEnd = (page: Page, selector: string) => page.locator(selector).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    element.closest<HTMLElement>('[contenteditable="true"]')!.focus({ preventScroll: true });
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });

  test('a block added below what is seen is brought into view', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    writeFileSync(join(world.dir, START), Array.from({ length: 40 }, (_, index) => `Paragraph ${index}\n`).join('\n'));
    const { page, problems } = await inMode('visual');
    const seen = (selector: string) => page.locator(selector).evaluate((element) => {
      const box = element.getBoundingClientRect();
      const host = element.closest('.tk-docs__visual-host')!.getBoundingClientRect();
      return box.top >= Math.max(0, host.top) - 1 && box.bottom <= Math.min(innerHeight, host.bottom) + 1;
    });
    const last = '.tk-docs__preview > p:nth-child(35)';
    assert.equal(await seen(last), false);
    // the caret put there by script scrolls nothing; the toolbar then adds the block after it
    await caretAtEnd(page, last);
    await page.locator('[data-format="table"]').click();
    const added = '.tk-docs__preview > p:nth-child(35) + .tk-md-table';
    assert.equal(await seen(added), true);
    assert.deepEqual(problems, []);
  });

  test('the old addresses give the objects of their modules, under the names they had (CR-143)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await inMode('edit');
    const found = await page.evaluate(() => Promise.all([['documents-panel', 'documents-panel'], ['markdown-dom', 'markdown-dom']].map(async ([address, module]) => {
      const [old, moved] = await Promise.all([import(`/lib/${address}.js`), import(`/lib/details/screens/documents/${module}.js`)]);
      return [address, Object.keys(old), Object.keys(old).every((name) => old[name] === moved[name])];
    })));
    assert.deepEqual(found, [['documents-panel', ['startDocuments'], true], ['markdown-dom', ['htmlToMarkdown'], true]]);
    assert.deepEqual(problems, []);
  });
});
