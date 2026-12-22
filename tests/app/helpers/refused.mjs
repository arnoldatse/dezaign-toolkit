// Asserts that a use case rejects with a DesignError of this code, message and params (CR-03: exact literals; CR-10: the params
// are the future error keys, ADR-0001 D7). `action` is a function that returns the promise (or throws).
import assert from 'node:assert/strict';
import { DesignError } from '../../../dist/toolkit/tools/core/errors.mjs';

export async function refusedLater(action, code, message, params = {}) {
  await assert.rejects(async () => action(), (error) => {
    assert.equal(error instanceof DesignError, true);
    assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code, message, params });
    return true;
  });
}
