// The use cases of the texts of the design (ui/i18n/<lang>.json, and a space's own: ui/<space>/i18n/<lang>.json), read and
// written by the Edit mode (lib/editor.js, through serve.mjs). A text is a key: changing it changes every page and component that
// sees the key, in that language only. A page sees the texts of its chain (lib/core/spaces.js): a key of a lower space wins.
// The rules are in core/texts.mjs; the files are reached through the DesignFiles port.
import { checkKey, checkPlaceholders, checkValue, formsOf, mayUseTexts, serializeDictionary, usePattern } from '../../core/texts.mjs';
import { chainOf, dirOf } from '../../../lib/core/spaces.js';
import { checkedSpaceId } from '../../core/spaces-config.mjs';
import { LAYOUT, UI_LAYOUT } from '../../core/layout.mjs';
import { newlineOf } from '../../core/tree.mjs';
import { filesUnder, parentOf, readDesign, readExisting } from '../shared/files.mjs';
import { textLanguageError, textNewKeyError } from './errors.mjs';

const UI = LAYOUT.ui; // the UI design's own files

/** The space cleaned ('' for the shared one): never a path out of ui/. */
const cleanSpace = (space) => (space ? checkedSpaceId(space) : '');

const fileOf = (lang, level = '') => `${UI}/${dirOf(level)}${UI_LAYOUT.i18n}/${lang}.json`;
const readLevel = async (files, lang, level = '') => JSON.parse((await files.read(fileOf(lang, level))) ?? '{}');
// the texts a page of the space sees in that language: every level of its chain merged
const readLanguage = async (files, lang, space = '') => Object.assign({}, ...(await Promise.all(chainOf(space).map((level) => readLevel(files, lang, level)))));

/** The lowest level of the chain that has the key (in any language): where the text is written; null when none has it. */
async function levelOf(files, key, space, languages) {
  for (const level of chainOf(space).reverse()) {
    for (const lang of languages) if ((await readLevel(files, lang, level))[key] !== undefined) return level;
  }
  return null;
}

/** The design files that use the key: its exact name in a page or a component of any space (markup, script, contract). */
async function usesOf(files, key) {
  const pattern = usePattern(key);
  const uses = [];
  for (const file of await filesUnder(files, UI)) {
    const path = file.slice(UI.length + 1);
    if (!mayUseTexts(path)) continue;
    if (pattern.test(await readExisting(files, file))) uses.push(path);
  }
  return uses;
}

/**
 * @typedef {object} TextReading
 * @property {string} key
 * @property {string[]} forms the key itself, or its plural forms (key.one, key.other…) when the markup gives a count
 * @property {string[]} languages
 * @property {string} defaultLanguage
 * @property {Record<string, Record<string, string | null>>} values the text of each form in each language
 * @property {string | null} level the lowest level of the chain that has the key
 * @property {string[]} uses the files that use the key, relative to ui/
 */

export class ReadTextUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ key: string, space?: string }} input @returns {Promise<TextReading>} */
  async execute({ key, space: asked = '' }) {
    checkKey(key);
    const space = cleanSpace(asked);
    const config = await readDesign(this.files);
    const languages = config.languages;
    const dictionaries = Object.fromEntries(await Promise.all(languages.map(async (lang) => [lang, await readLanguage(this.files, lang, space)])));
    const known = new Set(languages.flatMap((lang) => Object.keys(dictionaries[lang])));
    const forms = formsOf(key, known);
    const values = Object.fromEntries(forms.map((name) => [name, Object.fromEntries(languages.map((lang) => [lang, dictionaries[lang][name] ?? null]))]));
    return { key, forms, languages, defaultLanguage: config.defaultLanguage, values, level: await levelOf(this.files, forms[0], space, languages), uses: await usesOf(this.files, key) };
  }
}

/**
 * Writes one text where the page gets it from (the lowest level of its chain that has the key); it keeps the {placeholders} of
 * the default language (a plural form may drop one). An agent adds the new keys.
 */
export class SetTextUseCase {
  /** @param {{ files: import('../ports.mjs').DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /**
   * @param {{ lang: string, key: string, value: unknown, space?: string }} input
   * @returns {Promise<{ lang: string, key: string, value: string, before: string | null, level: string }>}
   */
  async execute({ lang, key, value, space: asked = '' }) {
    const space = cleanSpace(asked);
    const config = await readDesign(this.files);
    if (!config.languages.includes(lang)) throw textLanguageError(lang);
    checkKey(key);
    const text = checkValue(value);
    const reference = (await readLanguage(this.files, config.defaultLanguage, space))[key];
    const seen = await readLanguage(this.files, lang, space);
    if (reference === undefined && seen[key] === undefined) throw textNewKeyError(key);
    const level = (await levelOf(this.files, key, space, config.languages)) ?? '';
    const own = await readLevel(this.files, lang, level);
    checkPlaceholders(key, text, reference ?? seen[key]);
    const path = fileOf(lang, level);
    await this.files.makeFolder(parentOf(path));
    const raw = (await this.files.read(path)) ?? '{}\n';
    const before = own[key] ?? null;
    await this.files.write(path, serializeDictionary(own, key, text, newlineOf(raw)));
    return { lang, key, value: text, before, level };
  }
}
