// Pure rules of `npm run check`, texts: every space that has texts has them in every language with the same keys; a key a page or
// a component uses is defined in its chain (the shared texts, those of the spaces above it and its own). The texts of a space are
// JSON, or typed (then keys.ts lists its keys). No I/O.
import { chainOf, dirOf } from '../../lib/core/spaces.js';
import { DesignError, fileNotUtf8Error } from './errors.mjs';
import { UI_LAYOUT, textFile } from './layout.mjs';
import { dictionaryOf, readKeysFile, readTextsFile } from './text-files.mjs';
import type { TextFormat } from './layout.mjs';
import type { DesignConfig } from '../../lib/core/design-config.js';
import { withoutMarkupComments } from './tree.mjs';
import type { Dictionary } from './tree.mjs';
import type { Problems, SpaceRef } from './check-design.mjs';

/** Where a key is used: the file as shown, and its space. */
export interface KeyUse {
  file: string;
  space: string;
  /** a literal of a TypeScript source that no markup pattern reads (the type check judges those): it only counts as used */
  literal?: true;
}
/** The languages of design.json. */
export type Languages = Pick<DesignConfig, 'languages' | 'defaultLanguage'>;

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

// whole-line `//` comments and markup comments (the blank before `//` stays on its line: linear on many empty lines)
const withoutComments = (source: string) => withoutMarkupComments(source.replace(/^[^\S\r\n]*\/\/.*$/gm, ''));

/** A literal that could be a text key: in TypeScript a key is often written alone (StringKeys['home.title']). */
const LITERAL = /(['"`])([\w.-]+)\1/g;
// `!`: the groups of the pattern are always there
const literalsIn = (text: string) => [...text.matchAll(LITERAL)].map((match) => match[2]!);

// the keys the markup patterns read in a source without its comments, in the order they are found
function markupKeys(text: string) {
  const keys: string[] = [];
  // `!`: every pattern has its group
  for (const pattern of KEY_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const values = pattern.source.includes('attr') ? match[1]!.split(';').map((pair) => pair.split(':')[1]?.trim()) : [match[1]];
      // `as`: the empty and missing values are filtered out
      keys.push(...(values.filter((value) => value && !value.includes('$')) as string[]));
    }
  }
  for (const match of text.matchAll(OPTION_KEYS)) {
    keys.push(...(match[1]!.split(';').map((option) => option.split('|')[1]?.trim()).filter((key) => key && /^[\w-]+\.[\w.-]+$/.test(key)) as string[]));
  }
  return keys;
}

/** The text keys a page or component source uses, in the order they are found (comments left out). */
export const keysIn = (source: string) => markupKeys(withoutComments(source));

/**
 * Where each key is used. In a .ts file, a literal that could be a key and that no markup pattern reads is one more use,
 * marked `literal`.
 * @param sources the .html, .js and .ts of the pages and components, `file` as shown
 */
export function usedKeys(sources: (KeyUse & { text: string })[]) {
  const used = new Map<string, KeyUse[]>();
  for (const { file, space, text } of sources) {
    const code = withoutComments(text);
    const keys = markupKeys(code);
    const add = (key: string, use: KeyUse) => used.set(key, [...(used.get(key) ?? []), use]);
    for (const key of keys) add(key, { file, space });
    if (!file.endsWith('.ts')) continue;
    const read = new Set(keys);
    for (const key of new Set(literalsIn(code))) if (!read.has(key)) add(key, { file, space, literal: true });
  }
  return used;
}

/** The plural forms a key may be defined by (`<key>.one` and `<key>.other` define `<key>`). */
const PLURAL_FORM = /\.(zero|one|two|few|many|other)$/;

/** The texts of a space as they are on disk: the text of each language file, null when it is not there. */
export type SpaceTexts =
  | { format: 'json'; keys: null; files: ReadonlyMap<string, string | null> }
  | {
    format: 'typed';
    /** the text of keys.ts */
    keys: string;
    files: ReadonlyMap<string, string | null>;
    /** the names of the .json files still beside the typed ones */
    leftover?: readonly string[] | undefined;
    /** the names of the files that are not UTF-8, which the server does not serve: their text is empty */
    notUtf8?: readonly string[];
  };

const NO_TEXTS: SpaceTexts = Object.freeze({ format: 'json', keys: null, files: new Map<string, string | null>() });

/** What a file gives: what it holds, or nothing and why. */
function parsed(read: () => Dictionary, path: string): { dictionary: Dictionary; error?: string } {
  try {
    return { dictionary: read() };
  } catch (error) {
    if (error instanceof DesignError) return { dictionary: {}, error: error.message };
    if (error instanceof SyntaxError) return { dictionary: {}, error: `${path}: not valid JSON` };
    throw error;
  }
}

/**
 * The dictionaries of a space, one per language, and what is wrong with the files: the shared space needs every language
 * file; a space with texts (typed: it has keys.ts) has them in every language.
 */
function dictionariesOf(config: Languages, space: SpaceRef, texts: SpaceTexts) {
  const errors: string[] = [];
  // no prototype, here and in `Levels`: a language or a space named as a property every object has is an entry like another
  const dictionaries: Record<string, Dictionary> = Object.create(null);
  /** the languages whose file is not read: their keys are not compared */
  const unread = new Set<string>();
  const dir = dirOf(space.id);
  const { format, files } = texts;
  for (const code of config.languages) {
    const text = files.get(code) ?? null;
    const name = textFile(code, format);
    if (text === null) {
      if (!space.id) errors.push(`${I18N}/${name}: missing`);
      continue;
    }
    const path = `${dir}${I18N}/${name}`;
    if (texts.format === 'typed' && texts.notUtf8?.includes(name)) {
      dictionaries[code] = {};
      unread.add(code);
      errors.push(fileNotUtf8Error(path).message);
      continue;
    }
    const { dictionary, error } = parsed(() => (format === 'typed' ? dictionaryOf(readTextsFile(path, text)) : JSON.parse(text)), path);
    dictionaries[code] = dictionary;
    if (error) errors.push(error);
  }
  const missing = config.languages.filter((code) => !dictionaries[code]);
  const hasTexts = format === 'typed' || missing.length < config.languages.length;
  if (space.id && missing.length && hasTexts) errors.push(`${dir}${I18N}/: ${missing.map((code) => textFile(code, format)).join(', ')} missing (a space with texts has them in every language)`);
  for (const code of config.languages) dictionaries[code] ??= {};
  return { dictionaries, unread, errors, hasTexts };
}

/** The keys every language of a space has, and the name of the file that says so; `keys` is null when keys.ts cannot be read. */
function referenceOf(config: Languages, dir: string, texts: SpaceTexts, dictionaries: Record<string, Dictionary>) {
  // `!`: every language has its dictionary (dictionariesOf); a default language outside them stops the check, as in 0.1.x
  if (texts.format !== 'typed') return { name: textFile(config.defaultLanguage, 'json'), keys: dictionaries[config.defaultLanguage]!, errors: [] };
  const path = `${dir}${I18N}/${UI_LAYOUT.textKeys}`;
  if (texts.notUtf8?.includes(UI_LAYOUT.textKeys)) return { name: UI_LAYOUT.textKeys, keys: null, errors: [fileNotUtf8Error(path).message] };
  const { dictionary, error } = parsed(() => dictionaryOf(readKeysFile(path, texts.keys)), path);
  return { name: UI_LAYOUT.textKeys, keys: error ? null : dictionary, errors: error ? [error] : [] };
}

/** Every language has the keys of the reference and no other. */
function sameKeysErrors(languages: readonly string[], dir: string, format: TextFormat, reference: { name: string; keys: Dictionary }, dictionaries: Record<string, Dictionary>) {
  const errors: string[] = [];
  for (const code of languages) {
    const path = `${dir}${I18N}/${textFile(code, format)}`;
    for (const key of Object.keys(reference.keys)) if (!Object.hasOwn(dictionaries[code]!, key)) errors.push(`${path}: missing ${key}`);
    for (const key of Object.keys(dictionaries[code]!)) if (!Object.hasOwn(reference.keys, key)) errors.push(`${path}: ${key} not in ${reference.name}`);
  }
  return errors;
}

/** What one space has: the keys it defines, the name of the file that lists them (null without texts) and what is wrong. */
function checkSpaceTexts(config: Languages, space: SpaceRef, texts: SpaceTexts) {
  const dir = dirOf(space.id);
  const { dictionaries, unread, errors, hasTexts } = dictionariesOf(config, space, texts);
  const reference = referenceOf(config, dir, texts, dictionaries);
  errors.push(...reference.errors);
  // null: keys.ts cannot be read. A missing dictionary of the default language is not null: it stops the check below
  if (reference.keys !== null) errors.push(...sameKeysErrors(config.languages.filter((code) => !unread.has(code)), dir, texts.format, { name: reference.name, keys: reference.keys }, dictionaries));
  const warnings = texts.format === 'typed' ? (texts.leftover ?? []).map((file) => `${dir}${I18N}/${file}: not used (this space has typed texts), delete it`) : [];
  // without its keys.ts, the keys of every language read stand for them, so that no key one of them has is said undefined
  const level: Dictionary | undefined = reference.keys === null ? Object.assign({}, ...Object.values(dictionaries)) : reference.keys;
  return { level, name: hasTexts ? reference.name : null, errors, warnings };
}

/** What the levels of a chain define: the keys of each, and the files that list them. */
interface Levels {
  keys: Record<string, Dictionary | undefined>;
  names: Record<string, string | null>;
}

/** The text key of a use is defined in the chain of its space (a plural key by its `.one` and `.other` forms). */
function undefinedKeyErrors(config: Languages, levels: Levels, used: ReadonlyMap<string, KeyUse[]>) {
  const errors: string[] = [];
  const seen = (space: string): Dictionary => Object.assign({}, ...chainOf(space).map((level) => levels.keys[level] ?? {}));
  const listedIn = (space: string) => [...new Set(chainOf(space).map((level) => levels.names[level]).filter(Boolean))].join(' or ') || textFile(config.defaultLanguage, 'json');
  for (const [key, uses] of used) {
    for (const { file, space } of uses.filter((use) => !use.literal)) {
      const reference = seen(space);
      const has = (name: string) => Object.hasOwn(reference, name);
      const defined = has(key) || (has(`${key}.one`) && has(`${key}.other`));
      if (!defined) errors.push(`${file}: text key ${key} not in the ${listedIn(space)} of ${space ? `its chain (${chainOf(space).map((level) => `${dirOf(level)}${I18N}`).join(', ')})` : `${I18N}/`}`);
    }
  }
  return errors;
}

/** A key defined in a space and used by nothing in the space nor below it. */
function unusedKeyWarnings(spaces: SpaceRef[], levels: Record<string, Dictionary | undefined>, used: ReadonlyMap<string, KeyUse[]>) {
  const warnings: string[] = [];
  for (const space of spaces) {
    for (const key of Object.keys(levels[space.id] ?? {})) {
      const base = key.replace(PLURAL_FORM, '');
      const usedBelow = [key, base].some((name) => (used.get(name) ?? []).some((use) => chainOf(use.space).includes(space.id)));
      if (!usedBelow) warnings.push(`${dirOf(space.id)}${I18N}: ${key} is not used`);
    }
  }
  return warnings;
}

export interface TextInput {
  config: Languages;
  spaces: SpaceRef[];
  texts: ReadonlyMap<string, SpaceTexts>;
  used: ReadonlyMap<string, KeyUse[]>;
}

/** The one warning that names every space whose texts are still in JSON (in the order of the spaces). */
function jsonTextsWarnings(spaces: readonly string[]) {
  if (!spaces.length) return [];
  const folders = spaces.map((space) => `${dirOf(space)}${I18N}/`).join(', ');
  return [`${folders}: texts in JSON, still read; the migrate command converts them to typed texts`];
}

/** The texts of every space and language, and the keys the design uses. */
export function textProblems({ config, spaces, texts, used }: TextInput): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  const levels: Levels = { keys: Object.create(null), names: Object.create(null) };
  const inJson: string[] = [];
  for (const space of spaces) {
    const spaceTexts = texts.get(space.id) ?? NO_TEXTS;
    const found = checkSpaceTexts(config, space, spaceTexts);
    if (spaceTexts.format === 'json' && found.name !== null) inJson.push(space.id);
    errors.push(...found.errors);
    warnings.push(...found.warnings);
    levels.keys[space.id] = found.level;
    levels.names[space.id] = found.name;
  }
  errors.push(...undefinedKeyErrors(config, levels, used));
  return { errors, warnings: [...jsonTextsWarnings(inJson), ...warnings, ...unusedKeyWarnings(spaces, levels.keys, used)] };
}
