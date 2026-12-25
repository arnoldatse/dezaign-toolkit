// The public addresses /lib/<name>.js (ADR-0001 D4): each one is served, and in the browser each façade gives the objects of
// its module, under the names it gave before the module moved (CR-45). The tests need Chrome or Edge (or DESIGN_BROWSER).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { ROOT } from './helpers/design-fixture.mts';
import { openScreen, originOf, useScreens } from './helpers/screens.mts';

const ADDRESSES = ['runtime', 'component', 'interact', 'dom', 'spaces', 'wireframe', 'diagram', 'markdown', 'anchor', 'ui', 'toolkit-i18n', 'board', 'tokens'];

// each façade with its module, and the names it gives; `runtime`, `board` and `interact` are modules of their own
const FACADES: [name: string, target: string, names: string[] | null][] = [
  ['component', 'details/dom/component', ['defineComponent']],
  ['dom', 'details/dom/dom', ['copy', 'element']],
  ['anchor', 'details/dom/anchor', ['anchorOf', 'componentOf', 'elementOf', 'markerBefore']],
  ['ui', 'details/dom/ui', ['ICONS', 'TONE', 'appearance', 'applyAppearance', 'badge', 'button', 'closeModeButton', 'confirmDialog', 'dialogField', 'esc', 'formatDate', 'icon', 'infoDialog', 'onSegmented', 'promptDialog', 'segmented', 'setUiRoot', 'toast']],
  ['toolkit-i18n', 'details/dom/toolkit-i18n', ['TOOLKIT_LANGUAGES', 'toolkitLanguage', 'translateTooling', 'tt']],
  ['tokens', 'details/dom/tokens', ['readSheet', 'readTokens', 'resolveToken', 'tokenIndex', 'tokenKind']],
  ['shell', 'details/dom/shell', ['PARTS', 'comments', 'config', 'designLanguage', 'enabledParts', 'hiddenParts', 'items', 'openCount', 'shownParts', 'spaceTitle', 'spaces', 'specs', 'startShell']],
  ['folders', 'details/dom/folders', ['askTitleAndFolder', 'cleanId', 'folderHeadHtml', 'folderOf', 'folderTreeHtml', 'listFolders', 'nameOf', 'startFolders']],
  ['ui-host', 'details/dom/ui-host', ['closePanel', 'isTool', 'openPanel', 'panelOf', 'stylesReady', 'ui']],
  ['toolbar-shortcuts', 'details/dom/toolbar-shortcuts', ['SHORTCUTS', 'shortcutsTable']],
  ['spaces', 'core/spaces', null],
  ['wireframe', 'core/wireframe', null],
  ['diagram', 'core/diagram', null],
  ['markdown', 'core/markdown', null],
];

/** The names of the sources of toolkit/lib whose only code is `export * from './…'`. */
function facadeSources(): string[] {
  const folder = join(ROOT, 'toolkit', 'lib');
  return readdirSync(folder)
    .filter((file) => file.endsWith('.ts'))
    .filter((file) => /^export \* from '\.\/[^']+';$/.test(readFileSync(join(folder, file), 'utf8').replace(/^\s*\/\/.*$/gm, '').trim()))
    .map((file) => file.slice(0, -'.ts'.length))
    .sort();
}

test('every façade of toolkit/lib is in the table (CR-45)', () => {
  assert.deepEqual(FACADES.map(([name]) => name).sort(), facadeSources());
});

describe('the public addresses of toolkit/lib', () => {
  const world = useScreens();

  test('each one is served', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const answers = await Promise.all(ADDRESSES.map(async (name) => [name, (await fetch(`${originOf(world)}/lib/${name}.js`)).status]));
    assert.deepEqual(answers, ADDRESSES.map((name) => [name, 200]));
  });

  test('each façade gives the objects of its module, in the browser', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await openScreen(world, '/preferences/?lang=en');
    await page.locator('.tk-tool-shell__top').waitFor();
    const found = await page.evaluate(async (facades) => Promise.all(facades.map(async ([name, target]) => {
      const [facade, module] = await Promise.all([import(`/lib/${name}.js`), import(`/lib/${target}.js`)]);
      const names = Object.keys(facade).sort();
      return { name, names, same: names.join() === Object.keys(module).sort().join() && names.every((key) => facade[key] === module[key]) };
    })), FACADES);
    assert.deepEqual(found.map(({ name, same }) => [name, same]), FACADES.map(([name]) => [name, true]));
    for (const [name, , names] of FACADES) {
      const given = found.find((item) => item.name === name)!.names;
      if (names) assert.deepEqual(given, [...names].sort());
      else assert.notDeepEqual(given, []);
    }
    assert.deepEqual(problems, []);
  });
});
