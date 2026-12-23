// Which files a move of texts writes, and with what (core/text-move.mts). The data is a space as read: a typed or a JSON one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textMovePlan } from '../../dist/toolkit/tools/core/text-move.mjs';
import type { SpaceTextFiles } from '../../dist/toolkit/tools/core/text-move.mjs';
import type { TextEntry } from '../../dist/toolkit/tools/core/text-files.mjs';
import { keysFile, readKeysFile, readTextsFile, textsFile } from '../../dist/toolkit/tools/core/text-files.mjs';
import { jsonText } from '../../dist/toolkit/tools/core/tree.mjs';
import { refused } from './helpers/refused.mts';

type Parse = (path: string, text: string | null) => { entries: TextEntry[]; dictionary: Record<string, string> };
const byLang = (space: string, extension: string, contents: Record<string, string | null>, parse: Parse) => new Map(Object.entries(contents).map(([lang, source]) => {
  const path = `${space ? `ui/${space}` : 'ui'}/i18n/${lang}.${extension}`;
  return [lang, { path, source, ...parse(path, source) }];
}));
const jsonSpace = (space: string, contents: Record<string, string | null>): SpaceTextFiles => ({
  space,
  format: 'json',
  hasTexts: Object.values(contents).some((text) => text !== null),
  languages: byLang(space, 'json', contents, (path, text) => ({ dictionary: JSON.parse(text ?? '{}'), entries: [] })),
});
const typedParse = (path: string, text: string | null) => {
  const entries = text === null ? [] : readTextsFile(path, text);
  return { entries, dictionary: Object.fromEntries(entries.map(({ key, value }) => [key, value])) };
};
const typedSpace = (space: string, names: string[], contents: Record<string, string | null>): SpaceTextFiles => {
  const source = keysFile(names, '\n');
  return {
    space,
    format: 'typed',
    hasTexts: true,
    keys: { path: `ui/${space}/i18n/keys.ts`, source, entries: readKeysFile('keys.ts', source), dictionary: {} },
    languages: byLang(space, 'ts', contents, typedParse),
  };
};
const ts = (lang: string, dictionary: Record<string, string>) => textsFile(lang, dictionary, Object.keys(dictionary), '\n');
const move = (source: SpaceTextFiles, target: SpaceTextFiles) => textMovePlan({ id: 'login', source, target, languages: ['en', 'fr'] });

test('JSON to JSON: sorted keys, the line endings of each file, the target before the source', () => {
  const source = jsonSpace('client', { en: '{"login.b":"B","x.y":"X","login.a":"A"}', fr: '{}' });
  const target = jsonSpace('shop', { en: '{\r\n"z.z":"Z"}', fr: null });
  assert.deepEqual(move(source, target), {
    moved: 2,
    kept: [],
    becomesTyped: false,
    target: [{ path: 'ui/shop/i18n/en.json', text: jsonText({ 'login.a': 'A', 'login.b': 'B', 'z.z': 'Z' }, '\r\n') }],
    source: [{ path: 'ui/client/i18n/en.json', text: jsonText({ 'x.y': 'X' }) }],
  });
});

test('typed to a space that becomes typed: every language, keys in one sorted order', () => {
  const source = typedSpace('client', ['login.z', 'login.a'], { en: ts('en', { 'login.z': 'Z', 'login.a': 'A' }), fr: ts('fr', {}) });
  const plan = move(source, jsonSpace('shop', { en: null, fr: null }));
  assert.equal(plan.becomesTyped, true);
  assert.deepEqual(plan.target, [
    { path: 'ui/shop/i18n/en.ts', text: ts('en', { 'login.a': 'A', 'login.z': 'Z' }) },
    { path: 'ui/shop/i18n/fr.ts', text: ts('fr', {}) },
    { path: 'ui/shop/i18n/keys.ts', text: keysFile(['login.a', 'login.z'], '\n') },
  ]);
  assert.deepEqual(plan.source.map(({ path }) => path), ['ui/client/i18n/en.ts', 'ui/client/i18n/keys.ts']);
});

test('nothing to move writes nothing, whatever the formats; two formats with something to move are refused', () => {
  const typed = typedSpace('client', ['x.y'], { en: ts('en', { 'x.y': 'X' }), fr: ts('fr', {}) });
  const json = jsonSpace('shop', { en: '{}', fr: null });
  assert.deepEqual(move(typed, json), { moved: 0, kept: [], becomesTyped: false, target: [], source: [] });
  refused(() => move(jsonSpace('client', { en: '{"login.a":"A"}', fr: null }), typedSpace('shop', [], { en: null, fr: null })), 'text-format-mixed', 'The texts of client and of shop are not in the same format (JSON and typed): convert the JSON one first with the migrate command', { from: 'client', to: 'shop' });
});
