// The folders of the lists as they behave today (DT-19b, P0): create, rename, delete, drag of an item or of a folder, the
// closed ones kept, and every write accepted, refused and unreachable. Driven on the wireframes list, which draws itself
// again, and on the sidebar tree of the board, which is loaded again. The tests need Chrome or Edge (or DESIGN_BROWSER):
// see helpers/browser.mts.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { skipWithoutBrowser } from './helpers/browser.mts';
import { markupOf, openScreen, pauseClock, prepareDesign, readDesignFile, refuse, resetDesign, seedStorage, sent, settled, storageOf, toastMessages, unreachable, useScreens, waitForPageError, writes } from './helpers/screens.mts';

describe('the folders', () => {
  const world = useScreens(prepareDesign);

  async function open(before?: (page: Page) => Promise<unknown>) {
    const opened = await openScreen(world, '/wireframes/?lang=en&id=home', before);
    await opened.page.locator('.tk-wireframes__item[data-open="home"][aria-current="true"]').waitFor();
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  async function openBoard() {
    const opened = await openScreen(world, '/?lang=en');
    await opened.page.locator('[data-shell-appearance]').waitFor();
    return opened;
  }
  const folders = (page: Page) => page.locator('.tk-wireframes__side [data-folder]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.folder));
  const items = (page: Page) => page.locator('.tk-wireframes__side [data-folder-item]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.folderItem));
  /** A tool of a folder's head, shown while the head is under the pointer. */
  async function useTool(page: Page, attribute: 'create' | 'rename' | 'delete', path: string) {
    await page.locator(`.tk-wireframes__side .tk-folder__head[data-drop="${path}"]`).hover();
    await page.locator(`.tk-wireframes__side [data-folder-${attribute}="${path}"]`).click();
  }
  const rootNew = (page: Page) => page.locator('.tk-folders__head [data-folder-create]');
  async function ask(page: Page, value: string) {
    const field = page.locator('[data-dialog-field]');
    await field.fill(value);
    await field.press('Enter');
  }
  const wireframeFile = (id: string) => join(world.dir, 'ui/wireframes', `${id}.json`);
  const dragItem = (page: Page, id: string, to: string) => page.locator(`.tk-wireframes__side [data-folder-item="${id}"]`).dragTo(page.locator(to), { timeout: 5000 });
  const dragFolder = (page: Page, path: string, to: string) => page.locator(`.tk-wireframes__side [data-folder-drag="${path}"]`).dragTo(page.locator(to), { timeout: 5000 });
  const head = (path: string) => `.tk-wireframes__side .tk-folder__head[data-drop="${path}"]`;
  /** The empty space under the lists takes a drop to the root. */
  const root = '.tk-wireframes__side .tk-folders > .tk-wireframes__list';

  /** Makes a folder from the head of the list and waits for it to be drawn. */
  async function create(page: Page, name: string, path: string) {
    await rootNew(page).click();
    await ask(page, name);
    await page.locator(`.tk-wireframes__side [data-folder="${path}"]`).waitFor();
  }

  test('a folder made at the root and one inside it, each written as a slug', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await pauseClock(page);
      requests.length = 0;
      await create(page, 'Client Front-End', 'client-front-end');
      assert.deepEqual(await toastMessages(page), ['Folder client-front-end created']);
      assert.equal(await page.locator('[data-folder="client-front-end"] .tk-folder__empty').textContent(), 'Empty: drag something here');
      await useTool(page, 'create', 'client-front-end');
      assert.equal(await page.locator('.tk-dialog__heading').textContent(), 'New folder in client-front-end');
      await ask(page, 'Été/Deux');
      await page.locator('[data-folder="client-front-end/ete/deux"]').waitFor();
      assert.deepEqual(writes(requests), [
        sent('POST', '/__folders', { area: 'wireframes', action: 'create', path: 'client-front-end', space: '' }),
        sent('POST', '/__folders', { area: 'wireframes', action: 'create', path: 'client-front-end/ete/deux', space: '' }),
      ]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a folder renamed to another path, then an empty one deleted', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await create(page, 'old', 'old');
      requests.length = 0;
      await useTool(page, 'rename', 'old');
      assert.equal(await page.locator('[data-dialog-field]').inputValue(), 'old');
      await ask(page, 'New Name');
      await page.locator('[data-folder="new-name"]').waitFor();
      await useTool(page, 'delete', 'new-name');
      assert.equal(await page.locator('.tk-dialog__body').textContent(), 'new-name is deleted. Only an empty folder can be: move or delete what it holds first.');
      await page.locator('[data-dialog-value="ok"]').click();
      await page.locator('[data-folder="new-name"]').waitFor({ state: 'detached' });
      assert.deepEqual(writes(requests), [
        sent('POST', '/__folders', { area: 'wireframes', action: 'rename', path: 'old', to: 'new-name', space: '' }),
        sent('POST', '/__folders', { area: 'wireframes', action: 'delete', path: 'new-name', space: '' }),
      ]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a rename that changes nothing, a name with no letter and a cancelled delete write nothing', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, requests, problems } = await open();
    requests.length = 0;
    await useTool(page, 'rename', 'mobile');
    await ask(page, 'Mobile');
    await rootNew(page).click();
    await ask(page, '///');
    await useTool(page, 'delete', 'mobile');
    await page.keyboard.press('Escape');
    await settled(page);
    assert.deepEqual(requests, []);
    assert.deepEqual(problems, []);
  });

  test('an item dragged into a folder, and back to the root; the open one is followed', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await pauseClock(page);
      requests.length = 0;
      await dragItem(page, 'home', head('mobile'));
      await page.locator('.tk-wireframes__item[data-open="mobile/home"][aria-current="true"]').waitFor();
      assert.deepEqual(await toastMessages(page), ['Moved into mobile']);
      assert.equal(new URL(page.url()).searchParams.get('id'), 'mobile/home');
      assert.equal(existsSync(wireframeFile('mobile/home')), true);
      await dragItem(page, 'mobile/home', '.tk-wireframes__side .tk-folders');
      await page.locator('.tk-wireframes__item[data-open="home"][aria-current="true"]').waitFor();
      assert.deepEqual(await toastMessages(page), ['Moved into the root']);
      assert.deepEqual(writes(requests), [
        sent('POST', '/__folders', { area: 'wireframes', action: 'move', id: 'home', to: 'mobile', space: '' }),
        sent('POST', '/__folders', { area: 'wireframes', action: 'move', id: 'mobile/home', to: '', space: '' }),
      ]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a folder dragged into another one goes with what it holds', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await create(page, 'archive', 'archive');
      requests.length = 0;
      await dragFolder(page, 'mobile', head('archive'));
      await page.locator('[data-folder="archive/mobile"]').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__folders', { area: 'wireframes', action: 'rename', path: 'mobile', to: 'archive/mobile', space: '' })]);
      assert.equal(existsSync(wireframeFile('archive/mobile/sign-in')), true);
      assert.deepEqual(await items(page), ['archive/mobile/sign-in', 'home']);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('a drop where the thing is, onto itself or below itself is ignored', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await open();
      await pauseClock(page);
      await useTool(page, 'create', 'mobile');
      await ask(page, 'deep');
      await page.locator('[data-folder="mobile/deep"]').waitFor();
      requests.length = 0;
      await dragItem(page, 'home', root);
      await dragItem(page, 'mobile/sign-in', head('mobile'));
      await dragFolder(page, 'mobile', head('mobile/deep'));
      await dragFolder(page, 'mobile/deep', head('mobile'));
      // onto itself: the pointer moves enough to drag, and stays on the same head
      await page.locator(head('mobile')).dragTo(page.locator(head('mobile')), { sourcePosition: { x: 20, y: 10 }, targetPosition: { x: 90, y: 10 } });
      await settled(page);
      assert.deepEqual(writes(requests), []);
      assert.deepEqual(await toastMessages(page), ['Folder mobile/deep created']);
      assert.deepEqual(await folders(page), ['mobile', 'mobile/deep']);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  const failing = [
    ['refused', refuse, 'Not done: refused', 'status: 400 POST /__folders'],
    ['unreachable', unreachable, 'Not done: Failed to fetch', 'failed: POST /__folders net::ERR_FAILED'],
  ] as const;
  const actions: { name: string; act: (page: Page) => Promise<void> }[] = [
    { name: 'create', act: async (page) => { await rootNew(page).click(); await ask(page, 'x'); } },
    { name: 'rename', act: async (page) => { await useTool(page, 'rename', 'mobile'); await ask(page, 'y'); } },
    { name: 'delete', act: async (page) => { await useTool(page, 'delete', 'mobile'); await page.locator('[data-dialog-value="ok"]').click(); } },
    { name: 'move of an item', act: (page) => dragItem(page, 'home', head('mobile')) },
  ];
  for (const { name, act } of actions) {
    for (const [how, fail, message, problem] of failing) {
      test(`the ${name} ${how}: a message and the list stays`, async (t) => {
        if (!world.browser) return skipWithoutBrowser(t);
        const { page, requests, problems } = await open((p) => fail(p, '/__folders', { method: 'POST' }));
        requests.length = 0;
        await act(page);
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(await toastMessages(page), [message]);
        assert.equal(requests.length, 1);
        assert.deepEqual(await folders(page), ['mobile']);
        assert.deepEqual(await items(page), ['mobile/sign-in', 'home']);
        assert.deepEqual(problems, [problem]);
      });
    }
  }

  for (const [how, fail, message, problem] of failing) {
    test(`the move of a folder ${how}: a message and the list stays`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      mkdirSync(join(world.dir, 'ui/wireframes/archive'), { recursive: true });
      try {
        const { page, requests, problems } = await open((p) => fail(p, '/__folders', { method: 'POST' }));
        requests.length = 0;
        await dragFolder(page, 'mobile', head('archive'));
        await page.locator('.tk-toast').waitFor();
        assert.deepEqual(await toastMessages(page), [message]);
        assert.deepEqual(writes(requests), [sent('POST', '/__folders', { area: 'wireframes', action: 'rename', path: 'mobile', to: 'archive/mobile', space: '' })]);
        assert.deepEqual(await folders(page), ['archive', 'mobile']);
        assert.deepEqual(problems, [problem]);
      } finally {
        resetDesign(world);
      }
    });
  }

  for (const [how, fail, shown, problems] of [
    ['answered', null, ['archive', 'mobile'], []],
    ['refused', refuse, ['mobile'], ['status: 400 GET /__folders?area=wireframes&space=']],
    ['unreachable', unreachable, ['mobile'], ['failed: GET /__folders?area=wireframes&space= net::ERR_FAILED']],
  ] as const) {
    test(`the list of folders ${how}: ${shown.length === 2 ? 'the empty ones are drawn' : 'only the folders of the items are drawn'}`, async (t) => {
      if (!world.browser) return skipWithoutBrowser(t);
      mkdirSync(join(world.dir, 'ui/wireframes/archive'), { recursive: true });
      try {
        const opened = await open(async (p) => { await fail?.(p, '/__folders', { method: 'GET' }); });
        await settled(opened.page);
        assert.deepEqual(await folders(opened.page), shown);
        assert.deepEqual([...new Set(opened.problems)], problems);
      } finally {
        resetDesign(world);
      }
    });
  }

  test('the markup of the folders of a list', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    assert.equal(await markupOf(page, '.tk-wireframes__side .tk-folders'), FOLDERS_MARKUP);
    assert.equal(await markupOf(page, '.tk-folders__head'), HEAD_MARKUP);
    assert.deepEqual(problems, []);
  });

  test('a folder that is not empty is not deleted: the server says why', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await useTool(page, 'delete', 'mobile');
    await page.locator('[data-dialog-value="ok"]').click();
    await page.locator('.tk-toast').waitFor();
    assert.deepEqual(await toastMessages(page), ['Not done: The folder mobile is not empty (1 file(s)): move or delete what it holds first']);
    assert.deepEqual(problems, ['status: 400 POST /__folders']);
  });

  test('a closed folder is kept per list and stays closed after a reload', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    const { page, problems } = await open();
    await page.locator(head('mobile')).click();
    await page.waitForFunction(() => localStorage.getItem('design.folders-closed.wireframes') === '["mobile"]');
    assert.equal((await storageOf(page))['design.folders-closed.wireframes'], '["mobile"]');
    await page.reload();
    await page.locator('[data-shell-appearance]').waitFor();
    await page.locator('[data-folder="mobile"]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('[data-folder="mobile"]').getAttribute('open'), null);
    await page.locator(head('mobile')).click();
    await page.waitForFunction(() => localStorage.getItem('design.folders-closed.wireframes') === '[]');
    assert.deepEqual(problems, []);
  });

  test('closed folders kept as something that is no list are ignored', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    await seedStorage(world, { 'design.folders-closed.wireframes': '5' });
    const { page, problems } = await open();
    assert.equal(await page.locator('[data-folder="mobile"]').getAttribute('open'), '');
    assert.deepEqual(problems, []);
  });

  test('today: a refused reread after a folder move shows no message (DT-132)', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, problems } = await open();
      await pauseClock(page);
      await refuse(page, '/__wireframes', { method: 'GET' });
      await dragItem(page, 'home', head('mobile'));
      await waitForPageError(page, problems);
      assert.deepEqual(await toastMessages(page), ['Moved into mobile']);
      // the list is not drawn again
      assert.deepEqual(await items(page), ['mobile/sign-in', 'home']);
      assert.deepEqual(problems, ['status: 400 GET /__wireframes', `pageerror: Unexpected token 'r', "refused" is not valid JSON`]);
    } finally {
      resetDesign(world);
    }
  });

  test('in the sidebar tree a folder of a space is made, the screen is loaded again and its closing kept per space', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await openBoard();
      requests.length = 0;
      const section = page.locator('[data-space="client"] [data-tree-area="pages"][data-tree-space="client"]');
      const loaded = page.waitForEvent('load');
      await section.locator('summary [data-folder-create]').click();
      await ask(page, 'Flows');
      await loaded;
      await page.locator('[data-shell-appearance]').waitFor();
      assert.deepEqual(writes(requests), [sent('POST', '/__folders', { area: 'pages', action: 'create', path: 'flows', space: 'client' })]);
      await section.locator('[data-folder="flows"] > summary').click();
      await page.waitForFunction(() => localStorage.getItem('design.folders-closed.pages:client') === '["flows"]');
      assert.equal((await storageOf(page))['design.folders-closed.pages:client'], '["flows"]');
      const design = JSON.parse(readDesignFile(world, 'design.json')) as { spaces: { id: string; folders?: object }[] };
      assert.deepEqual(design.spaces.find((item) => item.id === 'client')!.folders, { pages: ['flows'] });
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });

  test('in the sidebar tree a page dragged into a folder of its space moves and the screen is loaded again', async (t) => {
    if (!world.browser) return skipWithoutBrowser(t);
    try {
      const { page, requests, problems } = await openBoard();
      requests.length = 0;
      const loaded = page.waitForEvent('load');
      await page.locator('[data-space=""] [data-folder-item="home"]').dragTo(page.locator('[data-space=""] [data-tree-area="pages"] [data-drop="flows"].tk-folder__head'));
      await loaded;
      assert.deepEqual(writes(requests), [sent('POST', '/__folders', { area: 'pages', action: 'move', id: 'home', to: 'flows', space: '' })]);
      assert.deepEqual(problems, []);
    } finally {
      resetDesign(world);
    }
  });
});

const FOLDERS_MARKUP = `div.tk-folders[data-drop][data-folder-area=wireframes]
  details.tk-folder[data-folder=mobile][open]
    summary.tk-folder__head[data-drop=mobile][data-folder-drag=mobile][draggable=true]
      svg.tk-icon.tk-icon--sm #wvw9jb
      svg.tk-icon.tk-icon--sm #4frres
      span.tk-folder__name
        "mobile"
      span.tk-folder__count
        "1"
      span.tk-folder__tools
        button.tk-folder__tool[aria-label=New wireframe][data-folder-new-item=mobile][title=New wireframe][type=button]
          svg.tk-icon.tk-icon--sm #oywmdx
        button.tk-folder__tool[aria-label=New folder inside][data-folder-create=mobile][title=New folder inside][type=button]
          svg.tk-icon.tk-icon--sm #4frres
        button.tk-folder__tool[aria-label=Rename or move the folder][data-folder-rename=mobile][title=Rename or move the folder][type=button]
          svg.tk-icon.tk-icon--sm #gz15ac
        button.tk-folder__tool[aria-label=Delete the folder][data-folder-delete=mobile][title=Delete the folder][type=button]
          svg.tk-icon.tk-icon--sm #3zxikq
    div.tk-folder__body
      ul.tk-wireframes__list.tk-folder__list
        li[data-folder-item=mobile/sign-in][draggable=true]
          a.tk-wireframes__item[data-open=mobile/sign-in][href=?id=mobile/sign-in]
            svg.tk-icon.tk-icon--sm #zj0qt1
            span.tk-wireframes__item-name
              "Sign in"
  ul.tk-wireframes__list
    li[data-folder-item=home][draggable=true]
      a.tk-wireframes__item[aria-current=true][data-open=home][href=?id=home]
        svg.tk-icon.tk-icon--sm #zj0qt1
        span.tk-wireframes__item-name
          "Home (example)"
        span.tk-wireframes__count[title=4 notes]
          "4"`;

const HEAD_MARKUP = `div.tk-folders__head
  p.tk-eyebrow
    "Wireframes"
  span.tk-folders__head-tools
    button.tk-folder__tool[aria-label=New folder][data-folder-area=wireframes][data-folder-create][title=New folder][type=button]
      svg.tk-icon.tk-icon--sm #4frres
    button.tk-folder__tool[aria-label=New wireframe][data-folder-new-item][title=New wireframe][type=button]
      svg.tk-icon.tk-icon--sm #oywmdx`;
