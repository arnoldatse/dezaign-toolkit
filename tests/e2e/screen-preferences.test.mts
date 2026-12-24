// The preferences screen as it behaves today (DT-19b, P0): what it asks, what each control keeps in this browser, and what
// it shows. It writes nothing on the server. The tests need Chrome or Edge (or DESIGN_BROWSER): see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { get, holdAnswer, markupOf, openScreen, pauseClock, prepareDesign, readDesignFile, resetDesign, seedStorage, storageOf, toastTexts, useScreens } from './helpers/screens.mts';

const PARTS = ['ui', 'wireframes', 'architecture', 'documents'];
const NAV_ALL = ['Board', 'Frame', 'Themes', 'Spec', 'Wireframes', 'Architecture', 'Documents', 'Comments'];

describe('the preferences screen', () => {
  const world = useScreens(prepareDesign);

  async function open(query = '?lang=en', before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, `/preferences/${query}`, before);
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  const option = (page: Page, group: string, value: string) => page.locator(`[data-${group}] .tk-segmented__option[data-value="${value}"]`);
  const pressed = (page: Page, group: string) => page.locator(`[data-${group}] [aria-pressed="true"]`).getAttribute('data-value');
  const checked = (page: Page, attribute: string, values: string[]) => Promise.all(values.map((value) => page.locator(`[data-${attribute}="${value}"]`).isChecked()));
  const links = (page: Page) => page.locator('.tk-tool-shell__link-label').allTextContents();

  test('the data requests, each one after the answer of the one before', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const holds: Awaited<ReturnType<typeof holdAnswer>>[] = [];
    const paths = ['/lib/i18n/en.json', '/design.json', '/__comments', '/__spaces'];
    const { page, requests, problems } = await openScreen(world, '/preferences/?lang=en', async (p) => {
      for (const path of paths) holds.push(await holdAnswer(p, path));
    });
    for (const [index, held] of holds.entries()) {
      await held.asked;
      assert.deepEqual(requests, paths.slice(0, index + 1).map(get));
      held.release();
    }
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(requests, paths.map(get));
    assert.deepEqual(problems, []);
  });

  test('what it shows with nothing kept', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await page.locator('h1').textContent(), 'Preferences');
    assert.equal(await page.locator('[data-language]').inputValue(), 'en');
    assert.equal(await pressed(page, 'appearance'), 'dark');
    assert.equal(await pressed(page, 'position'), 'bottom');
    assert.deepEqual(await checked(page, 'setting', ['design.toolbar-collapsed', 'design.toolbar-keys']), [false, true]);
    assert.deepEqual(await checked(page, 'part', PARTS), [true, true, true, true]);
    assert.deepEqual(await links(page), NAV_ALL);
    assert.deepEqual(await page.locator('.tk-preferences__facts dd').allTextContents(), ['My application', 'Your name', 'en, fr', 'base', 'design/content/']);
    assert.equal(await page.locator('.tk-dialog').count(), 0);
    assert.deepEqual(await storageOf(page), {});
    assert.deepEqual(problems, []);
  });

  test('what was kept is shown', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolkit-appearance': 'light', 'design.toolbar-position': 'top', 'design.toolbar-collapsed': '1', 'design.toolbar-keys': 'off', 'design.hidden-parts': '["documents"]' });
    const { page, problems } = await open();
    assert.equal(await pressed(page, 'appearance'), 'light');
    assert.equal(await page.locator('html').getAttribute('data-tk-appearance'), 'light');
    assert.equal(await pressed(page, 'position'), 'top');
    assert.deepEqual(await checked(page, 'setting', ['design.toolbar-collapsed', 'design.toolbar-keys']), [true, false]);
    assert.deepEqual(await checked(page, 'part', PARTS), [true, true, true, false]);
    assert.deepEqual(await links(page), NAV_ALL.filter((name) => name !== 'Documents'));
    assert.deepEqual(problems, []);
  });

  test('another language is kept and the page is loaded again in it, the English texts first', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await page.locator('[data-language]').selectOption('fr');
    await page.locator('h1', { hasText: 'Préférences' }).waitFor();
    await page.locator('[data-shell-appearance]').waitFor();
    assert.deepEqual(await storageOf(page), { 'design.toolkit-lang': 'fr' });
    assert.equal(await page.locator('[data-language]').inputValue(), 'fr');
    assert.equal(await page.locator('html').getAttribute('data-toolkit-lang'), 'fr');
    assert.deepEqual(requests, ['/lib/i18n/en.json', '/lib/i18n/fr.json', '/design.json', '/__comments', '/__spaces'].map(get));
    assert.deepEqual(problems, []);
  });

  test('each appearance is kept, applied and said', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', async (p) => {
      await p.emulateMedia({ colorScheme: 'light' });
      await pauseClock(p);
    });
    for (const [value, shown] of [['light', 'light'], ['dark', null], ['system', 'light']] as const) {
      await option(page, 'appearance', value).click();
      assert.equal(await pressed(page, 'appearance'), value);
      assert.deepEqual(await storageOf(page), { 'design.toolkit-appearance': value });
      assert.equal(await page.locator('html').getAttribute('data-tk-appearance'), shown);
      assert.deepEqual(await toastTexts(page), ['Saved in this browser']);
    }
    // the toast leaves after 4 s
    await page.clock.runFor(3999);
    assert.equal(await page.locator('.tk-toast').count(), 1);
    await page.clock.runFor(1);
    assert.equal(await page.locator('.tk-toast').count(), 0);
    assert.deepEqual(problems, []);
  });

  test('the appearance of the system follows a dark system', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open('?lang=en', (p) => p.emulateMedia({ colorScheme: 'dark' }));
    for (const [value, shown] of [['light', 'light'], ['system', null]] as const) {
      await option(page, 'appearance', value).click();
      assert.equal(await page.locator('html').getAttribute('data-tk-appearance'), shown);
    }
    assert.deepEqual(await storageOf(page), { 'design.toolkit-appearance': 'system' });
    assert.deepEqual(problems, []);
  });

  test('each position of the toolbar is kept, and the place it was moved to is forgotten', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.toolbar-place': '{"x":1,"y":2}' });
    const { page, problems } = await open();
    await pauseClock(page);
    await option(page, 'position', 'top').click();
    assert.deepEqual(await storageOf(page), { 'design.toolbar-position': 'top' });
    assert.deepEqual(await toastTexts(page), ['Saved in this browser']);
    await page.evaluate(() => localStorage.setItem('design.toolbar-place', 'x'));
    await option(page, 'position', 'bottom').click();
    assert.deepEqual(await storageOf(page), { 'design.toolbar-position': 'bottom' });
    assert.equal(await pressed(page, 'position'), 'bottom');
    assert.deepEqual(problems, []);
  });

  test('each switch of the toolbar keeps its own values', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await pauseClock(page);
    const collapsed = page.locator('[data-setting="design.toolbar-collapsed"]');
    const keys = page.locator('[data-setting="design.toolbar-keys"]');
    await collapsed.click();
    await keys.click();
    assert.deepEqual(await storageOf(page), { 'design.toolbar-collapsed': '1', 'design.toolbar-keys': 'off' });
    assert.deepEqual(await toastTexts(page), ['Saved in this browser']);
    await collapsed.click();
    await keys.click();
    assert.deepEqual(await storageOf(page), { 'design.toolbar-collapsed': '0', 'design.toolbar-keys': 'on' });
    assert.deepEqual(problems, []);
  });

  test('a part hidden or shown again is kept, and the navigation follows after a reload', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    const wireframes = page.locator('[data-part="wireframes"]');
    for (const [kept, nav] of [['["wireframes"]', NAV_ALL.filter((name) => name !== 'Wireframes')], ['[]', NAV_ALL]] as const) {
      const loaded = page.waitForEvent('load');
      await wireframes.click();
      await loaded;
      await page.locator('[data-shell-appearance]').waitFor();
      assert.deepEqual(await storageOf(page), { 'design.hidden-parts': kept });
      assert.deepEqual(await links(page), nav);
      assert.equal(await wireframes.isChecked(), kept === '[]');
    }
    assert.deepEqual(problems, []);
  });

  test('the last part shown cannot be hidden', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.hidden-parts': '["ui","wireframes","architecture"]' });
    const { page, requests, problems } = await open();
    await pauseClock(page);
    requests.length = 0;
    await page.locator('[data-part="documents"]').click();
    assert.equal(await page.locator('[data-part="documents"]').isChecked(), true);
    assert.deepEqual(await toastTexts(page), ['Keep at least one part shown.']);
    assert.deepEqual(await storageOf(page), { 'design.hidden-parts': '["ui","wireframes","architecture"]' });
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('a part turned off in design.json has no switch and is named', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const file = join(world.dir, 'design.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readDesignFile(world, 'design.json')) as object, features: { architecture: false } }));
    try {
      const { page, problems } = await open();
      assert.deepEqual(await page.locator('[data-part]').evaluateAll((inputs) => inputs.map((input) => (input as HTMLElement).dataset.part)), ['ui', 'wireframes', 'documents']);
      assert.equal(await page.getByText('Turned off for this project').textContent(), 'Turned off for this project in design.json: Architecture.');
      assert.deepEqual(await links(page), NAV_ALL.filter((name) => name !== 'Architecture'));
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('the markup of the preferences and of the shortcuts', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await markupOf(page, '.tk-preferences'), PREFERENCES_MARKUP);
    await page.locator('[data-shortcuts]').click();
    assert.equal(await markupOf(page, '.tk-dialog'), SHORTCUTS_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('the shortcuts open by their button, and on arrival with ?state=shortcuts', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const asked = await open();
    await asked.page.locator('[data-shortcuts]').click();
    assert.equal(await asked.page.locator('.tk-dialog__heading').textContent(), 'Keyboard shortcuts');
    await asked.page.keyboard.press('Escape');
    assert.equal(await asked.page.locator('.tk-dialog').count(), 0);
    const arrived = await open('?lang=en&state=shortcuts');
    assert.equal(await arrived.page.locator('.tk-dialog__heading').textContent(), 'Keyboard shortcuts');
    assert.deepEqual([...asked.problems, ...arrived.problems], []);
  });
});

const PREFERENCES_MARKUP = `div.tk-preferences
  header.tk-preferences__header
    h1
      "Preferences"
    p.tk-text-secondary
      "How the toolkit looks and behaves in this browser. The design is not changed."
  section.tk-preferences__section[aria-labelledby=pref-interface]
    h2[id=pref-interface]
      "Interface"
    div.tk-preferences__row
      div
        p.tk-preferences__label
          "Toolkit language"
        p.tk-text-muted
          "The toolkit’s buttons and messages; the design keeps its own languages."
      select.tk-input.tk-preferences__control[aria-label=Toolkit language][data-language]
        option[selected][value=en]
          "English"
        option[value=fr]
          "Français"
        option[value=es]
          "Español"
        option[value=pt]
          "Português"
        option[value=de]
          "Deutsch"
        option[value=zh]
          "中文"
        option[value=ja]
          "日本語"
        option[value=ko]
          "한국어"
    div.tk-preferences__row
      div
        p.tk-preferences__label
          "Appearance"
        p.tk-text-muted
          "Dark frames the design best; light for bright rooms."
      div.tk-segmented.tk-segmented--sm[aria-label=Appearance][data-appearance][role=group]
        button.tk-segmented__option[aria-pressed=true][data-value=dark][type=button]
          svg.tk-icon.tk-icon--md #4sinwf
          span
            "Dark"
        button.tk-segmented__option[aria-pressed=false][data-value=light][type=button]
          svg.tk-icon.tk-icon--md #347y72
          span
            "Light"
        button.tk-segmented__option[aria-pressed=false][data-value=system][type=button]
          svg.tk-icon.tk-icon--md #d9cq7s
          span
            "System"
  section.tk-preferences__section[aria-labelledby=pref-parts]
    h2[id=pref-parts]
      "Parts shown"
    p.tk-text-muted
      "Hide what your role does not use: the screens leave the navigation in this browser. The files do not change, and agents still work on every part."
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "UI design"
        span.tk-text-muted.tk-preferences__hint
          "Pages, components, themes, frame, comments and the specification."
      input.tk-preferences__switch[checked][data-part=ui][role=switch][type=checkbox]
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "Wireframes"
        span.tk-text-muted.tk-preferences__hint
          "Sketches of the screens, before their design."
      input.tk-preferences__switch[checked][data-part=wireframes][role=switch][type=checkbox]
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "Architecture"
        span.tk-text-muted.tk-preferences__hint
          "Architecture diagrams and documents."
      input.tk-preferences__switch[checked][data-part=architecture][role=switch][type=checkbox]
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "Documents"
        span.tk-text-muted.tk-preferences__hint
          "Features, plans and the other documents of the project."
      input.tk-preferences__switch[checked][data-part=documents][role=switch][type=checkbox]
  section.tk-preferences__section[aria-labelledby=pref-toolbar]
    h2[id=pref-toolbar]
      "Toolbar"
    div.tk-preferences__row
      div
        p.tk-preferences__label
          "Position"
        p.tk-text-muted
          "Where the toolbar sits on the design’s pages."
      div.tk-segmented.tk-segmented--sm[aria-label=Position][data-position][role=group]
        button.tk-segmented__option[aria-pressed=true][data-value=bottom][type=button]
          span
            "Bottom"
        button.tk-segmented__option[aria-pressed=false][data-value=top][type=button]
          span
            "Top"
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "Start collapsed"
        span.tk-text-muted.tk-preferences__hint
          "Only the round button shows until you open it."
      input.tk-preferences__switch[data-setting=design.toolbar-collapsed][role=switch][type=checkbox]
    label.tk-preferences__row.tk-preferences__switch-row
      span
        span.tk-preferences__label
          "Single-key shortcuts"
        span.tk-text-muted.tk-preferences__hint
          "P, E, M, C, Esc, [, ], . and ? (never while typing)."
      input.tk-preferences__switch[checked][data-setting=design.toolbar-keys][role=switch][type=checkbox]
    div.tk-preferences__row
      div
        p.tk-preferences__label
          "Keyboard shortcuts"
        p.tk-text-muted
          "Press ? on any page of the design."
      button.tk-button.tk-button--secondary.tk-button--md[data-shortcuts][type=button]
        svg.tk-icon.tk-icon--md #1idgq9w
        span.tk-button__label
          "Show them"
  section.tk-preferences__section[aria-labelledby=pref-project]
    h2[id=pref-project]
      "This design"
    dl.tk-preferences__facts
      dt
        "Application"
      dd
        "My application"
      dt
        "Design owner"
      dd
        "Your name"
      dt
        "Languages"
      dd
        "en, fr"
      dt
        "Application theme"
      dd
        "base"
      dt
        "Folder"
      dd.tk-mono
        "design/content/"
    p.tk-text-muted
      "Set in design.json: ask your agent to change it."`;

const SHORTCUTS_MARKUP = `section.tk-dialog.tk-dialog--default[aria-label=Keyboard shortcuts][aria-modal=true][role=dialog]
  header.tk-dialog__header
    h2.tk-dialog__heading
      "Keyboard shortcuts"
    button.tk-dialog__close[aria-label=Close][data-dialog-value][title=Close][type=button]
      svg.tk-icon.tk-icon--md #1a5nexb
  div.tk-dialog__body
    table.tk-shortcuts
      tbody
        tr
          th[scope=row]
            "Preview"
          td
            kbd.tk-kbd
              "P"
            "·"
            kbd.tk-kbd
              "Esc"
        tr
          th[scope=row]
            "Edit"
          td
            kbd.tk-kbd
              "E"
        tr
          th[scope=row]
            "Measure"
          td
            kbd.tk-kbd
              "M"
        tr
          th[scope=row]
            "Comment"
          td
            kbd.tk-kbd
              "C"
        tr
          th[scope=row]
            "Hide or show the toolbar"
          td
            kbd.tk-kbd
              "."
        tr
          th[scope=row]
            "Previous or next state"
          td
            kbd.tk-kbd
              "["
            kbd.tk-kbd
              "]"
        tr
          th[scope=row]
            "Save the changes (Edit)"
          td
            kbd.tk-kbd
              "Ctrl"
            kbd.tk-kbd
              "S"
        tr
          th[scope=row]
            "Take back the last change (Edit)"
          td
            kbd.tk-kbd
              "Ctrl"
            kbd.tk-kbd
              "Z"
        tr
          th[scope=row]
            "This list"
          td
            kbd.tk-kbd
              "?"
  footer.tk-dialog__actions
    button.tk-button.tk-button--primary.tk-button--md[data-dialog-value=ok][type=button]
      span.tk-button__label
        "Close"`;
