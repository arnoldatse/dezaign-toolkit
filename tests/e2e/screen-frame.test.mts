// The frame screen as it behaves today (DT-19b, P0): the device per platform, the breakpoints, the size and its bounds,
// rotate, the steppers, the zoom, the handle, the page shown and what the address says. It writes nothing. The tests need
// Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { changeDesign, get, markupOf, openScreen, originOf, pauseClock, prepareDesign, useScreens, waitForPageError } from './helpers/screens.mts';

describe('the frame screen', () => {
  const world = useScreens(prepareDesign);

  async function open(query = '?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, `/frame/${query}`, before);
    const { page } = opened;
    await page.locator('[data-shell-appearance]').waitFor();
    // drawn: the page is loaded in the device, and the device was fitted two frames after the load of the screen
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
    return opened;
  }
  const size = async (page: Page) => [await page.locator('[data-w]').inputValue(), await page.locator('[data-h]').inputValue()].map(Number);
  const zoom = (page: Page) => page.locator('.tk-frame__zoom-value').textContent();
  const caption = (page: Page) => page.locator('.tk-frame__caption').textContent();
  const address = (page: Page) => page.locator('.tk-frame__address').textContent();
  const device = (page: Page) => page.locator('[data-devices] [aria-pressed="true"]').getAttribute('data-value');
  const breakpoint = (page: Page) => page.locator('.tk-frame__bp[aria-pressed="true"]').evaluateAll((nodes) => nodes.map((node) => node.firstChild!.textContent));
  const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
  async function type(page: Page, axis: 'w' | 'h', value: string) {
    const field = page.locator(`[data-${axis}]`);
    await field.fill(value);
    await field.press('Enter');
  }

  test('the data requests are those of the shell; the first page is shown in a browser at 1440 × 900, fitted', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    assert.deepEqual(requests, ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'].map(get));
    assert.equal(await device(page), 'browser');
    assert.deepEqual(await size(page), [1440, 900]);
    assert.equal(await zoom(page), '53%');
    assert.equal(await caption(page), '1440 × 900 · xl');
    assert.equal(await page.locator('.tk-frame__screen').getAttribute('src'), '/pages/home/?lang=en&toolbar=collapsed');
    assert.equal(await address(page), `${world.toolkit.host}/pages/home/`);
    assert.deepEqual(params(page), { lang: 'en', page: '/pages/home/', device: 'browser', w: '1440', h: '900' });
    assert.equal(await page.locator('.tk-design-tree__item[aria-current="page"]').getAttribute('href'), '/pages/home/?lang=en');
    assert.deepEqual(problems, []);
  });

  test('the default device follows the platform, and an unknown one asked is a browser', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const seen: unknown[] = [];
    for (const platform of ['mobile', 'desktop', undefined]) {
      const opened = await open('?lang=en', async (p) => { await changeDesign(p, (design) => {
        if (platform) design.platform = platform as 'web' | 'mobile' | 'desktop';
        else delete design.platform;
      }); });
      seen.push([await device(opened.page), ...await size(opened.page)]);
      assert.deepEqual(opened.problems, []);
      await opened.page.close();
    }
    assert.deepEqual(seen, [['phone', 390, 844], ['window', 1280, 800], ['browser', 1440, 900]]);
    const unknown = await open('?lang=en&device=watch');
    assert.equal(await device(unknown.page), 'browser');
    assert.deepEqual(unknown.problems, []);
  });

  test('the address gives the page, the device and the size, which is not bounded', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en&page=/pages/orders/&device=phone&w=100&h=abc');
    assert.equal(await device(page), 'phone');
    assert.deepEqual(await size(page), [100, 844]);
    assert.equal(await page.locator('.tk-frame__screen').getAttribute('src'), '/pages/orders/?lang=en&toolbar=collapsed');
    assert.deepEqual(problems, []);
  });

  test('a device picked gives its size, fitted; a window says the project and the page', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const seen: unknown[] = [];
    for (const id of ['phone', 'tablet', 'window']) {
      await page.locator(`[data-devices] [data-value="${id}"]`).click();
      seen.push([await device(page), ...await size(page), await zoom(page), await page.locator('.tk-frame__device').getAttribute('data-kind')]);
    }
    assert.deepEqual(seen, [['phone', 390, 844, '55%', 'phone'], ['tablet', 820, 1180, '40%', 'tablet'], ['window', 1280, 800, '59%', 'window']]);
    // the address is written at the next load of the page
    await page.locator('.tk-design-tree__item[href="/pages/settings/?lang=en"]').click();
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent === 'My application · settings');
    assert.deepEqual(problems, []);
  });

  test('a breakpoint sets the width; the one of the width is pressed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.deepEqual(await page.locator('.tk-frame__bp').allTextContents(), ['xs375', 'sm576', 'md768', 'lg1024', 'xl1280', 'xxl1536', 'fhd1920', 'qhd2560', 'uhd3840']);
    await page.locator('.tk-frame__bp[data-width="768"]').click();
    assert.deepEqual(await size(page), [768, 900]);
    assert.deepEqual(await breakpoint(page), ['md']);
    assert.equal(await caption(page), '768 × 900 · md');
    // under the first one, the first one
    await type(page, 'w', '300');
    assert.deepEqual(await breakpoint(page), ['xs']);
    assert.deepEqual(problems, []);
  });

  test('the breakpoints of design.json replace the usual ones, sorted', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await changeDesign(p, (design) => (design.breakpoints = { wide: 1000, small: 0 })); });
    assert.deepEqual(await page.locator('.tk-frame__bp').allTextContents(), ['small0', 'wide1000']);
    assert.equal(await caption(page), '1440 × 900 · wide');
    assert.deepEqual(problems, []);
  });

  test('a design.json without breakpoints has the usual ones', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await changeDesign(p, (design) => delete design.breakpoints); });
    assert.deepEqual(await page.locator('.tk-frame__bp').allTextContents(), ['xs375', 'sm576', 'md768', 'lg1024', 'xl1280', 'xxl1536', 'fhd1920', 'qhd2560', 'uhd3840']);
    assert.equal(await caption(page), '1440 × 900 · xl');
    assert.deepEqual(problems, []);
  });

  test('today: no breakpoint at all stops the screen (DT-133)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/frame/?lang=en', async (p) => { await changeDesign(p, (design) => (design.breakpoints = {})); });
    await waitForPageError(page, problems);
    assert.equal(await caption(page), '');
    await page.waitForTimeout(500);
    // once by the load of the screen, again by each fit that follows
    assert.deepEqual([...new Set(problems)], [`pageerror: Cannot read properties of undefined (reading '0')`]);
  });

  test('a size typed is kept within 240 and 3840 wide, 240 and 2160 high', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const seen: number[][] = [];
    for (const [axis, value] of [['w', '99999'], ['w', '1'], ['h', '99999'], ['h', '1'], ['w', '500.6'], ['w', 'abc']] as const) {
      await type(page, axis, value);
      seen.push(await size(page));
    }
    assert.deepEqual(seen, [[3840, 900], [240, 900], [240, 2160], [240, 240], [501, 240], [501, 240]]);
    assert.deepEqual(problems, []);
  });

  test('the arrows of the keyboard in a field step 1, 10 with Shift, 100 by page, from what is typed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const field = page.locator('[data-w]');
    const seen: number[] = [];
    for (const key of ['ArrowUp', 'ArrowDown', 'Shift+ArrowUp', 'PageUp', 'PageDown', 'Shift+PageUp', 'Shift+ArrowDown']) {
      await field.press(key);
      seen.push((await size(page))[0]!);
    }
    assert.deepEqual(seen, [1441, 1440, 1450, 1550, 1450, 1550, 1540]);
    await field.fill('800');
    await field.press('ArrowUp');
    assert.deepEqual(await size(page), [801, 900]);
    assert.deepEqual(problems, []);
  });

  test('rotate swaps the sides and fits', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en&device=phone');
    await page.locator('[data-rotate]').click();
    assert.deepEqual(await size(page), [844, 390]);
    assert.equal(await zoom(page), '100%');
    assert.deepEqual(problems, []);
  });

  test('an arrow button steps once, then repeats while held; the pointer leaving stops it', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pauseClock(page);
    const wider = page.locator('[data-step="w:1"]');
    await wider.hover();
    await page.mouse.down();
    assert.deepEqual(await size(page), [1441, 900]);
    await page.clock.runFor(399);
    assert.deepEqual(await size(page), [1441, 900]);
    await page.clock.runFor(1);
    assert.deepEqual(await size(page), [1442, 900]);
    await page.clock.runFor(100);
    assert.deepEqual(await size(page), [1444, 900]);
    await page.mouse.up();
    await page.clock.runFor(1000);
    assert.deepEqual(await size(page), [1444, 900]);
    await page.mouse.down();
    await page.mouse.move(0, 0);
    await page.clock.runFor(1000);
    assert.deepEqual(await size(page), [1445, 900]);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('an arrow button steps 10 with Shift, and once when used from the keyboard', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('[data-step="h:-1"]').click({ modifiers: ['Shift'] });
    assert.deepEqual(await size(page), [1440, 890]);
    await page.locator('[data-step="h:1"]').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await size(page), [1440, 891]);
    await page.keyboard.press('Space');
    assert.deepEqual(await size(page), [1440, 892]);
    assert.deepEqual(problems, []);
  });

  test('the zoom buttons multiply by 1.2 between 10 % and 200 %; Fit fits again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-frame__bar [data-zoom="1"]').click();
    assert.equal(await zoom(page), '63%');
    for (let index = 0; index < 8; index += 1) await page.locator('.tk-frame__bar [data-zoom="1"]').click();
    assert.equal(await zoom(page), '200%');
    await page.locator('.tk-frame__bar [data-zoom="0"]').click();
    assert.equal(await zoom(page), '53%');
    for (let index = 0; index < 12; index += 1) await page.locator('.tk-frame__bar [data-zoom="-1"]').click();
    assert.equal(await zoom(page), '10%');
    assert.deepEqual(problems, []);
  });

  test('the handle resizes by the pointer, divided by the zoom, and by the arrows by 10 px', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const handle = page.locator('.tk-frame__handle');
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.equal(await page.locator('.tk-frame__screen').evaluate((frame) => (frame as HTMLElement).style.pointerEvents), 'none');
    await page.mouse.move(x - 52, y - 26);
    await page.mouse.up();
    assert.deepEqual(await size(page), [1341, 851]);
    assert.equal(await zoom(page), '53%');
    assert.equal(await page.locator('.tk-frame__screen').evaluate((frame) => (frame as HTMLElement).style.pointerEvents), '');
    await page.mouse.move(x, y + 100);
    assert.deepEqual(await size(page), [1341, 851]);
    await handle.focus();
    const seen: number[][] = [];
    for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
      await page.keyboard.press(key);
      seen.push(await size(page));
    }
    assert.deepEqual(seen, [[1331, 851], [1331, 841], [1341, 841], [1341, 851]]);
    assert.deepEqual(problems, []);
  });

  test('the handle keeps the size within 240 and 3840 wide, 240 and 2160 high, by the pointer', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const box = (await page.locator('.tk-frame__handle').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 3000, y + 2000);
    assert.deepEqual(await size(page), [3840, 2160]);
    await page.mouse.move(x - 1000, y - 1000);
    assert.deepEqual(await size(page), [240, 240]);
    await page.mouse.up();
    assert.deepEqual(problems, []);
  });

  test('the handle keeps the size within the same bounds by the arrows', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const seen: number[][] = [];
    for (const [axis, typed, key] of [['w', '3835', 'ArrowRight'], ['w', '245', 'ArrowLeft'], ['h', '2155', 'ArrowDown'], ['h', '245', 'ArrowUp']] as const) {
      await type(page, axis, typed);
      await page.locator('.tk-frame__handle').press(key);
      await page.locator('.tk-frame__handle').press(key);
      seen.push(await size(page));
    }
    assert.deepEqual(seen, [[3840, 900], [240, 900], [240, 2160], [240, 240]]);
    assert.deepEqual(problems, []);
  });

  test('the markup of the bar and of the device', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en&device=window');
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent === 'My application · home');
    assert.equal(await markupOf(page, '.tk-frame__bar'), BAR_MARKUP);
    assert.equal(await markupOf(page, '.tk-frame__device'), DEVICE_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('a page opened from the sidebar is shown in the device, and followed when it navigates', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator('.tk-design-tree__item[href="/pages/settings/?lang=en"]').click();
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent!.endsWith('/pages/settings/'));
    assert.equal(new URL(page.url()).pathname, '/frame/');
    assert.equal(params(page).page, '/pages/settings/');
    assert.equal(await page.locator('.tk-design-tree__item[aria-current="page"]').getAttribute('href'), '/pages/settings/?lang=en');
    await page.locator('.tk-frame__screen').evaluate((frame, url) => ((frame as HTMLIFrameElement).contentWindow!.location.href = url), `${originOf(world)}/pages/orders/?lang=en`);
    await page.waitForFunction(() => document.querySelector('.tk-frame__address')!.textContent!.endsWith('/pages/orders/'));
    assert.equal(params(page).page, '/pages/orders/');
    assert.equal(await page.locator('.tk-design-tree__item[aria-current="page"]').getAttribute('href'), '/pages/orders/?lang=en');
    assert.deepEqual(problems, []);
  });

  test('a design with no page nor component shows the spec', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => { await changeDesign(p, (design) => Object.assign(design, { pages: [], components: [], spaces: [] })); });
    assert.equal(params(page).page, '/spec/');
    assert.equal(await page.locator('.tk-frame__screen').getAttribute('src'), '/spec/?lang=en&toolbar=collapsed');
    assert.deepEqual(problems, []);
  });

  test('a resize of the window fits the device again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en&device=phone');
    assert.equal(await zoom(page), '55%');
    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.waitForFunction(() => document.querySelector('.tk-frame__zoom-value')!.textContent === '100%');
    assert.deepEqual(problems, []);
  });
});

const BAR_MARKUP = `div.tk-frame__bar
  div.tk-segmented.tk-segmented--md.tk-segmented--icons[aria-label=Device][data-devices][role=group]
    button.tk-segmented__option[aria-label=Phone][aria-pressed=false][data-value=phone][title=Phone][type=button]
      svg.tk-icon.tk-icon--md #uj39i5
    button.tk-segmented__option[aria-label=Tablet][aria-pressed=false][data-value=tablet][title=Tablet][type=button]
      svg.tk-icon.tk-icon--md #1rb8mlu
    button.tk-segmented__option[aria-label=Desktop application window][aria-pressed=true][data-value=window][title=Desktop application window][type=button]
      svg.tk-icon.tk-icon--md #mcmmoq
    button.tk-segmented__option[aria-label=Browser][aria-pressed=false][data-value=browser][title=Browser][type=button]
      svg.tk-icon.tk-icon--md #1obggp8
  span.tk-divider
  div.tk-frame__breakpoints[aria-label=Breakpoints][role=group]
    button.tk-frame__bp[aria-pressed=false][data-width=375][type=button]
      "xs"
      span
        "375"
    button.tk-frame__bp[aria-pressed=false][data-width=576][type=button]
      "sm"
      span
        "576"
    button.tk-frame__bp[aria-pressed=false][data-width=768][type=button]
      "md"
      span
        "768"
    button.tk-frame__bp[aria-pressed=false][data-width=1024][type=button]
      "lg"
      span
        "1024"
    button.tk-frame__bp[aria-pressed=true][data-width=1280][type=button]
      "xl"
      span
        "1280"
    button.tk-frame__bp[aria-pressed=false][data-width=1536][type=button]
      "xxl"
      span
        "1536"
    button.tk-frame__bp[aria-pressed=false][data-width=1920][type=button]
      "fhd"
      span
        "1920"
    button.tk-frame__bp[aria-pressed=false][data-width=2560][type=button]
      "qhd"
      span
        "2560"
    button.tk-frame__bp[aria-pressed=false][data-width=3840][type=button]
      "uhd"
      span
        "3840"
  div.tk-frame__size
    span.tk-frame__stepper
      input.tk-input.tk-input--sm.tk-frame__number.tk-mono[aria-label=Width][data-w][inputmode=numeric][title=↑ ↓: 1 px · Shift: 10 px · Page Up / Page Down: 100 px]
      span.tk-frame__steps
        button.tk-frame__step[aria-label=Wider (Shift: 10 px)][data-step=w:1][tabindex=-1][title=Wider (Shift: 10 px)][type=button]
          svg.tk-icon.tk-icon--sm #11rn5ea
        button.tk-frame__step[aria-label=Narrower (Shift: 10 px)][data-step=w:-1][tabindex=-1][title=Narrower (Shift: 10 px)][type=button]
          svg.tk-icon.tk-icon--sm #19bqrrb
    span.tk-text-muted
      "×"
    span.tk-frame__stepper
      input.tk-input.tk-input--sm.tk-frame__number.tk-mono[aria-label=Height][data-h][inputmode=numeric][title=↑ ↓: 1 px · Shift: 10 px · Page Up / Page Down: 100 px]
      span.tk-frame__steps
        button.tk-frame__step[aria-label=Taller (Shift: 10 px)][data-step=h:1][tabindex=-1][title=Taller (Shift: 10 px)][type=button]
          svg.tk-icon.tk-icon--sm #11rn5ea
        button.tk-frame__step[aria-label=Shorter (Shift: 10 px)][data-step=h:-1][tabindex=-1][title=Shorter (Shift: 10 px)][type=button]
          svg.tk-icon.tk-icon--sm #19bqrrb
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Rotate][data-rotate][title=Rotate][type=button]
      svg.tk-icon.tk-icon--md #1gurm02
  div.tk-frame__zoom
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Zoom out][data-zoom=-1][title=Zoom out][type=button]
      svg.tk-icon.tk-icon--md #yijmf8
    output.tk-mono.tk-text-secondary.tk-frame__zoom-value
      "59%"
    button.tk-button.tk-button--ghost.tk-button--sm.tk-button--icon[aria-label=Zoom in][data-zoom=1][title=Zoom in][type=button]
      svg.tk-icon.tk-icon--md #oywmdx
    button.tk-button.tk-button--quiet.tk-button--sm[data-zoom=0][type=button]
      svg.tk-icon.tk-icon--md #r0rpnb
      span.tk-button__label
        "Fit"`;

const DEVICE_MARKUP = `figure.tk-frame__device[data-kind=window]
  div.tk-frame__chrome
    span.tk-frame__dots[aria-hidden=true]
      i
      i
      i
    span.tk-frame__address.tk-mono
      "My application · home"
  span.tk-frame__notch[aria-hidden=true]
  iframe.tk-frame__screen[data-tt-attr=title:frame.screen][src=/pages/home/?lang=en&toolbar=collapsed][title=Design page]
  button.tk-frame__handle[aria-label=Drag to resize (or arrow keys)][data-tt-attr=aria-label:frame.resize; title:frame.resize][title=Drag to resize (or arrow keys)][type=button]
  figcaption.tk-frame__caption.tk-mono
    "1280 × 800 · xl"`;
