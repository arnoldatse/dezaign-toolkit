// The typed texts of a design (i18n/keys.ts and one i18n/<lang>.ts per language): their fixed format, read without running
// them, each entry with its exact positions so that an edit replaces one literal and nothing else. A file in another form is
// refused with its line rather than guessed. No I/O (app/shared/texts.mts reads and writes the files).
import { DesignError } from './errors.mjs';
import { UI_LAYOUT, textFile } from './layout.mjs';
import type { TextFormat } from './layout.mjs';
import { newlineOf } from './tree.mjs';
import type { Dictionary } from './tree.mjs';

/** One entry of a text file. */
export interface TextEntry {
  key: string;
  value: string;
  /** the first character of its key */
  start: number;
  /** after the literal of its key */
  keyEnd: number;
  /** after its ',' */
  end: number;
  /** the literal of its value, quotes included */
  valueStart: number;
  valueEnd: number;
}

const PROBLEMS = {
  form: 'it does not have the form of a text file',
  string: 'a quote is not closed on its line',
  template: 'a template literal is not allowed',
  concatenation: 'texts cannot be joined with +',
  spread: 'a spread is not allowed',
  computed: 'a computed key is not allowed',
  duplicate: 'a key is there twice',
  proto: '__proto__ cannot be a key',
  continuation: 'a text cannot go on after a \\ at the end of a line',
  escape: 'an escape is not known',
  trailing: 'nothing may follow the export',
  'other-value': `in ${UI_LAYOUT.textKeys} the value of a key is the key itself`,
} as const;

export type TextFileProblem = keyof typeof PROBLEMS;

/** The refusal of a text file that is not in the fixed format. */
export const textFileError = (path: string, line: number, problem: TextFileProblem) =>
  new DesignError('text-file', `${path} cannot be read: ${PROBLEMS[problem]} (line ${line})`, { path, line, problem });

/** The refusal to write where something is already there that the toolkit may not replace. */
export const textFileTakenError = (path: string) =>
  new DesignError('text-file-taken', `${path} is there already and is not what would be written: move or delete it`, { path });

/** The refusal to move texts when a text file of a space is there and cannot be read (nor its folder). */
export const textFileUnreadableError = (path: string) =>
  new DesignError('text-file-unreadable', `${path} cannot be read (a folder or a file in its place, or a link that leads nowhere or outside the design): fix or remove it`, { path });

/** The refusal to remove a .json file that changed after it was converted. */
export const textChangedError = (path: string) => new DesignError('text-changed', `${path} changed during the migration: run the migrate command again`, { path });

const spaceName = (space: string) => space || 'the shared space';

/** The refusal to move texts between a JSON space and a typed one. */
export const textFormatMixedError = (from: string, to: string) =>
  new DesignError('text-format-mixed', `The texts of ${spaceName(from)} and of ${spaceName(to)} are not in the same format (JSON and typed): convert the JSON one first with the migrate command`, { from, to });

interface Token {
  kind: 'word' | 'string' | 'sign' | 'end';
  /** the word, the sign, or the decoded string */
  text: string;
  start: number;
  end: number;
}

// the line breaks of JavaScript: each one ends a `//` comment
const isLineBreak = (char: string) => char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029';
const isSpace = (char: string) => char === ' ' || char === '\t' || char === '\v' || char === '\f' || isLineBreak(char);
const lineStartOf = (text: string, at: number) => {
  let start = at;
  while (start > 0 && !isLineBreak(text.charAt(start - 1))) start -= 1;
  return start;
};
const lineEndOf = (text: string, at: number) => {
  let end = at;
  while (end < text.length && !isLineBreak(text.charAt(end))) end += 1;
  return end;
};

// words that cannot name a constant
const RESERVED_WORDS: ReadonlySet<string> = new Set([
  'arguments', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'eval',
  'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'Infinity', 'instanceof', 'interface', 'let',
  'NaN', 'new', 'null', 'package', 'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** Whether a language code can name a text file and its constant; `keys` would take the place of keys.ts. */
export function isLanguageCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z][A-Za-z0-9]*([-_][A-Za-z0-9]+)*$/.test(code) && `${code.toLowerCase()}.ts` !== UI_LAYOUT.textKeys;
}

/** The language whose texts a file of `i18n/` holds in that format (the reverse of `textFile`), null for another file. */
export function languageOf(name: string, format: TextFormat) {
  const code = name.slice(0, name.lastIndexOf('.'));
  return isLanguageCode(code) && textFile(code, format) === name ? code : null;
}

/** The entries of a text file as a dictionary. */
export const dictionaryOf = (entries: readonly Pick<TextEntry, 'key' | 'value'>[]): Dictionary => Object.fromEntries(entries.map(({ key, value }) => [key, value]));

const WORD = /[A-Za-z_$][\w$]*/y;
const ESCAPE = /\\(?:([\\'"nrtbfv])|(0)(?![0-9])|x([0-9A-Fa-f]{2})|u([0-9A-Fa-f]{4})|u\{([0-9A-Fa-f]{1,6})\})/y;
const ESCAPED: Readonly<Record<string, string>> = Object.freeze({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v' });

// the tokens of a text file, one at a time, in one pass
class Tokens {
  readonly #path: string;
  readonly #text: string;
  #at: number;

  constructor(path: string, text: string) {
    this.#path = path;
    this.#text = text;
    this.#at = text.startsWith('\uFEFF') ? 1 : 0;
  }

  refuse(problem: TextFileProblem, at: number): never {
    throw textFileError(this.#path, this.#text.slice(0, at).split(/\r\n|[\n\r\u2028\u2029]/).length, problem);
  }

  take(): Token {
    this.#skipBlank();
    const start = this.#at;
    const char = this.#text.charAt(start);
    if (char === '') return { kind: 'end', text: '', start, end: start };
    if (char === '"' || char === "'") return this.#string(char);
    if (char === '`') this.refuse('template', start);
    WORD.lastIndex = start;
    const word = WORD.exec(this.#text)?.[0];
    this.#at = start + (word?.length ?? 1);
    return { kind: word ? 'word' : 'sign', text: word ?? char, start, end: this.#at };
  }

  #skipBlank() {
    for (;;) {
      if (isSpace(this.#text.charAt(this.#at))) this.#at += 1;
      else if (this.#text.startsWith('//', this.#at)) this.#at = lineEndOf(this.#text, this.#at);
      else return;
    }
  }

  #string(quote: string): Token {
    const start = this.#at;
    let value = '';
    let at = start + 1;
    for (;;) {
      const char = this.#text.charAt(at);
      if (char === quote) break;
      // U+2028 and U+2029 may stand in a string
      if (char === '' || char === '\n' || char === '\r') this.refuse('string', start);
      if (char === '\\') {
        const escape = this.#escape(at);
        value += escape.value;
        at = escape.end;
      } else {
        value += char;
        at += 1;
      }
    }
    this.#at = at + 1;
    return { kind: 'string', text: value, start, end: this.#at };
  }

  #escape(at: number) {
    if (isLineBreak(this.#text.charAt(at + 1))) this.refuse('continuation', at);
    ESCAPE.lastIndex = at;
    const match = ESCAPE.exec(this.#text);
    if (!match) return this.refuse('escape', at);
    const [, char, nul, two, four, braced] = match;
    const end = ESCAPE.lastIndex;
    if (char !== undefined) return { value: ESCAPED[char] ?? char, end };
    if (nul !== undefined) return { value: '\0', end };
    // `!`: one of the three groups is set
    const code = Number.parseInt((two ?? four ?? braced)!, 16);
    if (code > 0x10ffff) this.refuse('escape', at);
    return { value: String.fromCodePoint(code), end };
  }
}

const isSign = (token: Token, sign: string) => token.kind === 'sign' && token.text === sign;
// what a token that is not the expected one shows
const problemOf = (token: Token): TextFileProblem => (isSign(token, '+') ? 'concatenation' : 'form');

/** The words and signs expected next, separated by spaces. */
function expect(tokens: Tokens, shape: string) {
  for (const expected of shape.split(' ')) {
    const token = tokens.take();
    if (token.kind === 'string' || token.text !== expected) tokens.refuse(problemOf(token), token.start);
  }
}

function takeString(tokens: Tokens) {
  const token = tokens.take();
  if (token.kind !== 'string') tokens.refuse(problemOf(token), token.start);
  return token;
}

function readEntry(tokens: Tokens, key: Token, seen: Set<string>): TextEntry {
  if (isSign(key, '.')) tokens.refuse('spread', key.start);
  if (isSign(key, '[')) tokens.refuse('computed', key.start);
  if (key.kind !== 'string') tokens.refuse('form', key.start);
  if (key.text === '__proto__') tokens.refuse('proto', key.start);
  if (seen.has(key.text)) tokens.refuse('duplicate', key.start);
  seen.add(key.text);
  expect(tokens, ':');
  const value = takeString(tokens);
  const comma = tokens.take();
  if (!isSign(comma, ',')) tokens.refuse(problemOf(comma), comma.start);
  return { key: key.text, value: value.text, start: key.start, keyEnd: key.end, end: comma.end, valueStart: value.start, valueEnd: value.end };
}

/** The entries of the object whose '{' was just read, and its '}'. */
function readEntries(tokens: Tokens) {
  const entries: TextEntry[] = [];
  const seen = new Set<string>();
  let token = tokens.take();
  for (; !isSign(token, '}'); token = tokens.take()) entries.push(readEntry(tokens, token, seen));
  return { entries, close: token };
}

function expectEnd(tokens: Tokens) {
  const token = tokens.take();
  if (token.kind !== 'end') tokens.refuse('trailing', token.start);
}

/** The entries of a keys.ts; `path` words the refusals. */
export function readKeysFile(path: string, text: string): TextEntry[] {
  const tokens = new Tokens(path, text);
  expect(tokens, 'export const StringKeys = {');
  const { entries, close } = readEntries(tokens);
  const as = tokens.take();
  // TypeScript takes `as` on the line of the '}' only
  if (as.kind !== 'word' || as.text !== 'as' || [...text.slice(close.end, as.start)].some(isLineBreak)) tokens.refuse('form', as.start);
  expect(tokens, 'const ; export type StringKeys = ( typeof StringKeys ) [ keyof typeof StringKeys ] ;');
  expect(tokens, 'export type StringsType = Record < StringKeys , string > ;');
  expectEnd(tokens);
  const other = entries.find((entry) => entry.value !== entry.key);
  if (other) tokens.refuse('other-value', other.valueStart);
  return entries;
}

const KEYS_IMPORT = `./${UI_LAYOUT.textKeys.replace(/\.ts$/, '.js')}`;

/** The entries of a <lang>.ts; `path` words the refusals. */
export function readTextsFile(path: string, text: string): TextEntry[] {
  const tokens = new Tokens(path, text);
  expect(tokens, 'import type { StringsType } from');
  const from = takeString(tokens);
  if (from.text !== KEYS_IMPORT) tokens.refuse('form', from.start);
  expect(tokens, '; const');
  const name = tokens.take();
  if (name.kind !== 'word' || RESERVED_WORDS.has(name.text)) tokens.refuse('form', name.start);
  expect(tokens, ': StringsType = {');
  const { entries } = readEntries(tokens);
  expect(tokens, `; export default ${name.text} ;`);
  expectEnd(tokens);
  return entries;
}

// what a single-quoted literal cannot hold as it is: with the `u` flag, \p{Surrogate} is a surrogate without its pair
const UNQUOTABLE = /[\\'\p{Cc}\u2028\u2029\p{Surrogate}]/gu;
const QUOTED: Readonly<Record<string, string>> = Object.freeze({ '\\': '\\\\', "'": "\\'", '\n': '\\n', '\r': '\\r', '\t': '\\t' });

/** A text as a literal between single quotes. */
export const quoted = (text: string) => `'${text.replace(UNQUOTABLE, (char) => QUOTED[char] ?? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)}'`;

const entryLine = (key: string, value: string) => `${quoted(key)}: ${quoted(value)},`;

/** A whole keys.ts. */
export function keysFile(keys: readonly string[], newline: string) {
  return [
    'export const StringKeys = {',
    ...keys.map((key) => `  ${entryLine(key, key)}`),
    '} as const;',
    'export type StringKeys = (typeof StringKeys)[keyof typeof StringKeys];',
    'export type StringsType = Record<StringKeys, string>;',
    '',
  ].join(newline);
}

// the constant of a <lang>.ts: the language without '-' ('pt-BR' is ptBR)
function constantOf(lang: string) {
  const name = lang.replaceAll('-', '');
  return RESERVED_WORDS.has(name) ? `${name}Texts` : name;
}

/** A whole <lang>.ts, its entries in the order of `keys`, each of which the dictionary holds. */
export function textsFile(lang: string, dictionary: Dictionary, keys: readonly string[], newline: string) {
  const name = constantOf(lang);
  return [
    `import type { StringsType } from '${KEYS_IMPORT}';`,
    `const ${name}: StringsType = {`,
    // `!`: the caller gives the keys of this dictionary
    ...keys.map((key) => `  ${entryLine(key, dictionary[key]!)}`),
    '};',
    `export default ${name};`,
    '',
  ].join(newline);
}

const splice = (text: string, from: number, to: number, inserted: string) => text.slice(0, from) + inserted + text.slice(to);

// what stands before `at` on its line when it is only blank, else null
function indentOf(text: string, at: number) {
  const before = text.slice(lineStartOf(text, at), at);
  return before.trim() === '' ? before : null;
}

// after the '{' of the object of a file that was read
function objectOpen(source: string) {
  const tokens = new Tokens('', source);
  let previous = tokens.take();
  let token = tokens.take();
  while (!(isSign(previous, '=') && isSign(token, '{'))) [previous, token] = [token, tokens.take()];
  return token.end;
}

// entry lines added after `after`, else before the first entry
function withLines(source: string, entries: readonly TextEntry[], after: TextEntry | undefined, lines: string[]) {
  const newline = newlineOf(source);
  const model = after ?? entries[0];
  const indent = (model && indentOf(source, model.start)) ?? '  ';
  const below = lines.map((line) => `${newline}${indent}${line}`).join('');
  if (after) {
    const end = lineEndOf(source, after.end);
    const rest = source.slice(after.end, end).trim();
    // a comment at the end of the line stays with its entry
    return rest === '' || rest.startsWith('//') ? splice(source, end, end, below) : splice(source, after.end, after.end, ` ${lines.join(' ')}`);
  }
  if (!model) {
    const open = objectOpen(source);
    return splice(source, open, open, source[open] === '}' ? `${below}${newline}` : below);
  }
  if (indentOf(source, model.start) === null) return splice(source, model.start, model.start, `${lines.join(' ')} `);
  const start = lineStartOf(source, model.start);
  return splice(source, start, start, lines.map((line) => `${indent}${line}${newline}`).join(''));
}

/**
 * The file with the text of a key set: only its literal changes. An absent key goes after its nearest predecessor in `order`
 * that the file has, else first.
 */
export function withText(source: string, entries: readonly TextEntry[], key: string, value: string, order: readonly string[]) {
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const found = byKey.get(key);
  if (found) return splice(source, found.valueStart, found.valueEnd, quoted(value));
  let after: TextEntry | undefined;
  // `!`: the index is in the list
  for (let index = order.indexOf(key) - 1; index >= 0 && !after; index -= 1) after = byKey.get(order[index]!);
  return withLines(source, entries, after, [entryLine(key, value)]);
}

// the `//` comments between the parts of an entry: there is no literal there
const commentsOf = (source: string, { keyEnd, valueStart, valueEnd, end }: TextEntry) =>
  [source.slice(keyEnd, valueStart), source.slice(valueEnd, end)].flatMap((gap) => gap.match(/\/\/[^\n\r\u2028\u2029]*/g) ?? []);

// entries to remove that follow each other on a line go together
function runsOf(source: string, removed: readonly TextEntry[]) {
  const runs: TextEntry[][] = [];
  for (const entry of removed) {
    const run = runs.at(-1);
    // `!`: a run has at least one entry
    if (run && /^[ \t]*$/.test(source.slice(run.at(-1)!.end, entry.start))) run.push(entry);
    else runs.push([entry]);
  }
  return runs;
}

// what a run takes out and leaves: its lines when nothing else is on them; its comments stay
function cutOf(source: string, run: TextEntry[], newline: string) {
  // `!`: a run has at least one entry
  const { start } = run[0]!;
  const { end } = run.at(-1)!;
  const comments = run.flatMap((entry) => commentsOf(source, entry));
  const indent = indentOf(source, start);
  const lineEnd = lineEndOf(source, end);
  const blankAfter = source.slice(end, lineEnd).trim() === '';
  if (indent !== null && blankAfter) {
    const next = lineEnd + (source.startsWith('\r\n', lineEnd) ? 2 : 1);
    return { from: lineStartOf(source, start), to: next, text: comments.map((comment) => `${indent}${comment}${newline}`).join('') };
  }
  let to = end;
  while (source[to] === ' ' || source[to] === '\t') to += 1;
  // `!`: the pattern matches any text
  const lead = /^[ \t]*/.exec(source.slice(lineStartOf(source, start), start))![0];
  const kept = comments.join(`${newline}${lead}`);
  // what follows the run must not end up in its last comment
  return { from: start, to, text: kept && !blankAfter ? `${kept}${newline}${lead}` : kept };
}

/** The file without the entries of those keys; comments stay. */
export function withoutTexts(source: string, entries: readonly TextEntry[], keys: ReadonlySet<string>) {
  const newline = newlineOf(source);
  let result = '';
  let kept = 0;
  for (const run of runsOf(source, entries.filter((entry) => keys.has(entry.key)))) {
    const { from, to, text } = cutOf(source, run, newline);
    result += source.slice(kept, from) + text;
    kept = to;
  }
  return result + source.slice(kept);
}

/** A <lang>.ts with texts added at its end, none of a key it has. */
export function withNewTexts(source: string, entries: readonly TextEntry[], texts: readonly (readonly [string, string])[]) {
  return texts.length ? withLines(source, entries, entries.at(-1), texts.map(([key, value]) => entryLine(key, value))) : source;
}

/** A keys.ts with the keys it has not got added at its end. */
export function withKeys(source: string, entries: readonly TextEntry[], keys: readonly string[]) {
  const present = new Set(entries.map((entry) => entry.key));
  const added = [...new Set(keys)].filter((key) => !present.has(key));
  return added.length ? withLines(source, entries, entries.at(-1), added.map((key) => entryLine(key, key))) : source;
}
