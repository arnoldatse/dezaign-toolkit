// Screenshots of every scenario of screens.json, in every language and viewport.
//   npm run shoot                          everything
//   npm run shoot -- pages/home            one page (or components/button, spec, wireframes, wireframes/<id>, diagrams, diagrams/<id>)
//   npm run shoot -- client/web/pages/home  a page of a space (lib/spaces.js); client/web: everything of that space
//   npm run shoot -- pages/home --lang fr --viewport mobile
// Output: content/ui/screenshots/[<space>/]<pages/<id>|components/<id>|spec>/<scenario>.<lang>.<viewport>.png (the old ones of
// the target are replaced); a wireframe: content/ui/screenshots/wireframes/<id>.png, a diagram: content/architecture/screenshots/diagrams/<id>.png,
// its SVG image drawn at twice its size. Never committed (content/*/screenshots/* in .gitignore).
// Browser: playwright-core drives the installed Chrome, else Edge, else the executable in DESIGN_BROWSER. No download.
import { DESIGN_DIR } from './paths.mjs';
import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CONTENT, UI, startServer } from './serve.mjs';
import { listWireframes, readWireframe } from './wireframes-store.mjs';
import { renderSvg } from '../lib/core/wireframe.js';
import { listDiagrams, listShapes, readDiagram } from './diagrams-store.mjs';
import { renderSvg as renderDiagram } from '../lib/core/diagram.js';
import { legacy, toLegacy } from './legacy-error.mjs';
import { launchBrowser } from './browser-launch.mjs';
import { ARCHITECTURE_LAYOUT, LAYOUT, UI_LAYOUT } from './core/layout.mjs';
import {
  DEMO_PAGE, allTargets, cannotFocusError, chooseTargets, imageFile, imageSize, isComponentTarget, isFullRun, overflowLine, parseShootArguments,
  pictureNames, shotFileName, shotFolder, shotJobs, shotUrl, stepOf, summaryLine, warningLine,
} from './core/shots.mjs';

// What the browser does with the pictures (adapter details: they move to the Browser adapter in units 3a and 3b)
const MAX_TABS = 50; // the most Tab presses made to reach an element with the keyboard
const IMAGE_SCALE = 2; // the pixel ratio of the picture of a wireframe or a diagram (twice its size)
const fullPageOf = (scenario) => scenario.fullPage ?? true; // the whole page (the default) or only the window
const imageDocument = (svg) => `<!doctype html><html><body style="margin:0">${svg}</body></html>`; // the page that shows an SVG image alone

const WIREFRAMES = UI_LAYOUT.wireframes;
const DIAGRAMS = ARCHITECTURE_LAYOUT.diagrams;
const config = JSON.parse(await readFile(join(CONTENT, LAYOUT.designFile), 'utf8'));
const options = parseShootArguments(process.argv.slice(2));
// A free port chosen by the system: two designs can be shot at the same time
const server = await startServer(0);
const ORIGIN = `http://localhost:${server.address().port}`;
const browser = await launchBrowser();
let count = 0;
const here = (path) => join(CONTENT, ...path.split('/'));

try {
  for (const target of await targets()) {
    if (target.startsWith(`${WIREFRAMES}/`)) await shootImage(WIREFRAMES, target.slice(WIREFRAMES.length + 1), renderSvg(await readWireframe(target.slice(WIREFRAMES.length + 1))));
    else if (target.startsWith(`${DIAGRAMS}/`)) await shootImage(DIAGRAMS, target.slice(DIAGRAMS.length + 1), renderDiagram(await readDiagram(target.slice(DIAGRAMS.length + 1)), await listShapes()));
    else await shootTarget(target);
  }
  console.log(summaryLine(count, DESIGN_DIR));
} finally {
  await browser.close();
  server.close();
}

async function targets() {
  const wireframes = (await listWireframes()).map(({ id }) => id);
  const diagrams = (await listDiagrams()).map(({ id }) => id);
  // a space's own spec is shot when it has one
  const specs = [];
  for (const space of config.spaces ?? []) if (await readFile(join(UI, space.id, UI_LAYOUT.spec, 'screens.json')).catch(() => null)) specs.push(space.id);
  return legacy(() => chooseTargets(allTargets(config, specs, wireframes, diagrams), options.only, (config.spaces ?? []).map((space) => space.id)));
}

// A wireframe or a diagram: its image (the same SVG as the one next to its JSON) as a PNG, for an agent that reads images;
// one shot, whatever the languages and viewports
async function shootImage(kind, id, svg) {
  if (!isFullRun(options)) return;
  const [width, height] = imageSize(svg);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: IMAGE_SCALE });
  try {
    const page = await context.newPage();
    await page.setContent(imageDocument(svg));
    const file = here(imageFile(kind, id));
    await mkdir(dirname(file), { recursive: true });
    await page.locator('body > svg').screenshot({ path: file });
    count += 1;
  } finally {
    await context.close();
  }
}

async function shootTarget(path) {
  const folder = here(shotFolder(path));
  const scenarios = JSON.parse(await readFile(join(UI, path, 'screens.json'), 'utf8'));
  // A component is shot in its demo page unless the scenario names another file
  if (isComponentTarget(path)) scenarios.forEach((scenario) => (scenario.url ??= DEMO_PAGE));
  await mkdir(folder, { recursive: true });
  if (isFullRun(options)) await removeOldShots(folder);
  for (const { scenario, lang, viewport } of shotJobs(scenarios, config, options)) await shoot(path, scenario, lang, viewport, folder);
}

async function removeOldShots(folder) {
  await Promise.all(pictureNames(await readdir(folder)).map((file) => rm(join(folder, file))));
}

async function shoot(path, scenario, lang, viewport, folder) {
  const context = await browser.newContext({ viewport: config.viewports[viewport], reducedMotion: 'reduce', locale: lang });
  const page = await context.newPage();
  page.on('console', (message) => message.type() === 'warning' && console.log(warningLine(path, message.text())));
  try {
    await page.goto(shotUrl(ORIGIN, path, scenario, lang));
    await page.waitForSelector('html[data-ready="true"]', { timeout: 10000 });
    await page.evaluate(() => document.fonts.ready);
    for (const step of scenario.steps ?? []) await runStep(page, step);
    // A page wider than its viewport scrolls sideways on a phone: say so (the PNG would hide it by growing)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) console.log(overflowLine(path, scenario, lang, viewport, overflow));
    await page.screenshot({ path: join(folder, shotFileName(scenario, lang, viewport)), fullPage: fullPageOf(scenario), animations: 'disabled' });
    count += 1;
  } finally {
    await context.close();
  }
}

// A step: { click }, { hover }, { focus } (keyboard focus ring), { measure } (pins the measure overlay, needs "measure": true), { fill: [selector, text] }, { press: key }, { scroll: selector }, { wait: ms }
async function runStep(page, step) {
  const { kind, value } = legacy(() => stepOf(step));
  if (kind === 'click') return page.click(value);
  if (kind === 'hover') return page.hover(value);
  if (kind === 'focus') return focusWithKeyboard(page, value);
  if (kind === 'measure') return page.evaluate((selector) => window.designMeasure?.(selector), value);
  if (kind === 'fill') return page.fill(value[0], value[1]);
  if (kind === 'press') return page.keyboard.press(value);
  if (kind === 'scroll') return page.locator(value).scrollIntoViewIfNeeded();
  return page.waitForTimeout(value);
}

// Tabs until the element has the focus, so :focus-visible shows the ring as a keyboard user sees it.
async function focusWithKeyboard(page, selector) {
  for (let tab = 0; tab < MAX_TABS; tab += 1) {
    await page.keyboard.press('Tab');
    if (await page.locator(selector).evaluate((element) => element === document.activeElement)) return;
  }
  throw toLegacy(cannotFocusError(selector));
}
