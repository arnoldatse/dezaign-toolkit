// A write the server may refuse, said once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RefusedError, UnreachableError } from '../../dist/toolkit/lib/app/shared/errors.js';
import { unlessRefused } from '../../dist/toolkit/lib/app/shared/refusal.js';
import { FakeNotifier } from './helpers/front-fakes.mts';
import { unreachable } from './helpers/request-failures.mts';

test('what an accepted write gives is in `value`, nothing included', async () => {
  const notifier = new FakeNotifier();
  assert.deepEqual(await unlessRefused(async () => 'made', notifier, 'k'), { value: 'made' });
  assert.deepEqual(await unlessRefused(async () => {}, notifier, 'k'), { value: undefined });
  assert.deepEqual(notifier.notices, []);
});

test('a refusal is said with the server\'s text under the key given, and gives null', async () => {
  const notifier = new FakeNotifier();
  assert.equal(await unlessRefused(async () => { throw new RefusedError('No.'); }, notifier, 'comment.not-saved'), null);
  assert.deepEqual(notifier.notices, [{ key: 'comment.not-saved', params: { error: 'No.' }, tone: 'danger' }]);
});

test('another failure reaches the caller and nothing is said', async () => {
  const notifier = new FakeNotifier();
  const failure = new UnreachableError('fetch failed', { cause: new TypeError('fetch failed') });
  await assert.rejects(unlessRefused(async () => { throw failure; }, notifier, 'k'), unreachable);
  assert.deepEqual(notifier.notices, []);
});
