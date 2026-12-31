// What the two canvases draw while a gesture goes on, and the guards of their keys and pointer, that list C of the plan
// (helpers/canvas.mts) does not pin (DT-19b-4, CR-136). Each file of details calls canvasDetailTests inside its describe.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Page, Route } from 'playwright-core';
import { skipWithoutBrowser } from './browser.mts';
import { canvasTools, type Canvas } from './canvas.mts';
import { atPath, get, openScreen, resetDesign, settled, type DataRequest, type ScreenWorld } from './screens.mts';

/** What the two files say of their canvas; the rest of Canvas is not read here. */
export type DetailedCanvas = Pick<Canvas, 'screen' | 'css' | 'api' | 'param' | 'key' | 'id' | 'item' | 'box' | 'attr' | 'group' | 'free' | 'pickBox' | 'titleField' | 'textField'>;

/** The attributes of a shape drawn over the board, and whether it takes room in the page. */
export function overlayOf(page: Page, selector: string, names: string[]) {
  return page.locator(selector).evaluate((element, wanted) => ({
    attributes: wanted.map((name) => element.getAttribute(name)),
    // the screens set the `hidden` property, which an SVG element does not have: the attribute stays
    hidden: element.hasAttribute('hidden'),
    displayed: getComputedStyle(element).display !== 'none',
  }), names);
}

/** Whether the next press of `key` is kept from the browser. */
export async function prevented(page: Page, key: string): Promise<boolean> {
  await page.evaluate(() => {
    const body = document.body;
    delete body.dataset.prevented;
    if (body.dataset.listening) return;
    body.dataset.listening = 'yes';
    // added after the screen's: it sees what the screen did
    addEventListener('keydown', (event) => {
      if (!['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) body.dataset.prevented = String(event.defaultPrevented);
    });
  });
  await page.keyboard.press(key);
  const seen = await page.locator('body').getAttribute('data-prevented');
  assert.notEqual(seen, null, `no keydown of ${key}`);
  return seen === 'true';
}

/** A text with every character HTML gives a meaning to: as an element, in an attribute, in an entity. */
export const MARKUP = `<b title="x">&'`;
/** The same for a text area, whose content only its closing tag and an entity can change. */
export const TYPED = `</textarea>${MARKUP}&amp;`;

/** Answers the list and the read of a canvas's route with what is given; the rest passes. */
export function served(page: Page, api: string, rows: object[], drawing: object) {
  return page.route(atPath(api), (route: Route) => route.fulfill({ json: new URL(route.request().url()).search ? drawing : rows }));
}

/** No element was made of a text of the design. */
export async function noneMade(page: Page, css: string) {
  assert.equal(await page.locator(['side', 'bar', 'canvas', 'inspector'].map((part) => `.${css}__${part} b`).join(', ')).count(), 0);
}

/** A field typed in then left: the side list is drawn again (the drawing is cleaned), which reads the folders. */
export async function leftAfterTyping(page: Page, selector: string, folders: string, requests: DataRequest[]) {
  await page.locator(selector).press('End');
  await page.keyboard.type('z');
  await settled(page);
  requests.length = 0;
  await page.locator(selector).blur();
  await settled(page);
  assert.deepEqual(requests, [get(folders)], selector);
}

export function canvasDetailTests(world: ScreenWorld, canvas: DetailedCanvas) {
  const { open, board, ids, placeOf, selection, at, select, press, unsaved, disabled, centre } = canvasTools(world, canvas);
  const [x, y, w, h] = canvas.box;
  const [fx, fy] = canvas.free;
  const draft = `.${canvas.css}__draft`;
  const pressedTool = (page: Page) => page.locator('button[data-tool][aria-pressed="true"]').getAttribute('data-tool');

  afterEach(() => {
    if (world.browser) resetDesign(world);
  });

  test('today: the rectangle of a drag follows the pointer, whatever its direction, but stays hidden, and goes at the release (DT-182)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await canvas.pickBox(page);
    const read = () => overlayOf(page, draft, ['x', 'y', 'width', 'height']);
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    await page.mouse.move(...(await at(page, fx, fy)));
    await page.mouse.down();
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    await page.mouse.move(...(await at(page, fx + 80, fy + 48)));
    const [left, top, wide, high] = (await read()).attributes.map(Number) as [number, number, number, number];
    assert.deepEqual([(await read()).hidden, (await read()).displayed], [true, false]);
    assert.deepEqual([left, top], [fx, fy]);
    // the pointer is a whole pixel of the window: within one board unit of where it was sent
    assert.ok(Math.abs(wide - 80) <= 2 && Math.abs(high - 48) <= 2, `${wide} ${high}`);
    await page.mouse.move(...(await at(page, fx - 40, fy - 24)));
    const back = (await read()).attributes.map(Number) as [number, number, number, number];
    assert.ok(Math.abs(back[0] - (fx - 40)) <= 2 && Math.abs(back[1] - (fy - 24)) <= 2 && Math.abs(back[2] - 40) <= 2 && Math.abs(back[3] - 24) <= 2, `${back}`);
    // nothing is drawn in the drawing until the release
    assert.deepEqual([await unsaved(page), await disabled(page, 'undo')], [false, true]);
    await page.mouse.up();
    assert.deepEqual((await read()).attributes, [null, null, null, null]);
    assert.deepEqual(problems, []);
  });

  test('a button of the pointer other than the first does nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const [cx, cy] = centre(canvas.box);
    await page.mouse.click(...(await at(page, cx, cy)), { button: 'right' });
    assert.equal(await selection(page), null);
    await canvas.pickBox(page);
    const before = await ids(page);
    await page.mouse.move(...(await at(page, fx, fy)));
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(...(await at(page, fx + 80, fy + 48)));
    await page.mouse.up({ button: 'middle' });
    assert.deepEqual(await ids(page), before);
    assert.deepEqual(problems, []);
  });

  test('a click on an element without moving it changes nothing and adds no step', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    assert.deepEqual(await selection(page), canvas.box);
    assert.deepEqual([await unsaved(page), await disabled(page, 'undo')], [false, true]);
    assert.deepEqual(problems, []);
  });

  test('the keys kept from the browser: save always, arrows and Delete with a selection only', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await prevented(page, 'Control+s'), true);
    assert.equal(await prevented(page, 'Control+z'), true);
    assert.equal(await prevented(page, 'Control+y'), true);
    for (const key of ['ArrowRight', 'Delete', 'Backspace', 'v', 'Escape']) assert.equal(await prevented(page, key), false, key);
    await select(page);
    assert.equal(await prevented(page, 'ArrowRight'), true);
    assert.equal(await prevented(page, 'Control+d'), true);
    // the copy is selected, a step of its own screen further
    const step = canvas.screen === 'wireframes' ? 16 : 24;
    assert.deepEqual(await selection(page), [x + 1 + step, y + step, w, h]);
    assert.equal(await prevented(page, 'Delete'), true);
    assert.deepEqual(problems, []);
  });

  test('with Ctrl or Alt, a tool key and a nudge do nothing; Meta is Ctrl', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await canvas.pickBox(page);
    const tool = await pressedTool(page);
    for (const key of ['Control+v', 'Alt+v', 'Control+ArrowRight', 'Alt+ArrowRight', 'Control+Delete', 'Alt+Delete']) await press(page, key);
    assert.equal(await pressedTool(page), tool);
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    await press(page, 'v');
    await press(page, 'ArrowRight');
    await press(page, 'Meta+z');
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.deepEqual(problems, []);
  });

  test('on an empty board no key is kept, and a move of the pointer asks nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await openScreen(world, `/${canvas.screen}/?${canvas.param}=nothing`);
    await page.locator(`.${canvas.css}__empty`).waitFor();
    await settled(page);
    requests.length = 0;
    for (const key of ['Control+s', 'Control+z', 'Control+d', 'Delete', 'ArrowLeft']) assert.equal(await prevented(page, key), false, key);
    const main = (await page.locator('.tk-tool-shell__main').boundingBox())!;
    await page.mouse.move(main.x + 30, main.y + 30);
    await page.mouse.down();
    await page.mouse.move(main.x + 90, main.y + 90);
    await page.mouse.up();
    await settled(page);
    assert.deepEqual(requests, []);
    assert.equal(await board(page).count(), 0);
    assert.deepEqual(problems, ['status: 404 GET ' + `${canvas.api}?id=nothing`]);
  });

  test('two typings in a field are two steps of Undo', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const title = page.locator(canvas.titleField);
    const before = await title.inputValue();
    await title.press('End');
    await page.keyboard.type('ab');
    await title.blur();
    await page.locator(canvas.titleField).press('End');
    await page.keyboard.type('cd');
    await page.locator(canvas.titleField).blur();
    await page.locator('[data-undo]').click();
    assert.equal(await page.locator(canvas.titleField).inputValue(), `${before}ab`);
    await page.locator('[data-undo]').click();
    assert.equal(await page.locator(canvas.titleField).inputValue(), before);
    assert.equal(await disabled(page, 'undo'), true);
    assert.deepEqual(problems, []);
  });

  test('a key typed in a number field or a list of the inspector picks no tool and deletes nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    // a letter that is a tool, and no option of the lists
    const toolKey = canvas.screen === 'wireframes' ? 'p' : 'k';
    // the list first: a number changed by Delete is set, and the inspector drawn again, when its field is left
    for (const field of ['select[data-field]', 'input[data-field="x"]']) {
      await page.locator(`.${canvas.css}__inspector ${field}`).focus();
      await page.keyboard.press(toolKey);
      assert.equal(await pressedTool(page), 'select', field);
      await page.keyboard.press('Delete');
      assert.equal(await prevented(page, 'Delete'), false, field);
      assert.equal((await ids(page)).includes(canvas.item), true, field);
    }
    assert.deepEqual(problems, []);
  });

  test('a drag that leaves the board goes on following the pointer', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await canvas.pickBox(page);
    await page.mouse.move(...(await at(page, fx, fy)));
    await page.mouse.down();
    await page.mouse.move(...(await at(page, fx + 80, fy + 48)));
    const side = (await page.locator(`.${canvas.css}__side`).boundingBox())!;
    await page.mouse.move(side.x + 10, (await at(page, fx, fy + 48))[1]);
    // the rectangle follows past the left side of the board
    const [left, , wide] = (await overlayOf(page, draft, ['x', 'y', 'width'])).attributes.map(Number) as [number, number, number];
    assert.ok(left < 0 && Math.abs(left + wide - fx) <= 2, `${left} ${wide}`);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('a press on the board leaves the focus where it was', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await canvas.pickBox(page);
    await page.locator(canvas.titleField).focus();
    await page.mouse.move(...(await at(page, fx, fy)));
    await page.mouse.down();
    assert.equal(await page.locator(canvas.titleField).evaluate((field) => field === document.activeElement), true);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('a move and a resize in several moves follow the pointer to its last place, each one step of Undo', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const [cx, cy] = centre(canvas.box);
    const gesture = async (from: [number, number], ...through: [number, number][]) => {
      await page.mouse.move(...(await at(page, ...from)));
      await page.mouse.down();
      for (const point of through) await page.mouse.move(...(await at(page, ...point)));
      await page.mouse.up();
    };
    await gesture([cx, cy], [cx + 16, cy + 24], [cx + 40, cy + 48]);
    assert.deepEqual(await placeOf(page), [x + 40, y + 48, w, h]);
    await gesture([x + 40 + w, y + 48 + h], [x + 40 + w + 16, y + 48 + h + 16], [x + 40 + w + 48, y + 48 + h + 40]);
    assert.deepEqual(await placeOf(page), [x + 40, y + 48, w + 48, h + 40]);
    await press(page, 'Control+z');
    assert.deepEqual(await placeOf(page), [x + 40, y + 48, w, h]);
    await press(page, 'Control+z');
    assert.deepEqual(await placeOf(page), [x, y, w, h]);
    assert.equal(await disabled(page, 'undo'), true);
    assert.deepEqual(problems, []);
  });

  test('the image is said older than the drawing from a change to its save', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const badge = page.locator(`.${canvas.css}__use .tk-badge`);
    assert.equal(await badge.count(), 0);
    const title = page.locator(canvas.titleField);
    await title.press('End');
    await page.keyboard.type('!');
    await title.blur();
    // the inspector is drawn again by what draws it whole
    await page.locator('[data-undo]').click();
    await page.locator('[data-redo]').click();
    assert.deepEqual([await badge.count(), await badge.textContent(), await badge.getAttribute('class')], [1, 'The image is made when you save', 'tk-badge tk-badge--warning']);
    await page.locator('[data-save]').click();
    await badge.waitFor({ state: 'detached' });
    assert.deepEqual(problems, []);
  });

  test('the button that confirms a delete is one of danger', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-delete]').click();
    assert.equal((await page.locator('.tk-dialog__actions button', { hasText: 'Delete' }).getAttribute('class'))!.split(' ').includes('tk-button--danger'), true);
    await page.locator('.tk-dialog__actions button', { hasText: 'Cancel' }).click();
    assert.deepEqual(problems, []);
  });

  test('Ctrl S from a list of the inspector saves and gives it the focus back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    await press(page, 'ArrowRight');
    const list = page.locator(`.${canvas.css}__inspector select[data-field]`);
    await list.focus();
    await page.keyboard.press('Control+s');
    await page.locator('.tk-toast__message').waitFor();
    assert.equal(await unsaved(page), false);
    assert.equal(await list.evaluate((field) => field === document.activeElement), true);
    assert.deepEqual(problems, []);
  });

  test('the address keeps its other parameters, a drawing opened then deleted', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, `/${canvas.screen}/?lang=en&${canvas.param}=${encodeURIComponent(canvas.id)}&keep=1`);
    await board(page).waitFor();
    await settled(page);
    const query = () => [...new URL(page.url()).searchParams];
    assert.deepEqual(query(), [['lang', 'en'], [canvas.param, canvas.id], ['keep', '1']]);
    await page.locator(`.${canvas.css}__side [data-open]:not([aria-current])`).first().click();
    await settled(page);
    const other = (await page.locator(`.${canvas.css}__side [aria-current]`).getAttribute('data-open'))!;
    assert.notEqual(other, canvas.id);
    assert.deepEqual(query(), [['lang', 'en'], [canvas.param, other], ['keep', '1']]);
    await page.locator('[data-delete]').click();
    await page.locator('.tk-dialog__actions button', { hasText: 'Delete' }).click();
    await page.locator('.tk-toast__message').waitFor();
    assert.deepEqual(query(), [['lang', 'en'], [canvas.param, canvas.id], ['keep', '1']]);
    assert.deepEqual(problems, []);
  });

  test('the sizes drawn over the board are the same on screen at two zooms: handles, frame, draft and grid', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    const drawn = () => page.locator(`.${canvas.css}__board`).evaluate((svg: SVGSVGElement, css) => {
      const zoom = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      const read = (element: Element, name: string) => Number(element.getAttribute(name));
      const stroke = (selector: string) => read(svg.querySelector(selector)!, 'stroke-width') * zoom;
      return {
        zoom,
        handles: [...svg.querySelectorAll(`.${css}__handle`)].map((handle) => ({
          corner: handle.getAttribute('data-handle'),
          size: [read(handle, 'width') * zoom, read(handle, 'height') * zoom],
          centre: [read(handle, 'x') + read(handle, 'width') / 2, read(handle, 'y') + read(handle, 'height') / 2],
        })),
        strokes: [stroke(`.${css}__selection`), stroke(`.${css}__draft`), stroke('pattern path')],
      };
    }, canvas.css);
    const close = (value: number, expected: number) => Math.abs(value - expected) <= expected / 100;
    const corners = [['nw', x, y], ['ne', x + w, y], ['sw', x, y + h], ['se', x + w, y + h]] as const;
    const grid = canvas.screen === 'wireframes' ? 0.5 : 0.6;
    const zooms: number[] = [];
    for (const clicks of [['-1'], ['1', '1', '1']]) {
      for (const click of clicks) await page.locator(`[data-zoom="${click}"]`).click();
      const { zoom, handles, strokes } = await drawn();
      zooms.push(zoom);
      assert.ok(Math.abs(zoom - 1) > 0.05, `${zoom}`);
      assert.equal(handles.length, 4);
      for (const [index, [corner, cx, cy]] of corners.entries()) {
        const handle = handles[index]!;
        assert.equal(handle.corner, corner);
        assert.ok(close(handle.size[0]!, 10) && close(handle.size[1]!, 10), `${corner} ${handle.size} at ${zoom}`);
        assert.ok(Math.abs(handle.centre[0]! - cx) < 0.01 && Math.abs(handle.centre[1]! - cy) < 0.01, `${corner} ${handle.centre} at ${zoom}`);
      }
      for (const [index, expected] of [2, 1.5, grid].entries()) assert.ok(close(strokes[index]!, expected), `${strokes} at ${zoom}`);
    }
    assert.ok(zooms[1]! > zooms[0]! * 1.5, `${zooms}`);
    assert.deepEqual(problems, []);
  });

  test('today: a pointer cancelled does not end a gesture, which goes on following it (DT-183)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const [cx, cy] = centre(canvas.box);
    await page.mouse.move(...(await at(page, cx, cy)));
    await page.mouse.down();
    await page.mouse.move(...(await at(page, cx + 40, cy + 48)));
    assert.deepEqual(await placeOf(page), [x + 40, y + 48, w, h]);
    await page.locator(`.${canvas.css}__canvas`).dispatchEvent('pointercancel', { bubbles: true, pointerId: 1 });
    await page.mouse.move(...(await at(page, cx + 80, cy + 96)));
    assert.deepEqual(await placeOf(page), [x + 80, y + 96, w, h]);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('the text of an element is typed into it, and one step takes the typing back', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await select(page);
    const field = page.locator(`.${canvas.css}__inspector ${canvas.textField}`);
    const before = await field.inputValue();
    await field.press('End');
    await page.keyboard.type(' more');
    assert.equal(await unsaved(page), true);
    await field.blur();
    assert.equal(await page.locator(`.${canvas.css}__inspector ${canvas.textField}`).inputValue(), `${before} more`);
    await page.locator('[data-undo]').click();
    assert.equal(await page.locator(`.${canvas.css}__inspector ${canvas.textField}`).inputValue(), before);
    assert.equal(await disabled(page, 'undo'), true);
    assert.deepEqual(problems, []);
  });
}
