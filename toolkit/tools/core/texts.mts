// Pure rules of the texts of the design (content/ui/i18n/<lang>.json, or keys.ts and <lang>.ts): which keys and values are
// acceptable, which keys a markup key stands for (plural forms), which placeholders a text must keep, how a JSON dictionary is
// written back. No I/O (app/shared/texts.mts reads and writes the files).
import { DesignError } from './errors.mjs';
import { sortedKeys } from './tree.mjs';
import type { Dictionary } from './tree.mjs';
import { FOLDER_PARTS, UI_LAYOUT } from './layout.mjs';
import { isDeclaration } from './scripts.mjs';

const KEY = /^[\w-]+(\.[\w-]+)+$/;
const PLURAL = Object.freeze(['zero', 'one', 'two', 'few', 'many', 'other']);
const placeholders = (text: unknown) => [...String(text ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

/** The key, or an error when it is not a text key. */
export function checkKey(key: unknown): string {
  // `as`: the pattern reads the value as a text, it does not prove it is one (an array of one text passes too, as in 0.1.x)
  if (!KEY.test((key as string | undefined) ?? '')) throw new DesignError('text-key', `Not a text key: ${key}`, { key });
  return key as string;
}

/**
 * The key itself, or its plural forms (key.one, key.other…) when the markup gives a count.
 * @param known every key of every language
 */
export function formsOf(key: string, known: ReadonlySet<string>): string[] {
  const forms = known.has(key) ? [key] : PLURAL.map((form) => `${key}.${form}`).filter((name) => known.has(name));
  if (!forms.length) throw new DesignError('text-unknown', `Unknown text key: ${key}`, { key });
  return forms;
}

/** The text cleaned, or an error when it is empty, too long or holds control characters. */
export function checkValue(value: unknown) {
  const text = String(value ?? '');
  if (!text.trim() || text.length > 2000 || /[\u0000-\u0008\u000b-\u001f]/.test(text)) {
    throw new DesignError('text-value', 'A text cannot be empty, longer than 2000 characters, or hold control characters');
  }
  return text;
}

/**
 * No unknown placeholder (it would show as is); every one kept, except in a plural form ("One item" for {count} = 1).
 * @param text the new text
 * @param model the text whose placeholders are expected (default language, else the language's own)
 */
export function checkPlaceholders(key: string, text: string, model: string | undefined) {
  const expected = placeholders(model).split(',').filter(Boolean);
  const given = placeholders(text).split(',').filter(Boolean);
  // `!`: split always gives at least one part
  const plural = PLURAL.includes(key.split('.').pop()!);
  const unknown = given.filter((name) => !expected.includes(name));
  const lost = plural ? [] : expected.filter((name) => !given.includes(name));
  if (unknown.length || lost.length) {
    throw new DesignError('text-placeholders', `The placeholders must stay {${expected.join('}, {')}}${unknown.length ? ` (unknown: {${unknown.join('}, {')}})` : ''}`, { expected, unknown });
  }
}

/** The dictionary with the key set, keys in alphabetical order, as the files are kept; the file text. */
export function serializeDictionary(dictionary: Dictionary, key: string, text: string, newline: string) {
  return `${JSON.stringify(sortedKeys({ ...dictionary, [key]: text }), null, 2).replace(/\n/g, newline)}${newline}`;
}

/** The pattern that finds the exact key in a source file (not inside a longer key). */
export function usePattern(key: string) {
  return new RegExp(`(?<![\\w.-])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-]|\\.[\\w])`);
}

/** Whether a design file (path relative to content/ui/) can use text keys: a page or component script or markup. */
export function mayUseTexts(path: string) {
  return /\.(html|js|ts)$/.test(path) && !isDeclaration(path) && new RegExp(`(^|/)(${FOLDER_PARTS.join('|')})/`).test(path) && !path.startsWith(`${UI_LAYOUT.screenshots}/`);
}
