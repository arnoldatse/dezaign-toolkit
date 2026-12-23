// The use cases of the anchors check, on the fake server and browser (behavior of anchors.mjs of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CheckAnchorsUseCase, ComputeAnchorUseCase } from '../../dist/toolkit/tools/app/anchors/use-cases.mjs';
import { FakeAnchorBrowser, FakePreviewServer } from './helpers/fake-browser.mts';
import type { Anchor, Comment } from '../../dist/toolkit/tools/core/comments.mjs';
import { refusedLater } from './helpers/refused.mts';

const ORIGIN = 'http://localhost:4100';
const HOME_URL = `${ORIGIN}/pages/home/index.html?state=default&lang=en&shot=1`;
const OPEN_URL = `${ORIGIN}/pages/home/index.html?state=open&lang=fr&shot=1`;
const comment = (id: string, extra: Partial<Omit<Comment, 'anchor'>> & { anchor?: { id: string } } = {}) => ({ id, page: '/pages/home/index.html', state: 'default', lang: 'en', status: 'open', anchor: { id, text: `text ${id}` }, ...extra }) as unknown as Comment; // the anchor also carries an `id`, which names the element for the fake browser

/** The use cases on a fake server and browser; `events` tells what happened, in order. */
function setup(browserOptions?: ConstructorParameters<typeof FakeAnchorBrowser>[1]) {
  const events: string[] = [];
  const ports = { server: new FakePreviewServer(events), browser: new FakeAnchorBrowser(events, browserOptions) };
  return { events, check: new CheckAnchorsUseCase(ports), compute: new ComputeAnchorUseCase(ports) };
}

test('a comment whose element is not found is lost, one whose text is not the recorded one is changed, the others are fine', async () => {
  const { check } = setup({
    pages: {
      [HOME_URL]: { elements: { a: { text: 'text a', visible: true }, b: { text: 'another text', visible: true } } },
    },
  });
  const comments = [comment('a'), comment('b'), comment('c')];
  assert.deepEqual(await check.execute({ comments }), [
    { comment: comments[1], problem: 'changed', now: 'another text' },
    { comment: comments[2], problem: 'lost' },
  ]);
});

test('the comments that are done are not looked at; the others are opened in their state and language, one page at a time, closed after', async () => {
  const { check, events } = setup({
    pages: { [OPEN_URL]: { elements: { b: { text: 'text b', visible: false } } } },
  });
  const comments = [comment('a', { status: 'done' }), comment('b', { state: 'open', lang: 'fr' }), comment('c', { status: 'open' })];
  assert.deepEqual(await check.execute({ comments }), [{ comment: comments[2], problem: 'lost' }]);
  assert.deepEqual(events, [
    'server start',
    'browser launch',
    `open ${OPEN_URL}`, 'elementAt b', `page close ${OPEN_URL}`,
    `open ${HOME_URL}`, 'elementAt c', `page close ${HOME_URL}`,
    'browser close',
    'server stop',
  ]);
});

test('with no comment to look at, the browser is still started and closed, and there is no problem', async () => {
  const { check, events } = setup();
  assert.deepEqual(await check.execute({ comments: [comment('a', { status: 'done' })] }), []);
  assert.deepEqual(events, ['server start', 'browser launch', 'browser close', 'server stop']);
});

test('a comment with no recorded text only needs its element to be found', async () => {
  const { check } = setup({ pages: { [HOME_URL]: { elements: { a: { text: 'anything', visible: true } } } } });
  assert.deepEqual(await check.execute({ comments: [comment('a', { anchor: { id: 'a' } })] }), []);
});

test('a failure while a page is looked at closes the page, the browser and the server, and is thrown', async () => {
  const { check, events } = setup({ pages: { [HOME_URL]: { evaluateError: new Error('page crashed') } } });
  await assert.rejects(check.execute({ comments: [comment('a')] }), { message: 'page crashed' });
  assert.deepEqual(events, ['server start', 'browser launch', `open ${HOME_URL}`, 'elementAt a', `page close ${HOME_URL}`, 'browser close', 'server stop']);
});

test('a page that cannot be opened is thrown with the browser and the server closed', async () => {
  const { check, events } = setup({ pages: { [HOME_URL]: { openError: new Error('not ready') } } });
  await assert.rejects(check.execute({ comments: [comment('a')] }), { message: 'not ready' });
  assert.deepEqual(events, ['server start', 'browser launch', `open ${HOME_URL}`, 'browser close', 'server stop']);
});

test('no browser found: the server that was started is stopped and the browser-missing error is thrown', async () => {
  const { DesignError } = await import('../../dist/toolkit/tools/core/errors.mjs');
  const error = new DesignError('browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
  const { check, compute, events } = setup({ launchError: error });
  await refusedLater(() => check.execute({ comments: [comment('a')] }), 'browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
  assert.deepEqual(events, ['server start', 'browser launch', 'server stop']);
  events.length = 0;
  await refusedLater(() => compute.execute({ comment: comment('a'), selector: 'h1' }), 'browser-missing', 'No Chrome or Edge found: set DESIGN_BROWSER to the path of a Chromium-based browser');
  assert.deepEqual(events, ['server start', 'browser launch', 'server stop']);
});

test('the anchor of an element is computed on the page, state and language of the comment', async () => {
  const anchor = { selector: 'h1', text: 'Title', path: [0, 1] } as unknown as Anchor; // only what the fake hands back, with a field an anchor does not have
  const { compute, events } = setup({ pages: { [OPEN_URL]: { anchors: { h1: anchor } } } });
  assert.deepEqual(await compute.execute({ comment: comment('a', { state: 'open', lang: 'fr' }), selector: 'h1' }), anchor);
  assert.deepEqual(events, ['server start', 'browser launch', `open ${OPEN_URL}`, 'anchorOf h1', `page close ${OPEN_URL}`, 'browser close', 'server stop']);
});

test('a selector that matches nothing is the anchor-no-element error, after the page, the browser and the server are closed', async () => {
  const { compute, events } = setup();
  await refusedLater(
    () => compute.execute({ comment: comment('a', { state: 'open', lang: 'fr' }), selector: '.gone' }),
    'anchor-no-element',
    'No element matches .gone on /pages/home/index.html?state=open&lang=fr',
    { selector: '.gone', page: '/pages/home/index.html', state: 'open', lang: 'fr' },
  );
  assert.deepEqual(events, ['server start', 'browser launch', `open ${OPEN_URL}`, 'anchorOf .gone', `page close ${OPEN_URL}`, 'browser close', 'server stop']);
});

test('a page that cannot be closed after a failed look does not hide the failure of the look', async () => {
  const browser = new FakeAnchorBrowser([], {});
  const launch = browser.launch.bind(browser);
  browser.launch = async () => {
    const session = await launch();
    return { ...session, openPage: async (url) => ({ ...(await session.openPage(url)), elementAt: async () => Promise.reject(new Error('the look')), close: async () => Promise.reject(new Error('the close')) }) };
  };
  const check = new CheckAnchorsUseCase({ server: new FakePreviewServer([]), browser });
  await assert.rejects(check.execute({ comments: [comment('a')] }), (error) => error instanceof AggregateError && error.errors[0].message === 'the look');
});
