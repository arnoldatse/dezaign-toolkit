// Asserts that an action throws a DesignError with this code, message and params (CR-03: exact literals; the params are the
// future error keys, ADR-0001 D7).
import assert from 'node:assert/strict';
import { DesignError } from '../../../toolkit/tools/core/errors.mjs';

export function refused(action, code, message, params = {}) {
  assert.throws(action, (error) => {
    assert.equal(error instanceof DesignError, true);
    assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code, message, params });
    return true;
  });
}
