import test from 'node:test';
import assert from 'node:assert/strict';
import { Turns } from '../../dist/toolkit/lib/app/shared/turns.js';

test('writes are made one at a time, in the order asked, and counted as they are asked', async () => {
  const turns = new Turns();
  const done: string[] = [];
  const held = Promise.withResolvers<void>();
  const first = turns.run(async () => {
    await held.promise;
    done.push('first');
    return 1;
  });
  const second = turns.run(async () => {
    done.push('second');
    return 2;
  });
  assert.equal(turns.asked, 2);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(done, []);
  held.resolve();
  assert.deepEqual([await first, await second], [1, 2]);
  assert.deepEqual(done, ['first', 'second']);
});

test('a write that fails is the caller\'s: the next one is made', async () => {
  const turns = new Turns();
  const failing = turns.run(async () => {
    throw new Error('no');
  });
  await assert.rejects(failing, /no/);
  assert.equal(await turns.run(async () => 'next'), 'next');
});
