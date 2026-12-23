// The server and the browser that shoot and anchors share (toolkit/tools/app/shared/preview.mts): started server first, browser
// second, closed browser first, whatever the work does (behavior of the two commands of 0.1.x).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withPreview } from '../../dist/toolkit/tools/app/shared/preview.mjs';
import { FakeAnchorBrowser, FakePreviewServer } from './helpers/fake-browser.mts';

const ports = (events: string[], options?: ConstructorParameters<typeof FakeAnchorBrowser>[1]) => ({ server: new FakePreviewServer(events, 'http://localhost:4999'), browser: new FakeAnchorBrowser(events, options) });

test('the work gets the address of the server and the browser, and its result is returned once both are closed', async () => {
  const events: string[] = [];
  const result = await withPreview(ports(events), async ({ url, session }) => {
    events.push(`work ${url} ${typeof session.close}`);
    return 'done';
  });
  assert.equal(result, 'done');
  assert.deepEqual(events, ['server start', 'browser launch', 'work http://localhost:4999 function', 'browser close', 'server stop']);
});

test('a failure of the work is thrown after the browser then the server are closed', async () => {
  const events: string[] = [];
  await assert.rejects(withPreview(ports(events), async () => {
    throw new Error('work failed');
  }), { message: 'work failed' });
  assert.deepEqual(events, ['server start', 'browser launch', 'browser close', 'server stop']);
});

test('a browser that cannot be launched leaves no server running', async () => {
  const events: string[] = [];
  await assert.rejects(withPreview(ports(events, { launchError: new Error('no browser') }), async () => assert.fail('no work')), { message: 'no browser' });
  assert.deepEqual(events, ['server start', 'browser launch', 'server stop']);
});

test('a browser that does not close well still stops the server, and the failure is thrown', async () => {
  const events: string[] = [];
  const given = ports(events);
  const launch = given.browser.launch.bind(given.browser);
  given.browser.launch = async () => ({ ...(await launch()), close: async () => { throw new Error('close failed'); } });
  await assert.rejects(withPreview(given, async () => 1), { message: 'close failed' });
  assert.deepEqual(events, ['server start', 'browser launch', 'server stop']);
});

test('a browser that does not close, or a server that does not stop, never hides the error of the work', async () => {
  const closeFails = new Error('close failed');
  const stopFails = new Error('stop failed');
  const failing = (events: string[]) => ({
    server: { start: async () => ({ url: 'http://localhost:4999', stop: async () => { events.push('server stop'); throw stopFails; } }) },
    browser: { launch: async () => ({ close: async () => { events.push('browser close'); throw closeFails; } }) },
  });
  const events: string[] = [];
  const work = new Error('work failed');
  await assert.rejects(withPreview(failing(events), async () => { throw work; }), (error) => error instanceof AggregateError && error.errors[0] === work && error.errors[1] === closeFails && error.errors[2] === stopFails);
  // the server is stopped although the browser did not close
  assert.deepEqual(events, ['browser close', 'server stop']);
  await assert.rejects(withPreview(failing([]), async () => 'done'), (error) => error instanceof AggregateError && error.errors.length === 2);
  // a launch that fails and a server that does not stop: both are told
  const launch = new Error('no browser');
  const both = { server: failing([]).server, browser: { launch: async () => { throw launch; } } };
  await assert.rejects(withPreview(both, async () => 'never'), (error) => error instanceof AggregateError && error.errors[0] === launch && error.errors[1] === stopFails);
});
