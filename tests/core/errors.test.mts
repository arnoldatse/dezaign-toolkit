// The error of the design rules (toolkit/tools/core/errors.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DesignError, fileMissingError, fileNotJsonError, fileNotUtf8Error, sourceTooLargeError } from '../../dist/toolkit/tools/core/errors.mjs';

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

test('fileNotUtf8Error names the file and says to save it as UTF-8', () => {
  const error = fileNotUtf8Error('ui/tokens/tokens.css');
  assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code: 'file-not-utf8', message: 'ui/tokens/tokens.css is not UTF-8 text: save it as UTF-8 first', params: { path: 'ui/tokens/tokens.css' } });
});

test('fileNotUtf8Error keeps the cause it is given, outside its params', () => {
  const cause = new TypeError('bad bytes');
  const error = fileNotUtf8Error('a.css', { cause });
  assert.deepEqual([error.cause === cause, error.params], [true, { path: 'a.css' }]);
});

test('fileNotJsonError names the file, quotes neither its text nor the parser, and keeps the cause outside its params', () => {
  const cause = new SyntaxError('Unexpected token s3cr3t');
  const error = fileNotJsonError('design.json', cause);
  assert.deepEqual({ code: error.code, message: error.message, params: error.params }, { code: 'file-not-json', message: 'design.json is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.', params: { path: 'design.json' } });
  assert.equal(error.cause === cause, true);
});

test('sourceTooLargeError says the limit, with no params', () => {
  const { code, message, params } = sourceTooLargeError();
  assert.deepEqual([code, message, params], ['source-too-large', 'The source is longer than 5 000 000 characters: it is not compiled', {}]);
});
