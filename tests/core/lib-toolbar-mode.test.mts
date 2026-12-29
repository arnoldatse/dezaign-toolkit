// The modes of the toolbar (the behavior of today, kept through DT-19b).
import test from 'node:test';
import assert from 'node:assert/strict';
import { askedMode, isMode, keyAction, MODES, steppedIndex } from '../../dist/toolkit/lib/core/toolbar-mode.js';

test('the four modes, which cannot be changed', () => {
  assert.deepEqual(MODES, [
    { id: 'preview', label: 'mode.preview', icon: 'cursor', key: 'P' },
    { id: 'edit', label: 'mode.edit', icon: 'edit', key: 'E' },
    { id: 'measure', label: 'mode.measure', icon: 'measure', key: 'M' },
    { id: 'comment', label: 'mode.comment', icon: 'comment', key: 'C' },
  ]);
  assert.equal([MODES, ...MODES].every((value) => Object.isFrozen(value)), true);
  assert.equal(isMode('measure'), true);
  assert.equal(isMode('view'), false);
  assert.equal(isMode(null), false);
});

const asked = (query: string, saved: string | null = null) => askedMode(new URLSearchParams(query), saved);

test('the mode the address asks for, in its order of priority', () => {
  assert.equal(asked('mode=comment&edit=1', 'measure'), 'comment');
  assert.equal(asked('mode=preview', 'measure'), 'preview');
  assert.equal(asked('mode=other&edit=1&measure=1'), 'edit');
  assert.equal(asked('edit=0&measure=1&comment-mode=1'), 'measure');
  assert.equal(asked('comment-mode=1&toolbar=collapsed'), 'comment');
  assert.equal(asked('comment=C-001'), 'comment');
  assert.equal(asked('comment=', 'edit'), 'edit');
  assert.equal(asked('measure=0', 'edit'), 'edit');
  assert.equal(asked('comment-mode=0', 'edit'), 'edit');
  assert.equal(asked('toolbar=collapsed', 'edit'), 'preview');
});

test('without one, the mode kept for the tab, whatever it is', () => {
  assert.equal(asked('', 'edit'), 'edit');
  assert.equal(asked('toolbar=none', 'anything'), 'anything');
  assert.equal(asked(''), 'preview');
});

test('the keys of the modes, in either case', () => {
  assert.deepEqual(keyAction('p', 'edit'), { kind: 'mode', mode: 'preview' });
  assert.deepEqual(keyAction('E', 'preview'), { kind: 'mode', mode: 'edit' });
  assert.deepEqual(keyAction('m', 'preview'), { kind: 'mode', mode: 'measure' });
  assert.deepEqual(keyAction('c', 'comment'), { kind: 'mode', mode: 'comment' });
  assert.deepEqual(keyAction('p', 'preview'), { kind: 'mode', mode: 'preview' });
  assert.deepEqual(keyAction('Escape', 'edit'), { kind: 'mode', mode: 'preview' });
  assert.equal(keyAction('Escape', 'preview'), null);
});

test('the other keys', () => {
  assert.deepEqual(keyAction('.', 'edit'), { kind: 'collapse' });
  assert.deepEqual(keyAction('?', 'edit'), { kind: 'shortcuts' });
  assert.deepEqual(keyAction(']', 'edit'), { kind: 'state', step: 1 });
  assert.deepEqual(keyAction('[', 'edit'), { kind: 'state', step: -1 });
  for (const key of ['x', 'Enter', 'constructor', '__proto__']) assert.equal(keyAction(key, 'edit'), null, key);
});

test('the next and the previous index go round', () => {
  assert.equal(steppedIndex(1, 1, 3), 2);
  assert.equal(steppedIndex(2, 1, 3), 0);
  assert.equal(steppedIndex(2, -1, 3), 1);
  assert.equal(steppedIndex(0, -1, 3), 2);
});
