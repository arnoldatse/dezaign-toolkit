// Edits one declaration of a stylesheet by replacing a span of its text: everything outside the span stays byte for byte,
// mixed line endings included. The positions come from css-reader. No I/O.
import { bodyItems, checkEnded, declarationsIn, declarationsOf, isCssSpace, isLineBreak, lineBreaks, readItems, unreadableCssError } from './css-reader.mjs';
import type { CssItem, CssRule, CssSheet } from './css-reader.mjs';

interface Edit {
  start: number;
  end: number;
  text: string;
}

// the edits are given in the order of the text; two at the same position are written in the order given
function applyEdits(text: string, edits: Edit[]) {
  let result = '';
  let kept = 0;
  for (const edit of edits) {
    result += text.slice(kept, edit.start) + edit.text;
    kept = edit.end;
  }
  return result + text.slice(kept);
}

// the line ending nearest before `at`, else the first one after it
function eolNear(text: string, at: number) {
  return lineBreaks(text.slice(0, at)).at(-1) ?? lineBreaks(text.slice(at))[0] ?? '\n';
}

function lineStart(text: string, at: number) {
  let start = at;
  while (start > 0 && !isLineBreak(text.charAt(start - 1))) start -= 1;
  return start;
}

const isIndent = (text: string) => /^[ \t]*$/.test(text);

/** Changes the value of the last declaration of this name in the rule, else adds the declaration at the end of the rule. */
export function setDeclaration(sheet: CssSheet, rule: CssRule, name: string, value: string) {
  const items = bodyItems(sheet, rule);
  const found = declarationsIn(sheet.text, items).findLast((declaration) => declaration.name === name);
  if (!found) return addDeclaration(sheet.text, rule, items, `${name}: ${value};`);
  checkEnded(sheet, found.item);
  const { valueStart, end, closed } = found.item;
  // an empty value starts at its ';', after the end of the declaration
  return applyEdits(sheet.text, [{ start: valueStart, end: Math.max(valueStart, end), text: closed ? value : `${value};` }]);
}

function addDeclaration(text: string, { block: { open, close } }: CssRule, items: CssItem[], line: string) {
  const body = text.slice(open + 1, close);
  if ([...body].every(isCssSpace)) return fillBlankBody(text, open, close, line);
  const last = items.at(-1);
  const semicolon = last && !last.closed ? [{ start: last.end, end: last.end, text: ';' }] : [];
  let after = close;
  while (isCssSpace(text.charAt(after - 1))) after -= 1;
  // an escaped space ends the last statement: nothing goes between the backslash and it
  after = Math.max(after, last?.end ?? 0);
  const added = lineBreaks(body).length ? `${eolNear(text, after)}${indentOf(text, items)}${line}` : ` ${line}`;
  return applyEdits(text, [...semicolon, { start: after, end: after, text: added }]);
}

function fillBlankBody(text: string, open: number, close: number, line: string) {
  const eol = eolNear(text, open + 1);
  const oneLine = !lineBreaks(text.slice(open + 1, close)).length;
  const added = oneLine ? `${eol}  ${line}${eol}` : `${eol}  ${line}`;
  return applyEdits(text, [{ start: open + 1, end: oneLine ? close : open + 1, text: added }]);
}

// the indentation of the last declaration that starts its line
function indentOf(text: string, items: CssItem[]) {
  const indents = declarationsIn(text, items).map(({ item }) => text.slice(lineStart(text, item.start), item.start));
  return indents.findLast(isIndent) ?? '  ';
}

// what goes with a removed declaration: its lines when it is alone on them, else the spaces on one side
function removalOf(text: string, item: CssItem): Edit {
  let next = item.after;
  while (text[next] === ' ' || text[next] === '\t') next += 1;
  const eol = text.startsWith('\r\n', next) ? 2 : isLineBreak(text.charAt(next)) ? 1 : 0;
  const from = lineStart(text, item.start);
  if (isIndent(text.slice(from, item.start))) return { start: eol ? from : item.start, end: next + eol, text: '' };
  let start = item.start;
  while (text[start - 1] === ' ' || text[start - 1] === '\t') start -= 1;
  return { start, end: item.after, text: '' };
}

/** Removes every declaration of this name from the rules. */
export function removeDeclarations(sheet: CssSheet, rules: CssRule[], name: string) {
  let result = sheet.text;
  // from the last to the first: the positions before an edit do not move
  for (const rule of [...rules].sort((a, b) => b.start - a.start)) {
    const found = declarationsOf(sheet, rule).filter((declaration) => declaration.name === name);
    for (const { item } of found.reverse()) {
      checkEnded(sheet, item);
      result = applyEdits(result, [removalOf(result, item)]);
    }
  }
  return result;
}

/** Adds a rule with one declaration at the end of the stylesheet. */
export function appendRule(sheet: CssSheet, selector: string, name: string, value: string) {
  const { text } = sheet;
  const last = readItems(sheet).at(-1);
  // the new rule would be read as the end of this statement
  if (last && !last.closed) throw unreadableCssError(sheet, 'unfinished', last.start);
  const eol = eolNear(text, text.length);
  const gap = text === '' || isLineBreak(text.slice(-1)) ? '' : eol;
  return `${text}${gap}${eol}${selector} {${eol}  ${name}: ${value};${eol}}${eol}`;
}
