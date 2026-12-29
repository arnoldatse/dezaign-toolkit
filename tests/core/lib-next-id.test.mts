import test from 'node:test';
import assert from 'node:assert/strict';
import { nextId } from '../../dist/toolkit/lib/core/next-id.js';

test('the first id of an empty list', () => {
  assert.equal(nextId('e', []), 'e1');
});

test('one more than the highest number, whatever the order and the holes', () => {
  assert.equal(nextId('n', [{ id: 'n2' }, { id: 'n9' }, { id: 'n4' }]), 'n10');
});

test('the numbers are compared as numbers', () => {
  assert.equal(nextId('n', [{ id: 'n10' }, { id: 'n9' }]), 'n11');
});
