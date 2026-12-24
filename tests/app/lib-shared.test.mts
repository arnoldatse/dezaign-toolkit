// What every feature of the front-end app shares: the signal and the two failures of a request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withOpen } from '../../dist/toolkit/lib/app/shared/closed.js';
import { RefusedError, UnreachableError } from '../../dist/toolkit/lib/app/shared/errors.js';
import { moveNote } from '../../dist/toolkit/lib/app/shared/move-note.js';
import { Signal } from '../../dist/toolkit/lib/app/shared/signal.js';

test('a signal calls its listeners at once, in the order they came, until each one leaves', () => {
  const signal = new Signal<number>();
  const heard: string[] = [];
  const leave = signal.on((value) => heard.push(`a${value}`));
  signal.on((value) => heard.push(`b${value}`));
  signal.emit(1);
  assert.deepEqual(heard, ['a1', 'b1']);
  leave();
  signal.emit(2);
  assert.deepEqual(heard, ['a1', 'b1', 'b2']);
});

test('what a listener throws reaches the caller of emit', () => {
  const signal = new Signal<void>();
  signal.on(() => {
    throw new Error('drawing failed');
  });
  assert.throws(() => signal.emit(), { message: 'drawing failed' });
});

test('each failure keeps its message and its cause, under the name of an Error', () => {
  const cause = new TypeError('Failed to fetch');
  const failure = new UnreachableError(cause.message, { cause });
  assert.deepEqual([failure.message, failure.cause, failure.name, failure instanceof RefusedError], ['Failed to fetch', cause, 'Error', false]);
  const refused = new RefusedError('No.');
  assert.deepEqual([refused.message, refused.name, refused instanceof UnreachableError], ['No.', 'Error', false]);
});

test('what is opened leaves the closed set, what is closed joins it', () => {
  const closed = new Set(['a']);
  assert.deepEqual(withOpen(closed, 'b', false), new Set(['a', 'b']));
  assert.deepEqual(withOpen(closed, 'a', true), new Set());
  assert.deepEqual(closed, new Set(['a']));
});

test('the note of a move: the texts that stayed, else those that followed, else no number', () => {
  assert.deepEqual(moveNote({ texts: 3, kept: ['a', 'b'] }), { key: 'spaces.kept', n: 2 });
  assert.deepEqual(moveNote({ texts: 3, kept: [] }), { key: 'spaces.moved', n: 3 });
  assert.deepEqual(moveNote({ texts: 0, kept: [] }), { key: 'spaces.moved', n: 0 });
  assert.deepEqual(moveNote({}), { key: 'spaces.moved', n: undefined });
});
