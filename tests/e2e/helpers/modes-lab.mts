// The page the details tests of the three modes open (screen-edit-details, -measure-details, -comment-mode-details): what
// the pages of the example design do not have (an SVG, a scrolled box, many text keys, deep nesting, plain boxes), and the
// tools to read whether an event was prevented or reached the page.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { prepareDesign } from './screens.mts';

export const LAB = '/pages/lab/?lang=en';

const nested = (depth: number): string => (depth ? `<div class="d${depth}">${nested(depth - 1)}</div>` : '<span class="leaf">A leaf text that is much too long to be listed</span>');

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page: lab</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="page.css" />
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="default">
    <main>
      <h1 class="lab__top">Top</h1>
      <p class="lab__end">End</p>
      <svg id="art" width="80" height="40" viewBox="0 0 80 40"><rect width="80" height="40"/></svg>
      <div class="lab__scroll"><p class="lab__inside">Inside</p><div class="lab__tall"></div></div>
      <ul class="lab__keys">
        <li data-i18n="home.title" data-i18n-attr="title:home.title; aria-label:home.add"></li>
        <li data-i18n="common.save"></li>
        <li data-i18n="common.cancel"></li>
        <li data-i18n="app.name"></li>
        <li data-i18n="nav.settings"></li>
        <li data-i18n="home.empty.title"></li>
        <li data-i18n="home.empty.hint"></li>
        <li data-i18n="settings.title"></li>
        <li data-i18n="home.list.label"></li>
      </ul>
      <div class="lab__plain">plain <b class="lab__child">child</b></div>
      <div class="lab__box">box</div>
      <div class="lab__even">even</div>
      <div class="lab__row lab__row--a lab__row--b">row</div>
      <div class="lab__pair"><span class="lab__left">l</span><span class="lab__right">r</span></div>
      <div class="lab__bad" data-i18n-attr=":orders.title">bad</div>
      <div class="lab__covered" hidden><p id="covered">Covered</p></div>
      ${nested(16)}
      <p class="lab__bottom">Bottom</p>
    </main>
  </body>
</html>
`;

const CSS = `.lab__top { margin: 0; }
.lab__end { width: 80px; margin: 0 0 0 auto; }
.lab__scroll { height: 60px; overflow: auto; }
.lab__inside { margin: 0; padding-top: 20px; }
.lab__tall { height: 300px; }
.lab__covered[hidden] { display: block !important; }
.lab__even { margin: 8px; padding: 4px; }
.lab__row { display: flex; width: 200px; background: var(--color-surface); border-radius: var(--radius-md); }
.lab__pair { display: flex; gap: var(--space-md); }
.lab__pair span { width: 40px; height: 20px; }
.lab__plain { width: 120px; margin: 0; padding: 0; }
.lab__box { display: flex; gap: var(--space-sm); width: 100px; height: 50px; margin: 1px 2px 3px 4px; padding: 5px 6px 7px 8px; border: 2px solid var(--color-accent); }
`;

// a page without <main>: a stylesheet of another origin before the shared one, elements without any class, a blank text
const BARE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page: bare</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="http://other.invalid/pages/bare/page.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <script type="module" src="/lib/runtime.js"></script>
  </head>
  <body data-states="default">
    <div><span id="deep">Deep</span></div>
    <p class="blank"> <b></b> </p>
    <p class="note">Bare</p>
  </body>
</html>
`;

export function prepareLab(dir: string): void {
  prepareDesign(dir);
  const folder = join(dir, 'ui/pages/lab');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'index.html'), PAGE);
  writeFileSync(join(folder, 'page.css'), CSS);
  mkdirSync(join(dir, 'ui/pages/bare'), { recursive: true });
  writeFileSync(join(dir, 'ui/pages/bare/index.html'), BARE);
}

/** Whether the drawing of an icon of the toolkit is the one /lib/ui.js gives for that name, for each element matched. */
export const drawnIcons = (page: Page, selector: string, name: string) => page.locator(selector).evaluateAll(async (elements, wanted) => {
  const { icon } = await import('/lib/ui.js' as string) as { icon: (name: string) => string };
  const box = document.createElement('div');
  box.innerHTML = icon(wanted);
  return elements.map((element) => element.querySelector('svg')!.innerHTML === box.querySelector('svg')!.innerHTML);
}, name);

/** The inline place and size of a box of the toolkit, from the corner of an element of the page, in pixels. */
export const fromCorner = (page: Page, box: string, element: string) => page.evaluate(([drawn, found]) => {
  const rect = document.querySelector(found!)!.getBoundingClientRect();
  const style = document.querySelector('.tk-host')!.shadowRoot!.querySelector<HTMLElement>(drawn!)!.style;
  return [parseFloat(style.left) - rect.left - scrollX, parseFloat(style.top) - rect.top - scrollY, parseFloat(style.width), parseFloat(style.height)].map(Math.round);
}, [box, element]);

/** Keeps whether each keydown was prevented once every listener ran, by key; the modifier keys are left out. */
export const watchKeys = (page: Page) => page.evaluate(() => {
  const seen: [string, boolean][] = [];
  (window as unknown as { seen: typeof seen }).seen = seen;
  addEventListener('keydown', (event) => {
    if (!['Control', 'Meta', 'Shift'].includes(event.key)) setTimeout(() => seen.push([event.key, event.defaultPrevented]));
  }, true);
});
export async function keysSeen(page: Page) {
  await page.evaluate(() => new Promise((done) => setTimeout(done)));
  return page.evaluate(() => (window as unknown as { seen: [string, boolean][] }).seen.splice(0));
}

/** Counts the events of a type that reach the document after the listeners of the capture phase. */
export const countAtDocument = (page: Page, type: string) => page.evaluate((name) => {
  const counter = window as unknown as { reached: number };
  counter.reached = 0;
  document.addEventListener(name, () => (counter.reached += 1));
}, type);
export const reached = (page: Page) => page.evaluate(() => (window as unknown as { reached: number }).reached);

export const styleOf = (page: Page, selector: string, ...properties: string[]) => page.locator(selector).first().evaluate((element, names) => names.map((name) => (element as HTMLElement).style.getPropertyValue(name)), properties);

/** Where an element is in the page, as a box of the toolkit writes it. */
export const placeOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return [`${rect.left + scrollX}px`, `${rect.top + scrollY}px`, `${rect.width}px`, `${rect.height}px`];
});
