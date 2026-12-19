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
import { chromium } from 'playwright-core';
import { CONTENT, ROOT, SHOTS, UI, startServer } from './serve.mjs';
import { listWireframes, readWireframe } from './wireframes-store.mjs';
import { renderSvg } from '../lib/core/wireframe.js';
import { listDiagrams, listShapes, readDiagram } from './diagrams-store.mjs';
import { renderSvg as renderDiagram } from '../lib/core/diagram.js';
import { dirOf, spaceOf } from '../lib/core/spaces.js';

const config = JSON.parse(await readFile(join(CONTENT, 'design.json'), 'utf8'));
const options = parseArguments(process.argv.slice(2));
// A free port chosen by the system: two designs can be shot at the same time
const server = await startServer(0);
const PORT = server.address().port;
const browser = await launchBrowser();
let count = 0;

try {
  for (const target of await targets()) {
    if (target.startsWith('wireframes/')) await shootImage('wireframes', target.slice('wireframes/'.length), renderSvg(await readWireframe(target.slice('wireframes/'.length))));
    else if (target.startsWith('diagrams/')) await shootImage('diagrams', target.slice('diagrams/'.length), renderDiagram(await readDiagram(target.slice('diagrams/'.length)), await listShapes()));
    else await shootTarget(target);
  }
  console.log(`${count} screenshot(s) in ${DESIGN_DIR}/ui/screenshots/ and ${DESIGN_DIR}/architecture/screenshots/`);
} finally {
  await browser.close();
  server.close();
}

function parseArguments(args) {
  const options = { only: null, lang: null, viewport: null };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--lang') options.lang = args[++index];
    else if (args[index] === '--viewport') options.viewport = args[++index];
    else options.only = args[index].replace(/\/$/, '');
  }
  return options;
}

async function targets() {
  const wireframes = (await listWireframes()).map(({ id }) => `wireframes/${id}`);
  const diagrams = (await listDiagrams()).map(({ id }) => `diagrams/${id}`);
  // a space's own spec is shot when it has one
  const specs = [];
  for (const space of config.spaces ?? []) if (await readFile(join(UI, space.id, 'spec', 'screens.json')).catch(() => null)) specs.push(`${space.id}/spec`);
  const all = [
    ...config.pages.map((page) => `${dirOf(spaceOf(page))}pages/${page.id}`),
    ...config.components.map((component) => `${dirOf(spaceOf(component))}components/${component.id}`),
    'spec',
    ...specs,
    ...wireframes,
    ...diagrams,
  ];
  const spaceAsked = (config.spaces ?? []).some((space) => space.id === options.only);
  const chosen = all.filter((path) => !options.only || options.only === path || ((['wireframes', 'diagrams'].includes(options.only) || spaceAsked) && path.startsWith(`${options.only}/`)));
  if (!chosen.length) throw new Error(`Unknown target ${options.only}: use [<space>/]pages/<id>, [<space>/]components/<id>, [<space>/]spec, a space, wireframes, wireframes/<id>, diagrams or diagrams/<id>`);
  return chosen;
}

// A wireframe or a diagram: its image (the same SVG as the one next to its JSON) as a PNG, for an agent that reads images;
// one shot, whatever the languages and viewports
async function shootImage(kind, id, svg) {
  if (options.lang || options.viewport) return;
  const [width, height] = [Number(svg.match(/width="(\d+)"/)[1]), Number(svg.match(/height="(\d+)"/)[1])];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
    const file = join(SHOTS[kind], kind, `${id}.png`);
    await mkdir(dirname(file), { recursive: true });
    await page.locator('body > svg').screenshot({ path: file });
    count += 1;
  } finally {
    await context.close();
  }
}

async function launchBrowser() {
  if (process.env.DESIGN_BROWSER) return chromium.launch({ executablePath: process.env.DESIGN_BROWSER });
  for (const channel of ['chrome', 'msedge']) {
    const browser = await chromium.launch({ channel }).catch(() => null);
    if (browser) return browser;
  }
  throw new Error('No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
}

async function shootTarget(path) {
  const folder = join(UI, 'screenshots', path);
  const scenarios = JSON.parse(await readFile(join(UI, path, 'screens.json'), 'utf8'));
  // A component is shot in its demo page unless the scenario names another file
  if (/(^|\/)components\//.test(path)) scenarios.forEach((scenario) => (scenario.url ??= 'demo.html'));
  await mkdir(folder, { recursive: true });
  if (!options.lang && !options.viewport) await removeOldShots(folder);
  for (const scenario of scenarios) {
    for (const lang of pick(config.languages, options.lang)) {
      for (const viewport of pick(scenario.viewports ?? Object.keys(config.viewports), options.viewport)) {
        await shoot(path, scenario, lang, viewport, folder);
      }
    }
  }
}

function pick(values, only) {
  return only ? values.filter((value) => value === only) : values;
}

async function removeOldShots(folder) {
  const files = await readdir(folder);
  await Promise.all(files.filter((file) => file.endsWith('.png')).map((file) => rm(join(folder, file))));
}

async function shoot(path, scenario, lang, viewport, folder) {
  const context = await browser.newContext({ viewport: config.viewports[viewport], reducedMotion: 'reduce', locale: lang });
  const page = await context.newPage();
  page.on('console', (message) => message.type() === 'warning' && console.log(`  ${path}: ${message.text()}`));
  try {
    const url = new URL(`/${path}/${scenario.url ?? ''}`, `http://localhost:${PORT}`);
    url.searchParams.set('lang', lang);
    url.searchParams.set('state', scenario.state ?? 'default');
    url.searchParams.set('shot', '1');
    if (scenario.measure) url.searchParams.set('measure', '1');
    await page.goto(url.href);
    await page.waitForSelector('html[data-ready="true"]', { timeout: 10000 });
    await page.evaluate(() => document.fonts.ready);
    for (const step of scenario.steps ?? []) await runStep(page, step);
    // A page wider than its viewport scrolls sideways on a phone: say so (the PNG would hide it by growing)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) console.log(`  OVERFLOW ${path} ${scenario.name} ${lang} ${viewport}: ${overflow}px wider than the viewport`);
    const file = join(folder, `${scenario.name}.${lang}.${viewport}.png`);
    await page.screenshot({ path: file, fullPage: scenario.fullPage ?? true, animations: 'disabled' });
    count += 1;
  } finally {
    await context.close();
  }
}

// A step: { click }, { hover }, { focus } (keyboard focus ring), { measure } (pins the measure overlay, needs "measure": true), { fill: [selector, text] }, { press: key }, { scroll: selector }, { wait: ms }
async function runStep(page, step) {
  if (step.click) return page.click(step.click);
  if (step.hover) return page.hover(step.hover);
  if (step.focus) return focusWithKeyboard(page, step.focus);
  if (step.measure) return page.evaluate((selector) => window.designMeasure?.(selector), step.measure);
  if (step.fill) return page.fill(step.fill[0], step.fill[1]);
  if (step.press) return page.keyboard.press(step.press);
  if (step.scroll) return page.locator(step.scroll).scrollIntoViewIfNeeded();
  if (step.wait) return page.waitForTimeout(step.wait);
  throw new Error(`Unknown step ${JSON.stringify(step)}`);
}

// Tabs until the element has the focus, so :focus-visible shows the ring as a keyboard user sees it.
async function focusWithKeyboard(page, selector) {
  for (let tab = 0; tab < 50; tab += 1) {
    await page.keyboard.press('Tab');
    if (await page.locator(selector).evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Could not reach ${selector} with Tab`);
}
