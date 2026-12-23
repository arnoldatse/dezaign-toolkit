// Pure rules of the texts that go with a page or a component moved into another space: which files of the two spaces are
// written, and with what. A target without texts takes the format of the source; two formats are refused. No I/O
// (app/shared/texts.mts reads the two spaces and writes the files).
import { UI_LAYOUT, textFile, uiPath } from './layout.mjs';
import { planTextMove } from './spaces-config.mjs';
import { keysFile, textFormatMixedError, textsFile, withKeys, withNewTexts, withoutTexts } from './text-files.mjs';
import { jsonText, newlineOf, sortedKeys } from './tree.mjs';
import type { TextEntry } from './text-files.mjs';
import type { Dictionary } from './tree.mjs';

/** A file of texts to write. */
export interface TextWrite {
  path: string;
  text: string;
}

/** One file of texts of a space, as read; `source` is null when there is none. */
export interface SourceFile {
  path: string;
  source: string | null;
  dictionary: Dictionary;
  /** of a typed file */
  entries: TextEntry[];
}

/** The texts of one space: its language files and, when typed, its keys.ts. `hasTexts`: typed, or at least one .json file. */
export type SpaceTextFiles = {
  space: string;
  hasTexts: boolean;
  languages: ReadonlyMap<string, SourceFile>;
} & ({ format: 'json' } | { format: 'typed'; keys: SourceFile & { source: string } });

/** What a move of texts writes (the target first, then the source), the number of texts it moves and the keys that stay. */
export interface TextMovePlan {
  moved: number;
  kept: string[];
  target: TextWrite[];
  source: TextWrite[];
  /** the target had no typed texts and gets them: nothing that is there may be replaced */
  becomesTyped: boolean;
}

type Taken = [string, string][];

/** A JSON file again, its keys sorted, with its line endings. */
const jsonChange = ({ path, source }: SourceFile, dictionary: Dictionary): TextWrite => ({ path, text: jsonText(sortedKeys(dictionary), newlineOf(source ?? '')) });

const dictionariesOf = (level: SpaceTextFiles) => Object.fromEntries([...level.languages].map(([lang, file]) => [lang, file.dictionary]));

const typedPath = (space: string, name: string) => uiPath(space, UI_LAYOUT.i18n, name);

const newTexts = (space: string, lang: string, taken: Taken, newline: string): TextWrite => ({
  path: typedPath(space, textFile(lang, 'typed')),
  text: textsFile(lang, Object.fromEntries(taken), taken.map(([key]) => key), newline),
});

// one language of a target that keeps its format; a language with no text to take is left as it is
function targetChange(target: SpaceTextFiles, lang: string, file: SourceFile, taken: Taken): TextWrite[] {
  if (!taken.length) return [];
  if (target.format === 'json') return [jsonChange(file, { ...file.dictionary, ...Object.fromEntries(taken) })];
  if (file.source === null) return [newTexts(target.space, lang, taken, newlineOf(target.keys.source))];
  return [{ path: file.path, text: withNewTexts(file.source, file.entries, taken) }];
}

function sourceChange(source: SpaceTextFiles, file: SourceFile, keys: ReadonlySet<string>): TextWrite {
  if (source.format === 'json') return jsonChange(file, Object.fromEntries(Object.entries(file.dictionary).filter(([key]) => !keys.has(key))));
  // `!`: a file that gives a text is there
  return { path: file.path, text: withoutTexts(file.source!, file.entries, keys) };
}

// the keys.ts of the target of a typed move
function joinedKeys(target: SpaceTextFiles, moving: string[]): TextWrite {
  if (target.format !== 'typed') return { path: typedPath(target.space, UI_LAYOUT.textKeys), text: keysFile(moving, '\n') };
  const { path, source, entries } = target.keys;
  return { path, text: withKeys(source, entries, moving) };
}

/**
 * The texts whose key starts with the id, from a space to another (planTextMove says which), in the sorted order of their keys,
 * the same in every file.
 */
export function textMovePlan({ id, source, target, languages }: { id: string; source: SpaceTextFiles; target: SpaceTextFiles; languages: readonly string[] }): TextMovePlan {
  const { free, kept } = planTextMove(id, dictionariesOf(source), dictionariesOf(target), [...languages]);
  const plan: TextMovePlan = { moved: 0, kept, target: [], source: [], becomesTyped: false };
  if (!free.length) return plan;
  if (target.hasTexts && target.format !== source.format) throw textFormatMixedError(source.space, target.space);
  const moving = [...free].sort();
  plan.becomesTyped = source.format === 'typed' && target.format !== 'typed';
  for (const lang of languages) {
    // `!` (both): every language was read in both spaces
    const own = source.languages.get(lang)!;
    const taken = moving.flatMap((key): Taken => (own.dictionary[key] === undefined ? [] : [[key, own.dictionary[key]]]));
    // every language of a space that becomes typed gets its file, even without a text to take
    plan.target.push(...(plan.becomesTyped ? [newTexts(target.space, lang, taken, '\n')] : targetChange(target, lang, target.languages.get(lang)!, taken)));
    if (taken.length) plan.source.push(sourceChange(source, own, new Set(moving)));
    plan.moved += taken.length;
  }
  if (source.format === 'typed') {
    plan.target.push(joinedKeys(target, moving));
    const { path, source: text, entries } = source.keys;
    plan.source.push({ path, text: withoutTexts(text, entries, new Set(moving)) });
  }
  return plan;
}
