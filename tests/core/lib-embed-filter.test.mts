// The filter of the insert dialog of a document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { embedSearchText, holdsEveryWord } from '../../dist/toolkit/lib/core/embed-filter.js';

test('a choice is searched in its name then its id, in lower case', () => {
  assert.equal(embedSearchText('Home (Client/Web)', 'client/web/Home'), 'home (client/web) client/web/home');
});

test('every word typed is in the text, in any order and any letter case', () => {
  const text = 'system overview arch/main';
  for (const typed of ['', '   ', 'over', 'MAIN System', '  view\t\narch ', 'overview arch/main', 'w a']) assert.equal(holdsEveryWord(text, typed), true, typed);
  for (const typed of ['home', 'system home', 'systemoverview']) assert.equal(holdsEveryWord(text, typed), false, typed);
});
