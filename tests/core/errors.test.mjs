// The error of the design rules (toolkit/tools/core/errors.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DesignError, fileMissingError } from '../../dist/toolkit/tools/core/errors.mjs';

test('a DesignError is an Error with a name, a code, its message and its params (default none)', () => {
  const error = new DesignError('some-code', 'Some text', { a: 1 });
  assert.deepEqual([error instanceof Error, error.name, error.code, error.message, error.params], [true, 'DesignError', 'some-code', 'Some text', { a: 1 }]);
  assert.deepEqual(new DesignError('c', 'm').params, {});
});

test('fileMissingError names the path of the file that is not there', () => {
  const error = fileMissingError('ui/tokens/tokens.css');
  assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code: 'file-missing', message: 'No such file: ui/tokens/tokens.css', params: { path: 'ui/tokens/tokens.css' } });
  const moved = fileMissingError('documents/a.md', { to: 'documents/b.md' });
  assert.deepEqual({ code: moved.code, message: moved.message, params: moved.params }, { code: 'file-missing', message: 'No such file: documents/a.md', params: { path: 'documents/a.md', to: 'documents/b.md' } });
});
