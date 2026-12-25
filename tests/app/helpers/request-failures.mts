// What the contract suites expect of a failed request (toolkit/lib/app/shared/errors.ts).
import assert from 'node:assert/strict';
import { RefusedError, UnreachableError } from '../../../dist/toolkit/lib/app/shared/errors.js';

export function refused(error: unknown): true {
  assert.equal(error instanceof RefusedError, true);
  assert.notEqual((error as RefusedError).message, '');
  return true;
}

export function unreachable(error: unknown): true {
  assert.equal(error instanceof UnreachableError, true);
  assert.notEqual((error as UnreachableError).message, '');
  assert.notEqual((error as UnreachableError).cause, undefined);
  return true;
}

/** An answer that cannot be read is neither of the two: the screens do not say it as a refusal. */
export function unreadable(error: unknown): true {
  assert.deepEqual([error instanceof RefusedError, error instanceof UnreachableError], [false, false]);
  return true;
}
