// The texts of the design (content/ui/i18n/<lang>.json, and a space's own: content/ui/<space>/i18n/<lang>.json), read and
// written by the Edit mode (lib/editor.js, through serve.mjs). A text is a key: changing it changes every page and component
// that sees the key, in that language only. A page sees the texts of its chain (lib/core/spaces.js): a key of a lower space wins.
//   readText(key, space)              { key, forms, values: { <form>: { <lang>: text | null } }, level, uses: [files] }
//   setText({ lang, key, value, space })   writes one text where the page gets it from (the lowest level of its chain that
//                                     has the key); it keeps the {placeholders} of the default language (a plural form may drop one)
// The rules are in core/texts.mjs.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { dirname, join, relative } from 'node:path';
import { chainOf, checkSpaceId } from '../lib/core/spaces.js';
import { checkKey, formsOf, checkValue, checkPlaceholders, serializeDictionary, usePattern, mayUseTexts } from './core/texts.mjs';
import { legacy } from './legacy-error.mjs';

const cleanSpace = (space) => (space ? checkSpaceId(space) : ''); // never a path out of content/ui/

const ROOT = UI; // the UI design's own files
const CONFIG = join(CONTENT, 'design.json');

const readConfig = async () => JSON.parse(await readFile(CONFIG, 'utf8'));
const fileOf = (lang, level = '') => join(ROOT, level, 'i18n', `${lang}.json`);
const readLevel = async (lang, level = '') => JSON.parse(await readFile(fileOf(lang, level), 'utf8').catch(() => '{}'));
// the texts a page of the space sees in that language: every level of its chain merged
const readLanguage = async (lang, space = '') => Object.assign({}, ...(await Promise.all(chainOf(space).map((level) => readLevel(lang, level)))));
// the lowest level of the chain that has the key (in any language): where the text is written
async function levelOf(key, space, languages) {
  for (const level of chainOf(space).reverse()) {
    for (const lang of languages) if ((await readLevel(lang, level))[key] !== undefined) return level;
  }
  return null;
}

// The key itself, or its plural forms (key.one, key.other…) when the markup gives a count
export async function readText(key, asked = '') {
  legacy(() => checkKey(key));
  const space = cleanSpace(asked);
  const config = await readConfig();
  const languages = config.languages;
  const dictionaries = Object.fromEntries(await Promise.all(languages.map(async (lang) => [lang, await readLanguage(lang, space)])));
  const known = new Set(languages.flatMap((lang) => Object.keys(dictionaries[lang])));
  const forms = legacy(() => formsOf(key, known));
  const values = Object.fromEntries(forms.map((name) => [name, Object.fromEntries(languages.map((lang) => [lang, dictionaries[lang][name] ?? null]))]));
  return { key, forms, languages, defaultLanguage: config.defaultLanguage, values, level: await levelOf(forms[0], space, languages), uses: await usesOf(key) };
}

export async function setText({ lang, key, value, space: asked = '' }) {
  const space = cleanSpace(asked);
  const config = await readConfig();
  if (!config.languages.includes(lang)) throw new Error(`Not a language of the design: ${lang}`);
  legacy(() => checkKey(key));
  const text = legacy(() => checkValue(value));
  const reference = (await readLanguage(config.defaultLanguage, space))[key];
  const seen = await readLanguage(lang, space);
  if (reference === undefined && seen[key] === undefined) throw new Error(`Unknown text key: ${key} (an agent adds new keys)`);
  const level = (await levelOf(key, space, config.languages)) ?? '';
  const own = await readLevel(lang, level);
  legacy(() => checkPlaceholders(key, text, reference ?? seen[key]));
  const path = fileOf(lang, level);
  await mkdir(dirname(path), { recursive: true });
  const raw = await readFile(path, 'utf8').catch(() => '{}\n');
  const newline = raw.includes('\r\n') ? '\r\n' : '\n';
  const before = own[key] ?? null;
  await writeFile(path, serializeDictionary(own, key, text, newline), 'utf8');
  return { lang, key, value: text, before, level };
}

// The design files that use the key: its exact name in a page or a component of any space (markup, script, contract)
async function usesOf(key) {
  const pattern = usePattern(key);
  const files = [];
  for (const file of await walk(ROOT)) {
    const path = relative(ROOT, file).replaceAll('\\', '/');
    if (!mayUseTexts(path)) continue;
    if (pattern.test(await readFile(file, 'utf8'))) files.push(path);
  }
  return files;
}

async function walk(folder) {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)])));
  return nested.flat();
}
