// Pure rules of `npm run check`, texts: every space that has texts has them in every language with the same keys; a key a page or
// a component uses is defined in its chain (the shared texts, those of the spaces above it and its own). No I/O.
import { chainOf, dirOf } from '../../lib/core/spaces.js';
import { UI_LAYOUT } from './layout.mjs';

const { i18n: I18N } = UI_LAYOUT;

/** The attributes and calls that give a text key (label, hint, error, title, placeholder…): a key given to a component counts as used. */
const KEY_PATTERNS = [
  /data-i18n="([\w.-]+)"/g,
  /\s(?:label|hint|error|title|placeholder|eyebrow|subtitle|heading|message|action|value-key|back-label|count-label|region|text-key|aria-label-key|suffix-label|counter)="([\w-]+\.[\w.-]+)"/g,
  /label: '([\w.-]+)'/g,
  /data-i18n-attr="([^"]+)"/g,
];
/** The options of a segmented control: options="value|key|icon|shortcut; …". */
const OPTION_KEYS = /\soptions="([^"]+)"/g;

/** The text keys a page or component source uses, in the order they are found (comments left out). */
export function keysIn(source) {
  const text = source.replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
  const keys = [];
  for (const pattern of KEY_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const values = pattern.source.includes('attr') ? match[1].split(';').map((pair) => pair.split(':')[1]?.trim()) : [match[1]];
      keys.push(...values.filter((value) => value && !value.includes('$')));
    }
  }
  for (const match of text.matchAll(OPTION_KEYS)) {
    keys.push(...match[1].split(';').map((option) => option.split('|')[1]?.trim()).filter((key) => key && /^[\w-]+\.[\w.-]+$/.test(key)));
  }
  return keys;
}

/**
 * Where each key is used.
 * @param {{ file: string, space: string, text: string }[]} sources the .html and .js of the pages and components, `file` as shown
 * @returns {Map<string, { file: string, space: string }[]>}
 */
export function usedKeys(sources) {
  const used = new Map();
  for (const { file, space, text } of sources) {
    for (const key of keysIn(text)) used.set(key, [...(used.get(key) ?? []), { file, space }]);
  }
  return used;
}

/** The plural forms a key may be defined by (`<key>.one` and `<key>.other` define `<key>`). */
const PLURAL_FORM = /\.(zero|one|two|few|many|other)$/;

/**
 * The dictionaries of a space, one per language (the text of a missing file is null), and what is wrong with the files: the
 * shared space needs every language file; a space with texts has them in every language.
 * @param {{ languages: string[] }} config
 * @param {{ id: string }} space
 * @param {Map<string, string | null> | undefined} texts the text of each language file of the space
 * @returns {{ dictionaries: Record<string, Record<string, string>>, errors: string[] }}
 */
function dictionariesOf(config, space, texts) {
  const errors = [];
  const dictionaries = {};
  const dir = dirOf(space.id);
  for (const code of config.languages) {
    const text = texts?.get(code) ?? null;
    if (text === null) {
      if (!space.id) errors.push(`${I18N}/${code}.json: missing`);
      continue;
    }
    try {
      dictionaries[code] = JSON.parse(text);
    } catch {
      errors.push(`${dir}${I18N}/${code}.json: not valid JSON`);
      dictionaries[code] = {};
    }
  }
  const missing = config.languages.filter((code) => !dictionaries[code]);
  if (space.id && missing.length && missing.length < config.languages.length) errors.push(`${dir}${I18N}/: ${missing.map((code) => `${code}.json`).join(', ')} missing (a space with texts has them in every language)`);
  for (const code of config.languages) dictionaries[code] ??= {};
  return { dictionaries, errors };
}

/** Every language has the keys of the default language and no other. */
function sameKeysErrors(config, dir, dictionaries) {
  const errors = [];
  const reference = dictionaries[config.defaultLanguage];
  for (const code of config.languages) {
    for (const key of Object.keys(reference)) if (!(key in dictionaries[code])) errors.push(`${dir}${I18N}/${code}.json: missing ${key}`);
    for (const key of Object.keys(dictionaries[code])) if (!(key in reference)) errors.push(`${dir}${I18N}/${code}.json: ${key} not in ${config.defaultLanguage}.json`);
  }
  return errors;
}

/** The text key of a use is defined in the chain of its space (a plural key by its `.one` and `.other` forms). */
function undefinedKeyErrors(config, levels, used) {
  const errors = [];
  const seen = (space) => Object.assign({}, ...chainOf(space).map((level) => levels[level] ?? {}));
  for (const [key, uses] of used) {
    for (const { file, space } of uses) {
      const reference = seen(space);
      const defined = key in reference || (`${key}.one` in reference && `${key}.other` in reference);
      if (!defined) errors.push(`${file}: text key ${key} not in the ${config.defaultLanguage}.json of ${space ? `its chain (${chainOf(space).map((level) => `${dirOf(level)}${I18N}`).join(', ')})` : `${I18N}/`}`);
    }
  }
  return errors;
}

/** A key defined in a space and used by nothing in the space nor below it. */
function unusedKeyWarnings(spaces, levels, used) {
  const warnings = [];
  for (const space of spaces) {
    for (const key of Object.keys(levels[space.id] ?? {})) {
      const base = key.replace(PLURAL_FORM, '');
      const usedBelow = [key, base].some((name) => (used.get(name) ?? []).some((use) => chainOf(use.space).includes(space.id)));
      if (!usedBelow) warnings.push(`${dirOf(space.id)}${I18N}: ${key} is not used`);
    }
  }
  return warnings;
}

/**
 * The texts of every space and language, and the keys the design uses.
 * @param {{ config: any, spaces: { id: string }[], texts: Map<string, Map<string, string | null>>, used: Map<string, { file: string, space: string }[]> }} input
 * `texts`: for each space, the text of each language file (null when it is not there).
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function textProblems({ config, spaces, texts, used }) {
  const errors = [];
  const levels = {};
  for (const space of spaces) {
    const { dictionaries, errors: fileErrors } = dictionariesOf(config, space, texts.get(space.id));
    errors.push(...fileErrors, ...sameKeysErrors(config, dirOf(space.id), dictionaries));
    levels[space.id] = dictionaries[config.defaultLanguage];
  }
  errors.push(...undefinedKeyErrors(config, levels, used));
  return { errors, warnings: unusedKeyWarnings(spaces, levels, used) };
}
