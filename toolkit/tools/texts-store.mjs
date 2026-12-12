// The texts of the design (content/ui/i18n/<lang>.json, and a space's own: content/ui/<space>/i18n/<lang>.json), read and
// written by the Edit mode (lib/editor.js, through serve.mjs). A text is a key: changing it changes every page and component
// that sees the key, in that language only. A page sees the texts of its chain (lib/spaces.js): a key of a lower space wins.
//   readText(key, space)              { key, forms, values: { <form>: { <lang>: text | null } }, level, uses: [files] }
//   setText({ lang, key, value, space })   writes one text where the page gets it from (the lowest level of its chain that
//                                     has the key); it keeps the {placeholders} of the default language (a plural form may drop one)
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { dirname, join, relative } from 'node:path';
import { chainOf, checkSpaceId } from '../lib/spaces.js';

const cleanSpace = (space) => (space ? checkSpaceId(space) : ''); // never a path out of content/ui/

const ROOT = UI; // the UI design's own files
const CONFIG = join(CONTENT, 'design.json');
const KEY = /^[\w-]+(\.[\w-]+)+$/;
const PLURAL = ['zero', 'one', 'two', 'few', 'many', 'other'];
const placeholders = (text) => [...String(text ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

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
  if (!KEY.test(key ?? '')) throw new Error(`Not a text key: ${key}`);
  const space = cleanSpace(asked);
  const config = await readConfig();
  const languages = config.languages;
  const dictionaries = Object.fromEntries(await Promise.all(languages.map(async (lang) => [lang, await readLanguage(lang, space)])));
  const known = new Set(languages.flatMap((lang) => Object.keys(dictionaries[lang])));
  const forms = known.has(key) ? [key] : PLURAL.map((form) => `${key}.${form}`).filter((name) => known.has(name));
  if (!forms.length) throw new Error(`Unknown text key: ${key}`);
  const values = Object.fromEntries(forms.map((name) => [name, Object.fromEntries(languages.map((lang) => [lang, dictionaries[lang][name] ?? null]))]));
  return { key, forms, languages, defaultLanguage: config.defaultLanguage, values, level: await levelOf(forms[0], space, languages), uses: await usesOf(key) };
}

export async function setText({ lang, key, value, space: asked = '' }) {
  const space = cleanSpace(asked);
  const config = await readConfig();
  if (!config.languages.includes(lang)) throw new Error(`Not a language of the design: ${lang}`);
  if (!KEY.test(key ?? '')) throw new Error(`Not a text key: ${key}`);
  const text = String(value ?? '');
  if (!text.trim() || text.length > 2000 || /[\u0000-\u0008\u000b-\u001f]/.test(text)) throw new Error('A text cannot be empty, longer than 2000 characters, or hold control characters');
  const reference = (await readLanguage(config.defaultLanguage, space))[key];
  const seen = await readLanguage(lang, space);
  if (reference === undefined && seen[key] === undefined) throw new Error(`Unknown text key: ${key} (an agent adds new keys)`);
  const level = (await levelOf(key, space, config.languages)) ?? '';
  const own = await readLevel(lang, level);
  // no unknown placeholder (it would show as is); every one kept, except in a plural form ("One item" for {count} = 1)
  const expected = placeholders(reference ?? seen[key]).split(',').filter(Boolean);
  const given = placeholders(text).split(',').filter(Boolean);
  const plural = PLURAL.includes(key.split('.').pop());
  const unknown = given.filter((name) => !expected.includes(name));
  const lost = plural ? [] : expected.filter((name) => !given.includes(name));
  if (unknown.length || lost.length) throw new Error(`The placeholders must stay {${expected.join('}, {')}}${unknown.length ? ` (unknown: {${unknown.join('}, {')}})` : ''}`);
  const path = fileOf(lang, level);
  await mkdir(dirname(path), { recursive: true });
  const raw = await readFile(path, 'utf8').catch(() => '{}\n');
  const newline = raw.includes('\r\n') ? '\r\n' : '\n';
  const before = own[key] ?? null;
  own[key] = text;
  // keys stay in alphabetical order, as the files are kept
  const sorted = Object.fromEntries(Object.keys(own).sort().map((name) => [name, own[name]]));
  await writeFile(path, `${JSON.stringify(sorted, null, 2).replace(/\n/g, newline)}${newline}`, 'utf8');
  return { lang, key, value: text, before, level };
}

// The design files that use the key: its exact name in a page or a component of any space (markup, script, contract)
async function usesOf(key) {
  const pattern = new RegExp(`(?<![\\w.-])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-]|\\.[\\w])`);
  const files = [];
  for (const file of await walk(ROOT)) {
    const path = relative(ROOT, file).replaceAll('\\', '/');
    if (!/\.(html|js)$/.test(file) || !/(^|\/)(pages|components)\//.test(path) || path.startsWith('screenshots/')) continue;
    if (pattern.test(await readFile(file, 'utf8'))) files.push(path);
  }
  return files;
}

async function walk(folder) {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)])));
  return nested.flat();
}
