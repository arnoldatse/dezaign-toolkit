// Rules of the server arguments (toolkit/tools/core/server-args.mts): exact literals observed from 0.1.x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portAsked } from '../../dist/toolkit/tools/core/server-args.mjs';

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
  assert.equal(portAsked(['--other', '4407'], undefined), 4407);
});

test('the limits: 1 and 65535 are accepted, 0 and 65536 are not', () => {
  assert.deepEqual([portAsked(['--port', '1'], undefined), portAsked(['--port', '65535'], undefined)], [1, 65535]);
  for (const args of [['--port', '0'], ['--port', '65536'], ['--port', 'abc'], ['--port=1.5'], ['--port=-1']]) assert.equal(portAsked(args, undefined), null, args.join(' '));
  assert.equal(portAsked([], 'x'), null);
  assert.equal(portAsked(['--port'], undefined), 4300);
});

test('portAsked: a bare word that is not a number is ignored, an empty --port= is refused', () => {
  assert.equal(portAsked(['abc'], ''), 4300);
  assert.equal(portAsked(['--port='], ''), null);
});
