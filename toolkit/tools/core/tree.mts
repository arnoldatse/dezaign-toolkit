// Pure helpers shared by the rules that work on trees of paths and keys: whether a path is under a folder or a space, where a path
// goes when its folder is renamed, a dictionary with its keys in alphabetical order, the text of a JSON file and its parsed
// value, the line ending of a text, a markup without its comments. No I/O.
import { fileNotJsonError } from './errors.mjs';

/** Whether a path is the folder (or space) itself or under it. */
export const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** The path once the folder `source` becomes `target` (a path outside `source` stays as it is). */
export const moved = (path: string, source: string, target: string) => (inside(path, source) ? target + path.slice(source.length) : path);

/** A dictionary with its keys in alphabetical order. */
// `!`: each key is one of the value's own
export const sortedKeys = <T,>(value: Record<string, T>): Record<string, T> => Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]!]));

/** The texts of one language, by key (as parsed: not checked). */
export type Dictionary = Record<string, string>;

/** A value as the design keeps its JSON files: 2 spaces, a final newline, with the line ending given (LF by default). */
export const jsonText = (value: unknown, newline = '\n') => `${JSON.stringify(value, null, 2).replace(/\n/g, newline)}${newline}`;

/** The value of the text of a JSON file. A text that is not JSON is a `file-not-json` error that names the file and quotes nothing. The value is not checked: the caller gives its type. */
export function parsedJson(path: string, text: string) {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw fileNotJsonError(path, error);
  }
}

/** The line ending of a text: CRLF when it holds one, else LF (a file is written back with the line endings it had). */
export const newlineOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');

/**
 * A text without its `<!-- … -->` comments; one that is not closed stays. Read with indexOf: a pattern would read to the end
 * for each `<!--` that nothing closes.
 */
export function withoutMarkupComments(text: string) {
  let kept = '';
  let at = 0;
  for (;;) {
    const open = text.indexOf('<!--', at);
    const close = open < 0 ? -1 : text.indexOf('-->', open + '<!--'.length);
    if (close < 0) return kept + text.slice(at);
    kept += text.slice(at, open);
    at = close + '-->'.length;
  }
}
