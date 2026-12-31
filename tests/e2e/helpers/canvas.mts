// What the two canvases (/wireframes/, /architecture/) do alike today (DT-19b, P0, list C of the plan): the same tests run
// on both, each with its Canvas. The differences the refactor keeps are values or branches of the Canvas, so that each one
// is pinned on both screens. Each file calls canvasTests(world, canvas) inside its describe.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import { skipWithoutBrowser } from './browser.mts';
import { atPath, get, holdAnswer, openScreen, pauseClock, readDesignFile, refuse, resetDesign, sent, settled as quiet, toastMessages, unreachable, unreadable, writes, type DataRequest, type ScreenWorld } from './screens.mts';

export type Box = [x: number, y: number, w: number, h: number];
export interface Canvas {
  screen: 'wireframes' | 'architecture';
  css: 'tk-wireframes' | 'tk-arch';
  api: '/__wireframes' | '/__diagrams';
  /** the query parameter naming the open drawing, and the key of a saved body */
  param: 'id' | 'diagram';
  key: 'wireframe' | 'diagram';
  /** the drawing the tests work on, its title, and the one opened after it is deleted */
  id: string;
  title: string;
  other: string;
  otherTitle: string;
  size: [width: number, height: number];
  /** the element the tests work on: its id and place, the attribute and class that name an element on the board */
  item: string;
  box: Box;
  attr: 'data-id' | 'data-node';
  group: '__element' | '__node';
  /** an element's id that the screen did not give */
  newIds: [string, string];
  /** a key that picks a tool; picks a drawing tool; an empty place of the board; the field focused after a drawing */
  toolKey: string;
  pickBox: (page: Page) => Promise<void>;
  free: [number, number];
  textField: string;
  titleField: string;
  deleteButton: string;
  /** the differences kept (plan, section 2.8) */
  fitLimit: string;
  duplicateOffset: number;
  smallest: number;
  usual: [number, number];
  words: { saved: string; deleted: string; deleteHeading: string; leaveBody: string; folder: string; none: string };
  /** the data requests of the screen's first drawing of `id` */
  firstReads: string[];
  /** the body of a new drawing's PUT */
  blank: (id: string, title: string) => object;
  /** the file of a drawing, in the design */
  file: (id: string) => string;
  /** a drawing of the smallest size the screen keeps */
  tiny: (id: string) => object;
}

/** The drawing as its file has it. */
export const readDrawing = (world: ScreenWorld, canvas: Canvas, id: string = canvas.id) => JSON.parse(readDesignFile(world, canvas.file(id))) as Record<string, unknown>;

// The markup of a part of the screen, one line per element (tag, classes, the attributes that say something, its own
// text), without styles, sizes nor coordinates. The inside of an icon or of a drawn element is left out.
export function outline(page: Page, selector: string): Promise<string> {
  return page.locator(selector).evaluate((root) => {
    const kept = /^(data-|aria-)|^(title|href|type|role|placeholder|list|rows|step|target|rel|disabled|checked|hidden|draggable|open|id)$/;
    const lines: string[] = [];
    const walk = (element: Element, depth: number) => {
      const tag = element.tagName.toLowerCase();
      const classes = [...element.classList].map((name) => `.${name}`).join('');
      const attributes = [...element.attributes].filter(({ name }) => kept.test(name)).map(({ name, value }) => ` ${name}=${JSON.stringify(value)}`).join('');
      const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement ? ` value=${JSON.stringify(element.value)}` : '';
      // the zoom follows the size of the window's fonts
      const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent!.trim()).filter(Boolean).join(' ').replace(/^\d+%$/, 'N%');
      // the rules of the drawing's style sheet are tested with lib/core
      const said = tag === 'style' ? '' : text;
      lines.push(`${'  '.repeat(depth)}${tag}${classes}${attributes}${field}${said && !(element instanceof HTMLTextAreaElement) ? ` ${JSON.stringify(said)}` : ''}`);
      const closed = (tag === 'svg' && !/__board/.test(classes)) || /__(element|node|mark|link)(\.|$)/.test(classes) || tag === 'defs' || tag === 'style';
      if (!closed) for (const child of element.children) walk(child, depth + 1);
    };
    walk(root, 0);
    return lines.join('\n');
  });
}

export function canvasTools(world: ScreenWorld, canvas: Pick<Canvas, 'screen' | 'css' | 'api' | 'param' | 'id' | 'item' | 'attr' | 'group'>) {
  const query = (id: string) => `?${canvas.param}=${encodeURIComponent(id)}`;
  const folders = `/__folders?area=${canvas.screen === 'wireframes' ? 'wireframes' : 'diagrams'}&space=`;
  const one = (id: string) => `${canvas.api}?id=${encodeURIComponent(id)}`;

  /** Opens the screen on a drawing, waits for it, then forgets the requests of the loading. */
  async function open(id: string = canvas.id, before?: (page: Page) => Promise<void>) {
    const opened = await openScreen(world, `/${canvas.screen}/${query(id)}`, before);
    await board(opened.page).waitFor();
    await quiet(opened.page);
    opened.requests.length = 0;
    return opened;
  }
  const board = (page: Page) => page.locator(`.${canvas.css}__board`);
  const element = (page: Page, id: string = canvas.item) => page.locator(`.${canvas.css}${canvas.group}[${canvas.attr}="${id}"] .${canvas.css}__hit`);
  const ids = (page: Page) => page.locator(`.${canvas.css}${canvas.group}`).evaluateAll((groups, attr) => groups.map((group) => group.getAttribute(attr)!), canvas.attr);
  const boxOf = async (locator: Locator): Promise<Box> => locator.evaluate((rect) => ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name))) as [number, number, number, number]);
  const placeOf = (page: Page, id?: string) => boxOf(element(page, id));
  const selection = async (page: Page): Promise<Box | null> => ((await page.locator(`.${canvas.css}__selection`).count()) ? boxOf(page.locator(`.${canvas.css}__selection`)) : null);
  /** The place in the window of a point given in board units, once the board has been fitted to its area again. */
  async function at(page: Page, x: number, y: number) {
    const [left, top, zoom] = await page.evaluate((selector) => new Promise<number[]>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const svg = document.querySelector<SVGSVGElement>(selector)!;
      const rect = svg.getBoundingClientRect();
      done([rect.x, rect.y, rect.width / svg.viewBox.baseVal.width]);
    }))), `.${canvas.css}__board`) as [number, number, number];
    return [left + x * zoom, top + y * zoom] as const;
  }
  async function drag(page: Page, from: [number, number], to: [number, number]) {
    const start = await at(page, ...from);
    const end = await at(page, ...to);
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end);
    await page.mouse.up();
  }
  const centre = ([x, y, w, h]: Box): [number, number] => [x + w / 2, y + h / 2];
  /** A click on the element: it is selected, nothing changes. */
  async function select(page: Page, id: string = canvas.item) {
    const [x, y] = centre(await placeOf(page, id));
    await page.mouse.click(...(await at(page, x, y)));
  }
  const press = async (page: Page, key: string, times = 1) => {
    for (let n = 0; n < times; n += 1) await page.keyboard.press(key);
  };
  const unsaved = async (page: Page) => (await page.locator(`.${canvas.css}__state`).count()) === 1;
  const zoom = (page: Page) => page.locator(`.${canvas.css}__zoom`).textContent();
  const heading = (page: Page) => page.locator('.tk-dialog__heading').textContent();
  const answer = (page: Page, name: 'Cancel' | 'Leave' | 'Delete' | 'Create') => page.locator('.tk-dialog__actions button', { hasText: name }).click();
  const param = (page: Page) => new URL(page.url()).searchParams.get(canvas.param);
  const listed = (page: Page) => page.locator(`.${canvas.css}__side [data-open]`).evaluateAll((links) => links.map((link) => link.getAttribute('data-open')!));
  const disabled = (page: Page, name: 'save' | 'undo' | 'redo') => page.locator(`[data-${name}]`).isDisabled();
  /** Whether leaving the page would be asked about. */
  const guarded = (page: Page) => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  async function create(page: Page, title: string, folder?: string) {
    await page.locator('[data-new]').first().click();
    await page.locator('[data-ask-title]').fill(title);
    if (folder !== undefined) await page.locator('[data-ask-folder]').fill(folder);
    await answer(page, 'Create');
  }
  async function move(page: Page, to: string) {
    await page.locator('[data-place]').fill(to);
    await page.locator('[data-move]').click();
  }
  async function remove(page: Page) {
    await page.locator('[data-delete]').click();
    await answer(page, 'Delete');
  }
  /** Writes a file of the design (put back after each test). */
  function write(path: string, content: object) {
    const file = join(world.dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(content));
  }
  /** The requests once the screen has settled. */
  async function settled(page: Page, requests: DataRequest[]) {
    await quiet(page);
    return requests;
  }
  return { query, folders, one, open, board, element, ids, boxOf, placeOf, selection, at, drag, centre, select, press, unsaved, zoom, toasts: toastMessages, heading, answer, param, listed, disabled, guarded, create, move, remove, write, settled };
}

export function canvasTests(world: ScreenWorld, canvas: Canvas) {
  const tools = canvasTools(world, canvas);
  const { query, folders, one, open, board, ids, placeOf, selection, at, drag, centre, select, press, unsaved, zoom, toasts, heading, answer, param, listed, disabled, guarded, create, move, remove, write, settled } = tools;
  const [x, y, w, h] = canvas.box;
  const [width, height] = canvas.size;
  const [free, newId] = [canvas.free, canvas.newIds[0]];
  const listPath = canvas.api;
  const items = (page: Page) => ids(page).then((all) => all.toSorted());
  const read = () => readDrawing(world, canvas);
  const area = canvas.screen === 'wireframes' ? 'wireframes' : 'diagrams';
  const pressedTool = (page: Page) => page.locator('button[data-tool][aria-pressed="true"]').getAttribute('data-tool');
  const side = `.${canvas.css}__side`;
  const movedId = canvas.id.split('/').at(-1)!;
  /** A tool of the head of the drawing's folder, shown under the pointer. */
  const useTool = async (page: Page, tool: 'rename' | 'new-item') => {
    await page.locator(`${side} .tk-folder__head[data-drop="${canvas.words.folder}"]`).hover();
    await page.locator(`${side} [data-folder-${tool}="${canvas.words.folder}"]`).click();
  };
  /** Drags the drawing from its folder to the root (the space beside the list of the root). */
  const dragToRoot = (page: Page) => page.locator(`${side} [data-folder-item="${canvas.id}"]`).dragTo(page.locator(`${side} .tk-folders > .${canvas.css}__list`), { timeout: 5000 });

  // after the helper's own: the pages are closed
  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  test('the data requests of the first drawing, what is shown, and nothing to save', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/${query(canvas.id)}`);
    await board(page).waitFor();
    await settled(page, requests);
    assert.deepEqual(requests, canvas.firstReads.map(get));
    assert.equal(await page.title(), `${canvas.title} · ${canvas.screen === 'wireframes' ? 'Wireframes' : 'Architecture'}`);
    assert.equal(await page.locator(`[data-open="${canvas.id}"]`).getAttribute('aria-current'), 'true');
    assert.equal(await unsaved(page), false);
    assert.deepEqual([await disabled(page, 'save'), await disabled(page, 'undo'), await disabled(page, 'redo')], [true, true, true]);
    assert.equal(await guarded(page), false);
    requests.length = 0;
    await press(page, 'Control+s');
    assert.deepEqual(await settled(page, requests), []);
    assert.deepEqual(problems, []);
  });

  test('a drag draws an element snapped to the grid, selected, its text field focused, the tool back to Select', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await canvas.pickBox(page);
    await drag(page, [free[0] + 3, free[1] - 2], [free[0] + 99, free[1] + 50]);
    assert.deepEqual(await placeOf(page, newId), [free[0], free[1], 96, 48]);
    assert.deepEqual(await selection(page), [free[0], free[1], 96, 48]);
    assert.equal(await page.locator(`.${canvas.css}__inspector ${canvas.textField}`).evaluate((field) => field === document.activeElement), true);
    assert.equal(await page.locator('button[data-tool="select"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual([await unsaved(page), await disabled(page, 'save'), await disabled(page, 'undo'), await guarded(page)], [true, false, false, true]);
    // the screen is drawn again as a whole, its side list included
    assert.deepEqual(await settled(page, requests), [get(folders)]);
    assert.deepEqual(problems, []);
  });

  test('a click with a drawing tool gives the usual size', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await canvas.pickBox(page);
    await page.mouse.click(...(await at(page, ...free)));
    assert.deepEqual(await placeOf(page, newId), [Math.min(free[0], width - canvas.usual[0]), Math.min(free[1], height - canvas.usual[1]), ...canvas.usual]);
    assert.deepEqual(problems, []);
  });

  test('difference: the smallest drawn side', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await canvas.pickBox(page);
    await drag(page, free, [free[0] + 40, free[1]]);
    assert.deepEqual(await placeOf(page, newId), [free[0], free[1], 40, canvas.smallest]);
    assert.deepEqual(problems, []);
  });

  test('a move follows the pointer on the grid and stops at the edges of the board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await drag(page, centre(canvas.box), [centre(canvas.box)[0] + 17, centre(canvas.box)[1] + 30]);
    assert.deepEqual(await placeOf(page), [x + 16, y + 32, w, h]);
    assert.deepEqual([await unsaved(page), await disabled(page, 'undo')], [true, false]);
    const main = (await page.locator('.tk-tool-shell__main').boundingBox())!;
    for (const [corner, expected] of [[[main.x + 5, main.y + 5], [0, 0, w, h]], [[main.x + main.width - 5, main.y + main.height - 5], [width - w, height - h, w, h]]] as const) {
      const [cx, cy] = centre(await placeOf(page));
      await page.mouse.move(...(await at(page, cx, cy)));
      await page.mouse.down();
      await page.mouse.move(corner[0], corner[1]);
      await page.mouse.up();
      assert.deepEqual(await placeOf(page), expected);
    }
    assert.deepEqual(problems, []);
  });

  test('the four handles resize, down to one grid step and up to the board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    assert.deepEqual(await page.locator('[data-handle]').evaluateAll((handles) => handles.map((handle) => handle.getAttribute('data-handle'))), ['nw', 'ne', 'sw', 'se']);
    const [right, bottom] = [x + w, y + h];
    await drag(page, [right, bottom], [right + 64, bottom + 56]);
    assert.deepEqual(await placeOf(page), [x, y, w + 64, h + 56]);
    await drag(page, [x, y], [x - 16, y - 8]);
    assert.deepEqual(await placeOf(page), [x - 16, y - 8, w + 80, h + 64]);
    await drag(page, [x + w + 64, y - 8], [x + w + 40, y + 16]);
    assert.deepEqual(await placeOf(page), [x - 16, y + 16, w + 56, h + 40]);
    await drag(page, [x - 16, y + h + 56], [x + 8, y + h + 32]);
    assert.deepEqual(await placeOf(page), [x + 8, y + 16, w + 32, h + 16]);
    // past the board: the edges of the board are the limit
    const main = (await page.locator('.tk-tool-shell__main').boundingBox())!;
    for (const [handle, corner] of [['se', [main.x + main.width - 5, main.y + main.height - 5]], ['nw', [main.x + 5, main.y + 5]]] as const) {
      const [left, top, wide, high] = await placeOf(page);
      await page.mouse.move(...(await at(page, handle === 'se' ? left + wide : left, handle === 'se' ? top + high : top)));
      await page.mouse.down();
      await page.mouse.move(corner[0], corner[1]);
      await page.mouse.up();
      assert.deepEqual(await placeOf(page), handle === 'se' ? [x + 8, y + 16, width - x - 8, height - y - 16] : [0, 0, width, height]);
    }
    await page.locator('[data-undo]').click();
    await page.locator('[data-undo]').click();
    // past the opposite corner: one grid step is left
    await drag(page, [x + 8, y + 16], [x + w + 120, y + h + 120]);
    assert.deepEqual(await placeOf(page), [x + w + 32, y + h + 24, 8, 8]);
    assert.deepEqual(problems, []);
  });

  test('the arrows nudge by one, by 8 with Shift, and not past the board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await press(page, 'ArrowDown');
    assert.deepEqual(await placeOf(page), [x + 1, y + 1, w, h]);
    await press(page, 'Shift+ArrowLeft');
    await press(page, 'Shift+ArrowUp');
    assert.deepEqual(await placeOf(page), [x - 7, y - 7, w, h]);
    await press(page, 'Shift+ArrowLeft', Math.ceil(x / 8) + 1);
    assert.deepEqual(await placeOf(page), [0, y - 7, w, h]);
    assert.deepEqual(problems, []);
  });

  test('undo and redo, by the keys and the buttons; a new change empties the redo', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await press(page, 'ArrowDown');
    await press(page, 'Control+z');
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.deepEqual(await selection(page), [x + 1, y, w, h]);
    await press(page, 'Control+y');
    assert.deepEqual(await placeOf(page), [x + 1, y + 1, w, h]);
    await page.locator('[data-undo]').click();
    await page.locator('[data-undo]').click();
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.deepEqual([await disabled(page, 'undo'), await disabled(page, 'redo'), await unsaved(page)], [true, false, false]);
    await page.locator('[data-redo]').click();
    await press(page, 'Control+Shift+z');
    assert.deepEqual(await placeOf(page), [x + 1, y + 1, w, h]);
    await press(page, 'Control+z');
    await press(page, 'ArrowLeft');
    assert.equal(await disabled(page, 'redo'), true);
    // undoing the drawing of the selected element leaves nothing selected
    await canvas.pickBox(page);
    await drag(page, free, [free[0] + 80, free[1] + 80]);
    await page.locator('[data-undo]').click();
    assert.equal(await selection(page), null);
    assert.equal((await ids(page)).includes(newId), false);
    assert.deepEqual(problems, []);
  });

  test('101 moves by the pointer are all undone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const [cx, cy] = centre(canvas.box);
    for (let n = 0; n < 101; n += 1) await drag(page, [cx + (n % 2 ? 8 : 0), cy], [cx + (n % 2 ? 0 : 8), cy]);
    assert.deepEqual(await placeOf(page), [x + 8, y, w, h]);
    await press(page, 'Control+z', 100);
    assert.deepEqual(await placeOf(page), [x + 8, y, w, h]);
    assert.equal(await disabled(page, 'undo'), false);
    await press(page, 'Control+z');
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.deepEqual([await disabled(page, 'undo'), await unsaved(page)], [true, false]);
    assert.deepEqual(problems, []);
  });

  test('of 101 nudges the oldest cannot be undone', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight', 101);
    assert.deepEqual(await placeOf(page), [x + 101, y, w, h]);
    await press(page, 'Control+z', 101);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.deepEqual([await disabled(page, 'undo'), await unsaved(page)], [true, true]);
    assert.deepEqual(problems, []);
  });

  test('difference: the offset of a duplicate, by its button and by Ctrl D', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const offset = canvas.duplicateOffset;
    await select(page);
    await page.locator('[data-duplicate]').click();
    assert.deepEqual(await placeOf(page, newId), [x + offset, y + offset, w, h]);
    assert.deepEqual(await selection(page), [x + offset, y + offset, w, h]);
    await press(page, 'Control+d');
    assert.deepEqual(await placeOf(page, canvas.newIds[1]), [x + 2 * offset, y + 2 * offset, w, h]);
    assert.deepEqual(problems, []);
  });

  test('Delete, Backspace and the button delete the selected element', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const before = await items(page);
    const without = before.filter((id) => id !== canvas.item);
    for (const key of ['Delete', 'Backspace', null]) {
      await select(page);
      if (key) await press(page, key);
      else await page.locator(canvas.deleteButton).click();
      assert.deepEqual(await items(page), without);
      assert.equal(await selection(page), null);
      await press(page, 'Control+z');
      assert.deepEqual(await items(page), before);
    }
    assert.deepEqual(problems, []);
  });

  test('to the front and to the back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await page.locator('[data-order="back"]').click();
    assert.equal((await ids(page)).filter((id) => id !== 'n1')[0], canvas.item);
    await page.locator('[data-order="front"]').click();
    assert.equal((await ids(page)).at(-1), canvas.item);
    assert.deepEqual(problems, []);
  });

  test('the zoom goes by steps between 10 % and 400 %, and Fit comes back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const fitted = (await zoom(page))!;
    await page.locator('[data-zoom="1"]').click();
    const scale = (await board(page).boundingBox())!.width / width;
    assert.equal(await zoom(page), `${Math.round(scale * 100)}%`);
    assert.equal(fitted, `${Math.round(scale * 80)}%`);
    for (let n = 0; n < 12; n += 1) await page.locator('[data-zoom="1"]').click();
    assert.equal(await zoom(page), '400%');
    for (let n = 0; n < 20; n += 1) await page.locator('[data-zoom="-1"]').click();
    assert.equal(await zoom(page), '10%');
    await page.locator('[data-zoom="0"]').click();
    assert.equal(await zoom(page), fitted);
    assert.deepEqual(problems, []);
  });

  test('difference: how far Fit enlarges a small drawing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    write(canvas.file('small'), canvas.tiny('small'));
    const { page, problems } = await open('small');
    assert.equal(await zoom(page), canvas.fitLimit);
    assert.deepEqual(problems, []);
  });

  test('difference: the side list is drawn again while a title is typed, or when the field is left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    // a drawing of the side list reads the folders; the list keeps the saved title in both cases
    const name = page.locator(`.${canvas.css}__side [data-open="${canvas.id}"]`);
    await page.locator(canvas.titleField).press('End');
    await page.keyboard.type('xy');
    await settled(page, requests);
    assert.deepEqual(requests, canvas.screen === 'wireframes' ? [get(folders), get(folders)] : []);
    assert.equal((await name.textContent())!.startsWith(canvas.title), true);
    assert.equal((await name.textContent())!.includes('xy'), false);
    assert.equal(await unsaved(page), true);
    requests.length = 0;
    await page.locator(canvas.titleField).blur();
    await settled(page, requests);
    assert.deepEqual(requests, [get(folders)]);
    assert.equal((await name.textContent())!.includes('xy'), false);
    // the whole typing is one step
    await page.locator('[data-undo]').click();
    assert.equal(await page.locator(canvas.titleField).inputValue(), canvas.title);
    assert.equal(await disabled(page, 'undo'), true);
    assert.deepEqual(problems, []);
  });

  test('difference: a selection whose element is renamed by a change', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const data = read();
    const list = (data.elements ?? data.nodes) as { id: string }[];
    // an id the screen does not keep: the first change gives the element another one
    list.find((entry) => entry.id === canvas.item)!.id = 'api';
    if (data.links) data.links = [];
    const { page, problems } = await open(canvas.id, async (p) => {
      await p.route((url) => atPath(canvas.api)(url) && url.searchParams.has('id'), (route) => route.fulfill({ json: data }));
    });
    await select(page, 'api');
    await press(page, 'ArrowRight');
    assert.equal(await selection(page), null);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    await press(page, 'Control+z');
    // wireframes kept the selection, and finds its element again; architecture emptied it
    assert.deepEqual(await selection(page), canvas.screen === 'wireframes' ? canvas.box : null);
    assert.deepEqual(problems, []);
  });

  test('difference: Ctrl D with nothing selected', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.evaluate(() => addEventListener('keydown', (event) => event.key === 'd' && (document.body.dataset.blocked = String(event.defaultPrevented))));
    await press(page, 'Control+d');
    assert.equal(await page.locator('body').getAttribute('data-blocked'), String(canvas.screen === 'architecture'));
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('opening another drawing asks for the unsaved one: Cancel stays, Leave drops the changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await page.locator(`[data-open="${canvas.other}"]`).click();
    assert.equal(await heading(page), 'Leave without saving?');
    assert.equal(await page.locator('.tk-dialog__body').textContent(), canvas.words.leaveBody);
    await answer(page, 'Cancel');
    assert.equal(param(page), canvas.id);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.deepEqual(requests, []);
    await page.locator(`[data-open="${canvas.other}"]`).click();
    await answer(page, 'Leave');
    await page.locator(`[data-open="${canvas.other}"][aria-current="true"]`).waitFor();
    assert.deepEqual(await settled(page, requests), [get(one(canvas.other)), get(folders)]);
    assert.equal(param(page), canvas.other);
    assert.equal(await page.title(), `${canvas.otherTitle} · ${canvas.screen === 'wireframes' ? 'Wireframes' : 'Architecture'}`);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('typing in a field, the keys of the board do nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    const before = await items(page);
    await page.locator(`.${canvas.css}__inspector ${canvas.textField}`).focus();
    for (const key of ['Control+z', 'Control+d', 'ArrowLeft', 'ArrowUp', canvas.toolKey, 'Delete', 'Backspace']) await press(page, key);
    assert.deepEqual(await items(page), before);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.equal(await pressedTool(page), 'select');
    assert.deepEqual(problems, []);
  });

  test('under a dialog, the keys of the board do nothing, Ctrl S included', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    const before = await items(page);
    await page.locator('[data-new]').first().click();
    await page.locator('.tk-dialog__actions button', { hasText: 'Cancel' }).focus();
    for (const key of ['Control+s', 'Control+z', 'Control+d', 'ArrowLeft', canvas.toolKey, 'Delete', 'Backspace']) await press(page, key);
    assert.deepEqual(writes(await settled(page, requests)), []);
    assert.deepEqual(await items(page), before);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.equal(await pressedTool(page), 'select');
    assert.deepEqual(problems, []);
  });

  test('today: Ctrl S from a number field saves, then breaks on its caret: no message (DT-150)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await page.locator('[data-field="x"]').focus();
    const failed = page.waitForEvent('pageerror');
    await press(page, 'Control+s');
    await failed;
    assert.deepEqual(writes(await settled(page, requests)).map((request) => request.method), ['PUT']);
    assert.deepEqual(await toasts(page), []);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, [`pageerror: Failed to execute 'setSelectionRange' on 'HTMLInputElement': The input element's type ('number') does not support selection.`]);
  });

  test('a resized window: fitted again after Fit, left as it is after a zoom', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const fitted = (await zoom(page))!;
    await page.setViewportSize({ width: 1100, height: 600 });
    await page.waitForFunction(([selector, before]) => document.querySelector(selector!)!.textContent !== before, [`.${canvas.css}__zoom`, fitted] as const);
    const smaller = (await zoom(page))!;
    assert.equal(Number.parseInt(smaller, 10) < Number.parseInt(fitted, 10), true);
    await page.locator('[data-zoom="0"]').click();
    assert.equal(await zoom(page), smaller);
    await page.locator('[data-zoom="1"]').click();
    const zoomed = (await zoom(page))!;
    await page.setViewportSize({ width: 1280, height: 720 });
    // two frames: the observer of the area has been told of its new size
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await zoom(page), zoomed);
    assert.deepEqual(problems, []);
  });

  // -- the folders of the list, and the open drawing

  test('the open drawing, changed, dragged out of its folder: saved first, then moved and followed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await pauseClock(page);
    await dragToRoot(page);
    await page.locator(`[data-open="${movedId}"][aria-current="true"]`).waitFor();
    assert.deepEqual(writes(await settled(page, requests)).map((request) => [request.method, request.path]), [['PUT', canvas.api], ['POST', '/__folders']]);
    assert.deepEqual(writes(requests)[1]!.body, { area, action: 'move', id: canvas.id, to: '', space: '' });
    assert.equal(param(page), movedId);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(await toasts(page), ['Moved into the root']);
    assert.deepEqual(problems, []);
  });

  test('today: a save refused before that move does not stop it, and the change is lost (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await refuse(page, canvas.api, { method: 'PUT' });
    await select(page);
    await press(page, 'ArrowRight');
    await pauseClock(page);
    await dragToRoot(page);
    await page.locator(`[data-open="${movedId}"][aria-current="true"]`).waitFor();
    assert.deepEqual(writes(await settled(page, requests)).map((request) => request.method), ['PUT', 'POST']);
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(await toasts(page), ['Moved into the root']);
    assert.deepEqual(problems, [`status: 400 PUT ${canvas.api}`]);
  });

  test('today: a rename of the folder of the open drawing follows it, and drops its unsaved changes (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await useTool(page, 'rename');
    await page.locator('[data-dialog-field]').fill('renamed');
    await page.locator('[data-dialog-value="ok"]').click();
    const to = `renamed/${movedId}`;
    await page.locator(`[data-open="${to}"][aria-current="true"]`).waitFor();
    assert.deepEqual(writes(await settled(page, requests)), [sent('POST', '/__folders', { area, action: 'rename', path: canvas.words.folder, to: 'renamed', space: '' })]);
    assert.equal(param(page), to);
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('the + of a folder offers that folder', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open(canvas.other);
    await useTool(page, 'new-item');
    assert.equal(await page.locator('[data-ask-folder]').inputValue(), canvas.words.folder);
    await answer(page, 'Cancel');
    assert.deepEqual(problems, []);
  });

  test('today: the list refused when it is read again after a folder move: said as moved, not followed (DT-132)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await refuse(page, canvas.api, { method: 'GET' });
    await pauseClock(page);
    const failed = page.waitForEvent('pageerror');
    await dragToRoot(page);
    await failed;
    await settled(page, requests);
    assert.deepEqual(requests.map((request) => request.method), ['POST', 'GET']);
    assert.deepEqual(await toasts(page), ['Moved into the root']);
    assert.equal(param(page), canvas.id);
    assert.equal(await board(page).count(), 1);
    assert.deepEqual(problems.toSorted(), [`pageerror: Unexpected token 'r', "refused" is not valid JSON`, `status: 400 GET ${canvas.api}`]);
  });

  // -- titles without a name, and the last drawing

  test('a title left empty creates nothing; a title without a letter is named item', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await create(page, '', '');
    assert.deepEqual(await settled(page, requests), []);
    await create(page, '!!!', '');
    await page.locator('[data-open="item"][aria-current="true"]').waitFor();
    assert.deepEqual(writes(await settled(page, requests)), [sent('PUT', canvas.api, { [canvas.key]: canvas.blank('item', '!!!') })]);
    assert.deepEqual(problems, []);
  });

  test('the last drawing deleted leaves an empty board', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await remove(page);
    await page.locator(`[data-open="${canvas.other}"][aria-current="true"]`).waitFor();
    await settled(page, requests);
    await remove(page);
    await page.locator(`.${canvas.css}__empty`).waitFor();
    await settled(page, requests);
    assert.deepEqual(await listed(page), []);
    assert.equal(await board(page).count(), 0);
    assert.equal(param(page), null);
    assert.equal(await page.title(), canvas.screen === 'wireframes' ? 'Wireframes' : 'Architecture');
    assert.deepEqual(problems, []);
  });

  test('without any drawing nor folder, the list says so', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    rmSync(dirname(join(world.dir, canvas.file('none'))), { recursive: true, force: true });
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/`);
    await page.locator(`.${canvas.css}__empty`).first().waitFor();
    await settled(page, requests);
    assert.equal(await page.locator(`.${canvas.css}__none`).textContent(), canvas.words.none);
    assert.deepEqual(problems, []);
  });

  // -- saving, creating, moving, deleting

  test('Ctrl S while typing saves, reads the list again and keeps the field and the caret', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    // read before the screen is opened: the save must not be compared with what it wrote
    const before = read();
    const { page, requests, problems } = await open();
    const field = page.locator(canvas.titleField);
    await field.press('End');
    await page.keyboard.type(' x');
    await field.evaluate((input) => (input as HTMLInputElement).setSelectionRange(2, 4));
    await settled(page, requests);
    requests.length = 0;
    await pauseClock(page);
    await press(page, 'Control+s');
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await settled(page, requests), [sent('PUT', canvas.api, { [canvas.key]: { ...before, title: `${canvas.title} x`, updated: '2026-12-12' } }), get(listPath), get(folders), get(folders)]);
    assert.deepEqual(await field.evaluate((input) => [input === document.activeElement, (input as HTMLInputElement).selectionStart, (input as HTMLInputElement).selectionEnd]), [true, 2, 4]);
    assert.deepEqual(await toasts(page), [canvas.words.saved]);
    assert.deepEqual([await unsaved(page), await disabled(page, 'save'), await guarded(page)], [false, true, false]);
    assert.deepEqual({ ...read(), updated: undefined }, { ...before, title: `${canvas.title} x`, updated: undefined });
    assert.deepEqual(problems, []);
  });

  test('a new drawing: its folder is the open one, a taken name gets a number', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('[data-new]').first().click();
    assert.equal(await page.locator('[data-ask-folder]').inputValue(), canvas.words.folder);
    await answer(page, 'Cancel');
    assert.deepEqual(requests, []);
    await create(page, canvas.title);
    const id = `${canvas.id}-2`;
    await page.locator(`[data-open="${id}"][aria-current="true"]`).waitFor();
    assert.deepEqual(await settled(page, requests), [sent('PUT', canvas.api, { [canvas.key]: canvas.blank(id, canvas.title) }), get(listPath), get(one(id)), get(folders)]);
    assert.equal(param(page), id);
    assert.deepEqual(await ids(page), []);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(await toasts(page), []);
    requests.length = 0;
    await create(page, 'Été à côté', 'New place/Deep');
    const deep = 'new-place/deep/ete-a-cote';
    await page.locator(`[data-open="${deep}"][aria-current="true"]`).waitFor();
    assert.deepEqual((await settled(page, requests))[0], sent('PUT', canvas.api, { [canvas.key]: canvas.blank(deep, 'Été à côté') }));
    assert.deepEqual(problems, []);
  });

  test('today: creating drops the unsaved changes without a question (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await create(page, 'Fresh', '');
    await page.locator('[data-open="fresh"][aria-current="true"]').waitFor();
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(writes(requests).map((request) => request.method), ['PUT']);
    await page.locator(`[data-open="${canvas.id}"]`).click();
    await page.locator(`[data-open="${canvas.id}"][aria-current="true"]`).waitFor();
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.deepEqual(problems, []);
  });

  test('difference: what is held after a create whose new drawing cannot be read', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    await page.route((url) => atPath(canvas.api)(url) && url.searchParams.get('id') === 'fresh', (route) => route.abort());
    const failed = page.waitForEvent('pageerror');
    await create(page, 'Fresh', '');
    await failed;
    await page.locator('button[data-tool="select"]').click();
    // wireframes dropped the open drawing; architecture keeps it, taken as saved
    const kept = canvas.screen === 'architecture';
    assert.equal(await board(page).count(), kept ? 1 : 0);
    assert.equal(await page.locator('[data-save]').count(), kept ? 1 : 0);
    if (kept) {
      assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
      assert.deepEqual([await unsaved(page), await disabled(page, 'save'), await guarded(page)], [false, true, false]);
    }
    assert.deepEqual(problems.toSorted(), [`failed: GET ${canvas.api}?id=fresh net::ERR_FAILED`, 'pageerror: Failed to fetch']);
  });

  test('a move saves first, renames and opens the new place', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    for (const same of ['', '  ', 'a//b', canvas.id, `/${canvas.id.toUpperCase()}/`]) await move(page, same);
    assert.deepEqual(await settled(page, requests), []);
    await page.locator(canvas.titleField).press('End');
    await page.keyboard.type('!');
    await page.locator(canvas.titleField).blur();
    await settled(page, requests);
    requests.length = 0;
    await pauseClock(page);
    await move(page, 'Old Things/Kept');
    const to = 'old-things/kept';
    await page.locator(`[data-open="${to}"][aria-current="true"]`).waitFor();
    await page.locator('.tk-toast', { hasText: 'Moved' }).waitFor();
    const all = await settled(page, requests);
    assert.deepEqual(writes(all).map((request) => [request.method, request.method === 'POST' ? request.body : (request.body as Record<string, { id: string }>)[canvas.key]!.id]), [['PUT', canvas.id], ['POST', { from: canvas.id, to }]]);
    assert.deepEqual(all.slice(all.findIndex((request) => request.method === 'POST') + 1), [get(listPath), get(one(to)), get(folders), get(folders)]);
    assert.deepEqual(await toasts(page), [`Moved to content/${canvas.screen === 'wireframes' ? 'ui/wireframes' : 'architecture/diagrams'}/${to}`]);
    assert.equal(param(page), to);
    assert.equal(await page.locator(canvas.titleField).inputValue(), `${canvas.title}!`);
    assert.equal((await listed(page)).includes(canvas.id), false);
    assert.deepEqual(problems, []);
  });

  test('delete asks, then opens the first drawing left', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await page.locator('[data-delete]').click();
    assert.equal(await heading(page), canvas.words.deleteHeading);
    assert.equal(await page.locator('.tk-dialog__body').textContent(), `${canvas.id}.json and its image are deleted. This cannot be undone here (git keeps the last committed version).`);
    await answer(page, 'Cancel');
    assert.deepEqual(requests, []);
    await pauseClock(page);
    await remove(page);
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await settled(page, requests), [sent('DELETE', canvas.api, { id: canvas.id }), get(listPath), get(one(canvas.other)), get(folders)]);
    assert.deepEqual(await toasts(page), [canvas.words.deleted]);
    assert.equal(param(page), canvas.other);
    assert.equal((await listed(page)).includes(canvas.id), false);
    assert.deepEqual(problems, []);
  });

  // -- what goes wrong

  test('a refused save is said, stays until closed, and keeps the changes', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await refuse(page, canvas.api, { method: 'PUT' });
    await select(page);
    await press(page, 'ArrowRight');
    await page.locator('[data-save]').click();
    await page.locator('.tk-toast--danger').waitFor();
    assert.deepEqual(await toasts(page), ['Not saved: refused']);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['PUT']);
    assert.deepEqual([await unsaved(page), await disabled(page, 'save')], [true, false]);
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.deepEqual(problems, [`status: 400 PUT ${canvas.api}`]);
  });

  test('today: with the server stopped a save shows no message (DT-127)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await unreachable(page, canvas.api, { method: 'PUT' });
    await select(page);
    await press(page, 'ArrowRight');
    const failed = page.waitForEvent('pageerror');
    await press(page, 'Control+s');
    await failed;
    assert.deepEqual(await toasts(page), []);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['PUT']);
    assert.equal(await unsaved(page), true);
    assert.deepEqual(problems.toSorted(), [`failed: PUT ${canvas.api} net::ERR_FAILED`, 'pageerror: Failed to fetch']);
  });

  test('a refused create, a refused move: said, and the open drawing stays', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await refuse(page, canvas.api, { method: 'PUT' });
    await refuse(page, canvas.api, { method: 'POST', body: 'taken' });
    await create(page, 'Fresh', '');
    await page.locator('.tk-toast--danger').waitFor();
    assert.deepEqual(await toasts(page), ['Not saved: refused']);
    await move(page, 'elsewhere');
    await page.locator('.tk-toast', { hasText: 'taken' }).waitFor();
    assert.deepEqual(await toasts(page), ['Not saved: taken']);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['PUT', 'POST']);
    assert.equal(param(page), canvas.id);
    assert.deepEqual(await listed(page).then((all) => [all.includes('fresh'), all.includes(canvas.id)]), [false, true]);
    assert.deepEqual(problems, [`status: 400 PUT ${canvas.api}`, `status: 400 POST ${canvas.api}`]);
  });

  test('today: with the server stopped a create or a move shows no message (DT-127)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await unreachable(page, canvas.api, { method: 'PUT' });
    await unreachable(page, canvas.api, { method: 'POST' });
    let failed = page.waitForEvent('pageerror');
    await create(page, 'Fresh', '');
    await failed;
    failed = page.waitForEvent('pageerror');
    await move(page, 'elsewhere');
    await failed;
    assert.deepEqual(await toasts(page), []);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['PUT', 'POST']);
    assert.equal(param(page), canvas.id);
    assert.deepEqual(problems.toSorted(), [`failed: POST ${canvas.api} net::ERR_FAILED`, `failed: PUT ${canvas.api} net::ERR_FAILED`, 'pageerror: Failed to fetch', 'pageerror: Failed to fetch']);
  });

  test('today: a refused delete is announced as done, and the unsaved changes are dropped (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await refuse(page, canvas.api, { method: 'DELETE' });
    await select(page);
    await press(page, 'ArrowRight');
    // the inspector shows the drawing again, with its Delete button
    await press(page, 'Escape');
    await settled(page, requests);
    requests.length = 0;
    await pauseClock(page);
    await remove(page);
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toasts(page), [canvas.words.deleted]);
    assert.equal(await page.locator('.tk-toast--success, .tk-toast--info').count(), 1);
    // no question: the change was taken as saved; the list read again still holds the drawing, and its first one opens
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.equal((await listed(page)).includes(canvas.id), true);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['DELETE', 'GET', 'GET', 'GET']);
    assert.deepEqual(problems, [`status: 400 DELETE ${canvas.api}`]);
  });

  test('today: with the server stopped a delete shows no message and the drawing stays (DT-127)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    await unreachable(page, canvas.api, { method: 'DELETE' });
    const failed = page.waitForEvent('pageerror');
    await remove(page);
    await failed;
    assert.deepEqual(await toasts(page), []);
    assert.deepEqual((await settled(page, requests)).map((request) => request.method), ['DELETE']);
    assert.equal(param(page), canvas.id);
    assert.deepEqual(problems.toSorted(), [`failed: DELETE ${canvas.api} net::ERR_FAILED`, 'pageerror: Failed to fetch']);
  });

  for (const [how, spoil, status] of [['refused', refuse, true], ['unreadable', unreadable, false]] as const) {
    test(`the list read again after a save, ${how}: saved, not drawn again, no message`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await open();
      await spoil(page, canvas.api, { method: 'GET' });
      await select(page);
      await press(page, 'ArrowRight');
      const failed = page.waitForEvent('pageerror');
      await press(page, 'Control+s');
      await failed;
      await settled(page, requests);
      assert.deepEqual(requests.map((request) => request.method), ['PUT', 'GET']);
      assert.deepEqual(await toasts(page), []);
      // the bar is the one drawn before the save, though nothing is left to save
      assert.deepEqual([await unsaved(page), await disabled(page, 'save'), await guarded(page)], [true, false, false]);
      const thrown = status ? `pageerror: Unexpected token 'r', "refused" is not valid JSON` : `pageerror: Unexpected token 'o', "not json" is not valid JSON`;
      assert.deepEqual(problems.toSorted(), status ? [thrown, `status: 400 GET ${canvas.api}`] : [thrown]);
    });
  }

  test('the first list refused: an empty list, and an empty board without an id', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/`, (p) => refuse(p, canvas.api));
    await page.locator(`.${canvas.css}__empty`).first().waitFor();
    await settled(page, requests);
    assert.deepEqual(await listed(page), []);
    assert.equal(await board(page).count(), 0);
    assert.equal(await page.locator('[data-save]').count(), 0);
    assert.equal(requests.filter((request) => request.path.startsWith(canvas.api)).length, 1);
    assert.deepEqual(problems, [`status: 400 GET ${canvas.api}`]);
  });

  test('the first list unreachable: an empty list, and an empty board without an id', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/`, (p) => unreachable(p, canvas.api));
    await page.locator(`.${canvas.css}__empty`).first().waitFor();
    await settled(page, requests);
    assert.deepEqual(await listed(page), []);
    assert.equal(await board(page).count(), 0);
    assert.deepEqual(problems, [`failed: GET ${canvas.api} net::ERR_FAILED`]);
  });

  for (const [how, spoil, problem] of [['refused', refuse, `status: 400 GET ${folders}`], ['unreachable', unreachable, `failed: GET ${folders} net::ERR_FAILED`]] as const) {
    test(`the folders ${how}: the drawings are listed, those of a folder included, the empty folders are not`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/${query(canvas.id)}`, (p) => spoil(p, '/__folders'));
      await board(page).waitFor();
      await settled(page, requests);
      assert.deepEqual((await listed(page)).toSorted(), [canvas.id, canvas.other].toSorted());
      // read at the loading, then when the list is drawn; the architecture screen asks for those of its documents too
      const asked = canvas.screen === 'architecture' ? [problem, problem, problem.replace('area=diagrams', 'area=architecture-docs')] : [problem, problem];
      assert.deepEqual(problems.toSorted(), asked.toSorted());
    });
  }

  test('the first list unreadable stops the screen', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/`, (p) => unreadable(p, canvas.api));
    await settled(page, requests);
    assert.equal(await board(page).count(), 0);
    assert.equal(await page.locator(`.${canvas.css}__empty`).count(), 0);
    assert.deepEqual(problems, [`pageerror: Unexpected token 'o', "not json" is not valid JSON`]);
  });

  test('the drawing refused when it is opened: an empty board; unreachable: nothing happens', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.route((url) => atPath(canvas.api)(url) && url.searchParams.get('id') === canvas.other, (route) => route.abort(), { times: 1 });
    const failed = page.waitForEvent('pageerror');
    await page.locator(`[data-open="${canvas.other}"]`).click();
    await failed;
    assert.equal(param(page), canvas.id);
    assert.equal(await board(page).count(), 1);
    await page.route((url) => atPath(canvas.api)(url) && url.searchParams.get('id') === canvas.other, (route) => route.fulfill({ status: 400, body: 'refused' }), { times: 1 });
    await page.locator(`[data-open="${canvas.other}"]`).click();
    await page.locator(`.${canvas.css}__empty`).first().waitFor();
    assert.equal(await board(page).count(), 0);
    assert.equal(param(page), null);
    assert.deepEqual(await toasts(page), []);
    assert.deepEqual(problems.toSorted(), [`failed: GET ${one(canvas.other)} net::ERR_FAILED`, 'pageerror: Failed to fetch', `status: 400 GET ${one(canvas.other)}`]);
  });

  test('today: a change made while a save is on its way is lost (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const held = await holdAnswer(page, canvas.api, { method: 'PUT' });
    await select(page);
    await press(page, 'ArrowRight');
    await pauseClock(page);
    await press(page, 'Control+s');
    await held.asked;
    await press(page, 'ArrowDown');
    assert.deepEqual(await placeOf(page), [x + 1, y + 1, w, h]);
    held.release();
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await placeOf(page), [x + 1, y, w, h]);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('today: a change made while a move is on its way is taken as saved, then lost (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const held = await holdAnswer(page, canvas.api, { method: 'POST' });
    await move(page, 'elsewhere');
    await held.asked;
    await select(page);
    await press(page, 'ArrowDown');
    held.release();
    await page.locator('[data-open="elsewhere"][aria-current="true"]').waitFor();
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.equal(await unsaved(page), false);
    assert.deepEqual(problems, []);
  });

  test('today: Delete during a move breaks the gesture (DT-135)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const [cx, cy] = centre(canvas.box);
    await page.mouse.move(...(await at(page, cx, cy)));
    await page.mouse.down();
    await press(page, 'Delete');
    const failed = page.waitForEvent('pageerror');
    await page.mouse.move(...(await at(page, cx + 40, cy)));
    await failed;
    await page.mouse.up();
    assert.equal((await ids(page)).includes(canvas.item), false);
    assert.deepEqual(problems, [`pageerror: Cannot read properties of null (reading 'w')`]);
  });
}
