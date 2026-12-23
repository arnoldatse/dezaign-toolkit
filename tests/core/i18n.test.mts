// The eight languages of the toolkit have the same keys and the same placeholders (invariant of dezaign-toolkit-conventions
// section 4), as the build publishes them: JSON, made from the typed texts of toolkit/lib/i18n/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// Each `!` below: the test builds or reads that element just above, so it is there.

const dir = new URL('../../dist/toolkit/lib/i18n/', import.meta.url);
const LANGUAGES = ['de.json', 'en.json', 'es.json', 'fr.json', 'ja.json', 'ko.json', 'pt.json', 'zh.json'];
const read = async (name: string): Promise<Record<string, string>> => JSON.parse(await readFile(new URL(name, dir), 'utf8'));
const placeholders = (text: string) => (text.match(/\{[^{}]*\}/g) ?? []).sort();

test('the package holds one JSON file per language and the keys, no compiled dictionary', async () => {
  assert.deepEqual((await readdir(dir)).sort(), [...LANGUAGES, 'keys.d.ts', 'keys.js'].sort());
});

test('every language has the keys of English', async () => {
  const keys = async (name: string) => Object.keys(await read(name)).sort();
  const english = await keys('en.json');
  for (const name of LANGUAGES) assert.deepEqual(await keys(name), english, name);
});

test('every text has the placeholders of the English one', async () => {
  const english = await read('en.json');
  assert.ok(Object.values(english).some((text) => placeholders(text).length), 'there are placeholders to compare');
  for (const name of LANGUAGES) {
    const texts = await read(name);
    for (const [key, text] of Object.entries(english)) assert.deepEqual(placeholders(texts[key]!), placeholders(text), `${name}: ${key}`);
  }
});
