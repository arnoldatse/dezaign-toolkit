// Rules of the server arguments (toolkit/tools/core/server-args.mjs): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portAsked, contentType } from '../../toolkit/tools/core/server-args.mjs';

test('the port: the last of the forms on the command line, else PORT when not empty, else 4300', () => {
  assert.equal(portAsked([], undefined), 4300);
  assert.equal(portAsked([], ''), 4300);
  assert.equal(portAsked([], '4500'), 4500);
  assert.equal(portAsked(['--port', '4400'], '4500'), 4400);
  assert.equal(portAsked(['--port=4401'], undefined), 4401);
  assert.equal(portAsked(['-p', '4402'], undefined), 4402);
  assert.equal(portAsked(['4403'], undefined), 4403);
  assert.equal(portAsked(['--port', '4400', '4405'], undefined), 4405);
  assert.equal(portAsked(['--port', '4400', '-p', '4406'], undefined), 4406);
});

test('an invalid port is null', () => {
  for (const args of [['--port', '0'], ['--port', '65536'], ['--port', 'abc'], ['--port=1.5']]) assert.equal(portAsked(args, undefined), null, args.join(' '));
  assert.equal(portAsked([], 'x'), null);
  assert.equal(portAsked(['--port'], undefined), 4300);
});

test('content types by extension, binary by default', () => {
  assert.equal(contentType('.svg'), 'image/svg+xml');
  assert.equal(contentType('.js'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('.xyz'), 'application/octet-stream');
});
