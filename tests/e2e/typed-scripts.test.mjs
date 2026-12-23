// A design with TypeScript scripts, through the real server and command line: the panel of a source that does not compile shows
// in a browser and in the output of `shoot` (which ends), `check` reports the type errors (and ends), and a design in
// JavaScript never loads the typescript package.
// The browser tests need Chrome or Edge (or DESIGN_BROWSER); without one they are skipped with that reason.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { launchChromium } from '../../dist/toolkit/tools/details/browser/playwright.mjs';
import { makeDesignCopy, runCli, startToolkit } from './helpers/design-fixture.mjs';

const NO_BROWSER = 'no Chrome or Edge on this machine (set DESIGN_BROWSER to a Chromium-based browser)';
const BROKEN = 'export function greet() {}\nexport const b = ;\n';
const PROBLEM = 'ui/pages/home/helper.ts:2: Expression expected.';
const BUTTON_PROBLEM = 'ui/components/button/button.ts:1: Expression expected.';

describe('scripts that do not compile', () => {
  const state = {};
  before(() => {
    Object.assign(state, makeDesignCopy());
    const home = join(state.dir, 'ui', 'pages', 'home');
    writeFileSync(join(home, 'helper.ts'), BROKEN);
    // imported by name: without the names of the module that stands for it, no module of the page would run
    writeFileSync(join(home, 'page.js'), "import { greet } from './helper.js';\ngreet();\n");
    rmSync(join(state.dir, 'ui', 'components', 'button', 'button.js'));
    writeFileSync(join(state.dir, 'ui', 'components', 'button', 'button.ts'), 'const a = ;\n');
  });
  after(() => state.cleanup());

  test('the page shows the panel with each file, line and message', async (t) => {
    let browser;
    try {
      browser = await launchChromium(chromium, process.env);
    } catch (error) {
      if (!error.message.includes('No Chrome or Edge found')) throw error;
      return t.skip(NO_BROWSER);
    }
    const toolkit = await startToolkit(state.dir);
    try {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${toolkit.port}/pages/home/`);
      await page.waitForSelector('#dezaign-script-error p:nth-of-type(2)', { timeout: 20000 });
      const lines = await page.locator('#dezaign-script-error p').allTextContents();
      assert.deepEqual(lines.sort(), [BUTTON_PROBLEM, PROBLEM]);
      assert.equal(await page.locator('#dezaign-script-error').getAttribute('role'), 'alert');
    } finally {
      await browser.close();
      await toolkit.stop();
    }
  });

  test('shoot prints the problems as warnings of the page, takes its picture and ends', (t) => {
    const result = runCli(['shoot', 'pages/home', '--lang', 'en', '--viewport', 'mobile'], { content: state.dir });
    if (result.status !== 0 && result.stderr.includes('No Chrome or Edge found')) return t.skip(NO_BROWSER);
    assert.deepEqual([result.status, result.stderr], [0, '']);
    const lines = result.stdout.split('\n');
    for (const problem of [PROBLEM, BUTTON_PROBLEM]) assert.equal(lines.filter((line) => line === `  pages/home: ${problem}`).length, 3, result.stdout);
    assert.equal(lines.at(-2), '3 screenshot(s) in content/ui/screenshots/ and content/architecture/screenshots/');
  });
});

describe('the types of a design, by the check command', () => {
  const NO_SHOTS = 'warning: no content/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design\n';

  test('a type error, an import written .ts and a type imported without import type are errors, and the command ends', () => {
    const copy = makeDesignCopy();
    try {
      const home = join(copy.dir, 'ui', 'pages', 'home');
      writeFileSync(join(home, 'names.ts'), 'export type Name = string;\nexport const name: Name = 1;\n');
      writeFileSync(join(home, 'mistakes.ts'), "import { name } from './names.ts';\nimport { Name } from './names.js';\nexport const a: Name = name;\n");
      // a run that does not end has no status: the type checker must be closed
      assert.deepEqual(runCli(['check'], { content: copy.dir }), {
        status: 1,
        stdout: `${NO_SHOTS}error: ui/pages/home/mistakes.ts:1: An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled. (TS5097)
error: ui/pages/home/mistakes.ts:2: 'Name' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled. (TS1484)
error: ui/pages/home/names.ts:2: Type 'number' is not assignable to type 'string'. (TS2322)

3 error(s)
`,
        stderr: '',
      });
    } finally {
      copy.cleanup();
    }
  });
});

describe('the typescript package', () => {
  // says on the standard error (no backslash: NODE_OPTIONS reads it as an escape) each import of the package by the server
  const WATCH = "data:text/javascript,import{registerHooks}from'node:module';registerHooks({resolve(specifier,context,next){if(specifier.startsWith('typescript'))process.stderr.write('imported '+specifier+';');return next(specifier,context)}})";

  test('is never imported by the check of a design in JavaScript, and is by the one of a TypeScript source', () => {
    const copy = makeDesignCopy();
    const env = { NODE_OPTIONS: `--import "${WATCH}"` };
    try {
      const javaScript = runCli(['check'], { content: copy.dir, env });
      assert.deepEqual([javaScript.status, javaScript.stderr], [0, '']);
      writeFileSync(join(copy.dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');
      assert.equal(runCli(['check'], { content: copy.dir, env }).stderr, 'imported typescript/async;imported typescript/fs;');
    } finally {
      copy.cleanup();
    }
  });

  test('is never imported for a design in JavaScript, and is at the first TypeScript source asked', async () => {
    const copy = makeDesignCopy();
    const toolkit = await startToolkit(copy.dir, { env: { NODE_OPTIONS: `--import "${WATCH}"` } });
    try {
      for (const path of ['/pages/home/', '/pages/home/page.js', '/components/index.js', '/lib/runtime.js']) assert.equal((await toolkit.send('GET', path)).status, 200, path);
      assert.equal((await toolkit.send('GET', '/pages/home/none.js')).status, 404);
      assert.equal(toolkit.output().includes('imported '), false, toolkit.output());
      writeFileSync(join(copy.dir, 'ui', 'pages', 'home', 'helper.ts'), 'export const a: number = 1;\n');
      assert.equal((await toolkit.send('GET', '/pages/home/helper.js')).text, 'export const a = 1;\n');
      assert.match(toolkit.output(), /imported typescript\/async;/);
    } finally {
      await toolkit.stop();
      copy.cleanup();
    }
  });
});
