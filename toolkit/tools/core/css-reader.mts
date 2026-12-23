// Reads a stylesheet as the browser splits it: rules, at-rules and declarations, each with its exact positions, so that a
// writer replaces one span and nothing else. A file whose end of rule, quote, comment or bracket cannot be told is refused
// rather than guessed. Also tells whether a value can be written without swallowing what follows it. No I/O.
import { DesignError } from './errors.mjs';

/** One statement: a rule, an at-rule, a declaration, or text the browser drops. */
export interface CssItem {
  /** its first character that is not a space or a comment */
  start: number;
  /** after its last character that is not a space or a comment (the ';' left out) */
  end: number;
  /** after its ';', else = end */
  after: number;
  /** ended by ';' or by its block */
  closed: boolean;
  /** its first ':' outside brackets */
  colon: number | null;
  /** first character of the value (the ';' or the end when empty; the end with no colon) */
  valueStart: number;
  block: { open: number; close: number } | null;
}

/** A stylesheet: its path in the design (it words the refusals) and its text. */
export interface CssSheet {
  path: string;
  text: string;
}

/** A statement with a block. */
export type CssRule = CssItem & { block: { open: number; close: number } };

export interface CssDeclaration {
  name: string;
  item: CssItem;
}

const PROBLEMS = {
  comment: 'a comment is not closed',
  string: 'a quote is not closed on its line',
  parenthesis: 'a parenthesis or a square bracket is not closed',
  block: 'a brace is not closed',
  'stray-brace': 'a closing brace has no opening one',
  unfinished: 'the last statement has no end',
  semicolon: 'a semicolon is missing before the next declaration',
} as const;

type CssProblem = keyof typeof PROBLEMS;

/** A line break of CSS. */
export const isLineBreak = (char: string) => char === '\n' || char === '\r' || char === '\f';

/** A space of CSS (a no-break space is not one). */
export const isCssSpace = (char: string) => char === ' ' || char === '\t' || isLineBreak(char);

/** The line breaks of a text, in order ('\r\n' is one). */
export const lineBreaks = (text: string): string[] => text.match(/\r\n|[\r\n\f]/g) ?? [];

/** The refusal of a stylesheet that cannot be edited safely; `at` is where the unclosed thing starts. */
export function unreadableCssError({ path, text }: CssSheet, problem: CssProblem, at: number) {
  const line = lineBreaks(text.slice(0, at)).length + 1;
  return new DesignError('css-unreadable', `${path} cannot be edited safely: ${PROBLEMS[problem]} (line ${line}). Correct the file first`, { path, problem, line });
}

// what stops the reading, before the path of the file is known
class Unreadable extends Error {
  readonly problem: CssProblem;
  readonly at: number;

  constructor(problem: CssProblem, at: number) {
    super(problem);
    this.problem = problem;
    this.at = at;
  }
}

// the browser reads a NUL as U+FFFD, a name character
const NAME_CHARACTER = /[A-Za-z0-9_\-\0\u0080-\uffff]/;
const DECLARATION_NAME = /^(--[\w-]+|-?[A-Za-z][\w-]*)$/;
// an escape: up to six hexadecimal digits and one space, or one character that is not a line break
const ESCAPE = /\\(?:([0-9A-Fa-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^\r\n\f]))/y;
const EVERY_ESCAPE = new RegExp(ESCAPE.source, 'g');
const OPENER = { ')': '(', ']': '[', '}': '{' } as const;

interface Bracket {
  char: string;
  at: number;
}

// Where the comment, string, name (with its unquoted url( ) or escape starting at `at` ends; `at` itself when none starts
// there. An escape that ends the text gives a position past it.
function endOfOpaqueToken(text: string, at: number) {
  const char = text.charAt(at);
  if (char === '/' && text[at + 1] === '*') return endOfComment(text, at);
  if (char === '"' || char === "'") return endOfString(text, at, char);
  if (NAME_CHARACTER.test(char) || (char === '\\' && !isLineBreak(text.charAt(at + 1)))) return endOfName(text, at);
  if (char === '\\') return at + (text.startsWith('\r\n', at + 1) ? 3 : 2);
  return at;
}

function endOfComment(text: string, at: number) {
  const close = text.indexOf('*/', at + 2);
  if (close < 0) throw new Unreadable('comment', at);
  return close + 2;
}

function endOfString(text: string, at: number, quote: string) {
  for (let i = at + 1; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === quote) return i + 1;
    if (isLineBreak(char)) break;
    if (char === '\\') i += text.startsWith('\r\n', i + 1) ? 2 : 1;
  }
  throw new Unreadable('string', at);
}

// a name is read whole, its escapes included, so that `url(` is only taken for one when the whole name says so
function endOfName(text: string, at: number) {
  let end = at;
  while (end < text.length) {
    if (NAME_CHARACTER.test(text.charAt(end))) end += 1;
    else if (text[end] === '\\') {
      ESCAPE.lastIndex = end;
      if (ESCAPE.test(text)) end = ESCAPE.lastIndex;
      else if (end + 1 === text.length) return end + 2;
      else break;
    } else break;
  }
  // after '#' or '@' the name is a hash or an at-keyword, never a function
  const before = text[at - 1];
  return text[end] === '(' && before !== '#' && before !== '@' && isUrlName(text.slice(at, end)) ? endOfUrl(text, end) : end;
}

// whether a name says `url`, its escapes decoded
function isUrlName(name: string) {
  const decoded = name.replace(EVERY_ESCAPE, (_escape, hex: string | undefined, char: string) => {
    if (hex === undefined) return char;
    const code = Number.parseInt(hex, 16);
    return code < 128 ? String.fromCharCode(code) : '?';
  });
  return decoded.toLowerCase() === 'url';
}

// An unquoted url( holds plain characters up to its ')': `/*`, ';' and quotes mean nothing there. `open` is its '('; with
// a string it is a function like any other. A loop, not a pattern: data URLs are long.
function endOfUrl(text: string, open: number) {
  let i = open + 1;
  while (isCssSpace(text.charAt(i))) i += 1;
  if (text[i] === '"' || text[i] === "'") return open;
  for (; i < text.length; i += 1) {
    if (text[i] === ')') return i + 1;
    if (text[i] === '\\') i += 1;
  }
  throw new Unreadable('parenthesis', open);
}

// follows the brackets of a file: a ')' or ']' that matches nothing is dropped, as the browser does
function trackBracket(open: Bracket[], char: string, at: number) {
  if (char === '(' || char === '[' || char === '{') open.push({ char, at });
  if (char === ')' || char === ']') {
    if (open.at(-1)?.char === OPENER[char]) open.pop();
  }
  if (char === '}') {
    const last = open.pop();
    if (!last) throw new Unreadable('stray-brace', at);
    if (last.char !== '{') throw new Unreadable('parenthesis', last.at);
  }
}

// the position after the spaces, comments and byte order mark at `at`; between two rules, `<!--` and `-->` count for nothing
function skipBlank(text: string, at: number, to: number, betweenRules: boolean) {
  let next = at;
  while (next < to) {
    if (isCssSpace(text.charAt(next)) || (next === 0 && text[next] === '\uFEFF')) next += 1;
    else if (text.startsWith('/*', next)) next = endOfComment(text, next);
    else if (betweenRules && text.startsWith('<!--', next)) next += 4;
    else if (betweenRules && text.startsWith('-->', next)) next += 3;
    else break;
  }
  return next;
}

// a statement being read
interface Pending {
  start: number;
  end: number;
  colon: number | null;
  valueStart: number | null;
  blockOpen: number | null;
}

// `emptyValue` is where the value of a statement that has a ':' and nothing after it starts
function finished(item: Pending, { closed, after, emptyValue, block }: { closed: boolean; after: number; emptyValue: number; block: CssItem['block'] }): CssItem {
  const valueStart = item.valueStart ?? (item.colon === null ? item.end : emptyValue);
  return { start: item.start, end: item.end, after, closed, colon: item.colon, valueStart, block };
}

// among rules a ';' ends only an at-rule: elsewhere it is the start of the next selector
const endsStatement = (text: string, item: Pending | null, amongRules: boolean) => !amongRules || (item !== null && text[item.start] === '@');

// in a block of declarations, the braces of a custom property are part of its value
const opensBlock = (text: string, item: Pending, amongRules: boolean) => amongRules || !text.startsWith('--', item.start);

// The statements between `from` and `to`: rules (of the whole file, or of a grouping rule) or the declarations of a block.
function scan(text: string, from: number, to: number, amongRules: boolean) {
  const items: CssItem[] = [];
  const open: Bracket[] = [];
  let item: Pending | null = null;
  let at = skipBlank(text, from, to, amongRules);
  while (at < to) {
    const char = text.charAt(at);
    const token = endOfOpaqueToken(text, at);
    const next = Math.min(token > at ? token : at + 1, to);
    if (char === ';' && open.length === 0 && endsStatement(text, item, amongRules)) {
      if (item) items.push(finished(item, { closed: true, after: next, emptyValue: at, block: null }));
      item = null;
    } else {
      item ??= { start: at, end: at, colon: null, valueStart: null, blockOpen: null };
      if (item.colon !== null) item.valueStart ??= at;
      if (char === ':' && open.length === 0) item.colon ??= at;
      if (char === '{' && open.length === 0 && opensBlock(text, item, amongRules)) item.blockOpen = at;
      if (token === at) trackBracket(open, char, at);
      item.end = next;
      if (char === '}' && open.length === 0 && item.blockOpen !== null) {
        items.push(finished(item, { closed: true, after: next, emptyValue: next, block: { open: item.blockOpen, close: at } }));
        item = null;
      }
    }
    at = skipBlank(text, next, to, amongRules && item === null);
  }
  const unclosed = open.at(-1);
  if (unclosed) throw new Unreadable(unclosed.char === '{' ? 'block' : 'parenthesis', unclosed.at);
  if (item) items.push(finished(item, { closed: false, after: item.end, emptyValue: item.end, block: null }));
  return items;
}

function scanOrRefuse(sheet: CssSheet, from: number, to: number, amongRules: boolean) {
  try {
    return scan(sheet.text, from, to, amongRules);
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    throw unreadableCssError(sheet, error.problem, error.at);
  }
}

/** The top-level statements of a stylesheet. */
export function readItems(sheet: CssSheet) {
  return scanOrRefuse(sheet, 0, sheet.text.length, true);
}

const isRule = (item: CssItem): item is CssRule => item.block !== null;

/** The top-level rules and at-rules that have a block. */
export function rulesIn(sheet: CssSheet) {
  return readItems(sheet).filter(isRule);
}

/** The rules and at-rules written inside the block of a grouping rule (`@layer`). */
export function rulesWithin(sheet: CssSheet, { block }: CssRule) {
  return scanOrRefuse(sheet, block.open + 1, block.close, true).filter(isRule);
}

/** The statements inside the block of a rule. */
export function bodyItems(sheet: CssSheet, { block }: CssRule) {
  return scanOrRefuse(sheet, block.open + 1, block.close, false);
}

// A text of a readable stylesheet (every comment in it is closed) without its comments. Comments between two name
// characters leave a space: they separate two words.
function withoutComments(text: string) {
  let result = '';
  let kept = 0;
  let at = 0;
  while (at < text.length) {
    let next = endOfOpaqueToken(text, at);
    if (next > at && text[at] === '/') {
      while (text.startsWith('/*', next)) next = endOfComment(text, next);
      const separates = NAME_CHARACTER.test(text.charAt(at - 1)) && NAME_CHARACTER.test(text.charAt(next));
      result += text.slice(kept, at) + (separates ? ' ' : '');
      kept = next;
    }
    at = next > at ? next : at + 1;
  }
  return result + text.slice(kept);
}

// without the CSS spaces around: `trim()` would also take a no-break space
function trimCss(text: string) {
  let from = 0;
  let to = text.length;
  while (from < to && isCssSpace(text.charAt(from))) from += 1;
  while (to > from && isCssSpace(text.charAt(to - 1))) to -= 1;
  return text.slice(from, to);
}

/** What is written before the block of a rule (its selector), comments removed, trimmed. */
export function preludeOf({ text }: CssSheet, rule: CssRule) {
  return trimCss(withoutComments(text.slice(rule.start, rule.block.open)));
}

/** The selectors of a list: a comma in a string, an escape, parentheses or square brackets does not separate two. */
export function selectorsOf(prelude: string) {
  const selectors: string[] = [];
  let depth = 0;
  let from = 0;
  let at = 0;
  while (at < prelude.length) {
    const next = endOfOpaqueToken(prelude, at);
    const char = prelude[at];
    if (next === at) {
      if (char === '(' || char === '[') depth += 1;
      if (char === ')' || char === ']') depth -= 1;
      if (char === ',' && depth === 0) {
        selectors.push(prelude.slice(from, at));
        from = at + 1;
      }
    }
    at = next > at ? next : at + 1;
  }
  return [...selectors, prelude.slice(from)].map(trimCss);
}

/** The declarations among statements, in order; a name that is not a custom property is lowercased. */
export function declarationsIn(text: string, items: CssItem[]) {
  return items.flatMap((item): CssDeclaration[] => {
    if (item.colon === null || item.block) return [];
    const name = trimCss(withoutComments(text.slice(item.start, item.colon)));
    if (!DECLARATION_NAME.test(name)) return [];
    return [{ name: name.startsWith('--') ? name : name.toLowerCase(), item }];
  });
}

/** The declarations of the block of a rule (those of a nested rule are not among them). */
export function declarationsOf(sheet: CssSheet, rule: CssRule) {
  return declarationsIn(sheet.text, bodyItems(sheet, rule));
}

// whether what follows a line break reads as `name:`, the start of a declaration
function startsDeclaration(text: string, at: number, to: number) {
  const name = /(--[\w-]+|-?[A-Za-z][\w-]*)/y;
  name.lastIndex = skipBlank(text, at, to, false);
  return name.test(text) && text[skipBlank(text, name.lastIndex, to, false)] === ':';
}

/**
 * Refuses a declaration about to be changed, removed or copied whose value holds the next one (a ';' is missing): editing
 * it would lose text nobody asked to change.
 */
export function checkEnded(sheet: CssSheet, item: CssItem) {
  const { text } = sheet;
  const open: string[] = [];
  // from the ':', not from the value: with an empty one, the next declaration starts on the following line
  // `!`: a declaration has a ':'
  let at = item.colon! + 1;
  while (at < item.end) {
    const next = endOfOpaqueToken(text, at);
    const char = text.charAt(at);
    if (next === at) {
      if (char === '(' || char === '[' || char === '{') open.push(char);
      // a closing one that matches nothing counts for nothing, as in trackBracket
      if ((char === ')' || char === ']' || char === '}') && open.at(-1) === OPENER[char]) open.pop();
      if (!open.length && isLineBreak(char) && startsDeclaration(text, at, item.end)) throw unreadableCssError(sheet, 'semicolon', item.start);
    }
    at = next > at ? next : at + 1;
  }
}

/** Whether a value closes everything it opens: written in a declaration, it cannot swallow what follows. */
export function isSelfContained(value: string) {
  const open: string[] = [];
  try {
    let at = 0;
    while (at < value.length) {
      const next = endOfOpaqueToken(value, at);
      const char = value[at];
      if (next === at) {
        if (char === '(' || char === '[' || char === '{') open.push(char);
        if ((char === ')' || char === ']' || char === '}') && open.pop() !== OPENER[char]) return false;
      }
      at = next > at ? next : at + 1;
    }
    return at === value.length && open.length === 0; // past the end: a last backslash would escape what follows
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return false;
  }
}
