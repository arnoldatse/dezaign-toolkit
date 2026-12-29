// The texts of a page of a design (lib/runtime.ts): the dictionaries of its levels, and a text by its key.
// Loaded by every page, screenshots included: it imports nothing a page does not already load.
import { fillText } from '../../../core/page-state.js';
import { dirOf } from '../../../core/spaces.js';

export type Texts = Record<string, string>;

/** A space of the page's chain, as far as its texts go. */
export interface LevelTexts {
  id: string;
  files: { i18n: readonly string[] };
}

// the shared texts, then each space's: a key of a lower space wins
export async function loadDictionary(code: string, levels: readonly LevelTexts[]): Promise<Texts> {
  const own = (url: string): Promise<Texts> => fetch(url).then((response) => (response.ok ? response.json() : {}), () => ({}));
  const dictionaries = await Promise.all([own(`/i18n/${code}.json`), ...levels.filter((level) => level.files.i18n.includes(code)).map((level) => own(`/${dirOf(level.id)}i18n/${code}.json`))]);
  return Object.assign({}, ...dictionaries);
}

// a key every object has ("constructor") is not a text of a dictionary that does not give it
const textOf = (texts: Texts, key: string) => (Object.hasOwn(texts, key) ? texts[key] : undefined);

/** The text of a key in the language, else in the default one, else the key between ⟦ ⟧. */
export function textFrom(dictionary: Texts, fallback: Texts, key: string, args: object) {
  const text = textOf(dictionary, key) ?? textOf(fallback, key);
  if (text === undefined) {
    console.warn(`[design] missing text key: ${key}`);
    return `⟦${key}⟧`;
  }
  return fillText(text, args);
}
