// The tokens a space gets from its chain (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeTokenLevels } from '../../dist/toolkit/lib/core/token-levels.js';

const token = (name: string, value: string) => ({ name, value });

test('the shared level alone: its groups with tokens, the empty ones left out, a name twice kept twice', () => {
  const groups = [{ name: 'Empty', tokens: [] }, { name: 'Colors', tokens: [token('--a', 'red'), token('--a', 'blue')] }];
  assert.deepEqual(mergeTokenLevels([{ space: '', groups }]), [{ name: 'Colors', tokens: [{ name: '--a', value: 'red' }, { name: '--a', value: 'blue' }] }]);
});

test('a lower level gives a value, adds to a group of the same name, or adds its own group', () => {
  const merged = mergeTokenLevels([
    { space: '', groups: [{ name: 'Colors', tokens: [token('--a', 'red'), token('--b', 'blue')] }, { name: 'Sizes', tokens: [token('--s', '1px')] }] },
    { space: 'client', groups: [{ name: 'Other', tokens: [token('--a', 'green')] }, { name: 'Sizes', tokens: [token('--t', '2px')] }] },
    { space: 'client/web', groups: [{ name: 'Empty', tokens: [] }, { name: 'New', tokens: [token('--t', '3px'), token('--n', '0'), token('--m', '1')] }] },
  ]);
  assert.deepEqual(merged, [
    { name: 'Colors', tokens: [{ name: '--a', value: 'green', from: 'client' }, { name: '--b', value: 'blue' }] },
    { name: 'Sizes', tokens: [{ name: '--s', value: '1px' }, { name: '--t', value: '3px', from: 'client/web' }] },
    { name: 'New', tokens: [{ name: '--n', value: '0', from: 'client/web' }, { name: '--m', value: '1', from: 'client/web' }] },
  ]);
});

test('a value given to a name twice goes to the first one', () => {
  const merged = mergeTokenLevels([
    { space: '', groups: [{ name: 'Colors', tokens: [token('--a', 'red'), token('--a', 'blue')] }] },
    { space: 'client', groups: [{ name: 'Colors', tokens: [token('--a', 'green')] }] },
  ]);
  assert.deepEqual(merged, [{ name: 'Colors', tokens: [{ name: '--a', value: 'green', from: 'client' }, { name: '--a', value: 'blue' }] }]);
});

test('the groups given are not changed, at any level', () => {
  const shared = [{ name: 'Colors', tokens: [token('--a', 'red')] }];
  const client = [{ name: 'Colors', tokens: [token('--a', 'green'), token('--b', 'x')] }];
  const web = [{ name: 'Colors', tokens: [token('--b', 'y')] }];
  mergeTokenLevels([{ space: '', groups: shared }, { space: 'client', groups: client }, { space: 'client/web', groups: web }]);
  assert.deepEqual(shared, [{ name: 'Colors', tokens: [{ name: '--a', value: 'red' }] }]);
  assert.deepEqual(client, [{ name: 'Colors', tokens: [{ name: '--a', value: 'green' }, { name: '--b', value: 'x' }] }]);
  assert.deepEqual(web, [{ name: 'Colors', tokens: [{ name: '--b', value: 'y' }] }]);
});

test('no level gives no group', () => {
  assert.deepEqual(mergeTokenLevels([]), []);
});
