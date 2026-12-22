// The eight languages of the toolkit have the same keys (invariant of dezaign-toolkit-conventions section 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const dir = new URL('../../dist/toolkit/lib/i18n/', import.meta.url);

test('every language has the keys of English', async () => {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.json'));
  assert.deepEqual(files.sort(), ['de.json', 'en.json', 'es.json', 'fr.json', 'ja.json', 'ko.json', 'pt.json', 'zh.json']);
  const keys = async (name) => Object.keys(JSON.parse(await readFile(new URL(name, dir), 'utf8'))).sort();
  const english = await keys('en.json');
  for (const name of files) assert.deepEqual(await keys(name), english, name);
});
