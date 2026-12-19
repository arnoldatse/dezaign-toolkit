// The error of the design rules (toolkit/tools/core/errors.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DesignError } from '../../toolkit/tools/core/errors.mjs';

test('a DesignError is an Error with a name, a code, its message and its params (default none)', () => {
  const error = new DesignError('some-code', 'Some text', { a: 1 });
  assert.deepEqual([error instanceof Error, error.name, error.code, error.message, error.params], [true, 'DesignError', 'some-code', 'Some text', { a: 1 }]);
  assert.deepEqual(new DesignError('c', 'm').params, {});
});
