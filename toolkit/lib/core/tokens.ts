// The tokens of a stylesheet as the toolkit's screens show them (spec page, themes page, measure mode): the custom
// properties in the order of the file, grouped by the "/* Name */" comments that stand alone on their line. A declaration
// ends at its ';', at the '}' of its rule or at the end of the text; its value may be empty. It reads a valid sheet as the
// reader of the server (tools/core/css-reader) does, but refuses nothing: what is no declaration is left out, and what is
// not closed takes the rest (a comment, a bracket) or its line (a quote). Never used to write. One pass: linear.

export interface Token {
  name: string;
  value: string;
}

export interface TokenGroup {
  name: string;
  tokens: Token[];
}

// a comment, a quoted text, an unquoted url( ) or an escape (a ';' means nothing in them), a run of spaces, else one character
const PIECE = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n\r\f])*"?|'(?:\\[\s\S]|[^'\\\n\r\f])*'?|(?<![\w-])url\(\s*(?![\s"'])(?:\\[\s\S]|[^\\)])*\)?|\\[\s\S]|\s+|[\s\S]/gi;
const NAME_AND_COLON = /^(--[\w-]+)\s*:([\s\S]*)$/;
const CUSTOM_NAME = /^--[\w-]+\s*$/;
const REST_OF_LINE_BLANK = /[ \t\r]*(?:\n|$)/y;
const CLOSERS: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

function isRestOfLineBlank(text: string, from: number) {
  REST_OF_LINE_BLANK.lastIndex = from;
  return REST_OF_LINE_BLANK.test(text);
}

/** The name a comment gives to a group: it is closed, on one line, holds no '*' and is not blank. */
function titleOf(comment: string) {
  if (!comment.endsWith('*/') || comment.includes('\n')) return undefined;
  const title = comment.slice(2, -2).trim();
  return title.includes('*') ? undefined : title || undefined;
}

export function parseTokens(text: string): TokenGroup[] {
  const groups: TokenGroup[] = [];
  let current: TokenGroup | undefined;
  // the statement being read, from its first character that is no space nor comment, and the group it started in
  let statement = '';
  let startedIn: TokenGroup | undefined;
  // whether it is `--name:`, known at its first ':' outside brackets
  let isCustom: boolean | undefined;
  const open: string[] = [];
  let isLineStart = true;

  // the tokens written before the first title; a title may have come inside the first declaration
  const untitled = () => {
    const group: TokenGroup = { name: 'Tokens', tokens: [] };
    groups.unshift(group);
    current ??= group;
    return group;
  };
  const endStatement = (isDeclaration: boolean) => {
    const [, name, value = ''] = (isDeclaration && NAME_AND_COLON.exec(statement)) || [];
    if (name) (startedIn ?? untitled()).tokens.push({ name, value: value.trim() });
    statement = '';
    isCustom = undefined;
  };
  const trackBracket = (piece: string) => {
    // a '{' opens a block of a custom property's value; anywhere else it ends a selector
    if (piece === '(' || piece === '[' || (piece === '{' && (isCustom || open.length > 0))) open.push(piece);
    else if (CLOSERS[piece] !== undefined && open.at(-1) === CLOSERS[piece]) {
      open.pop();
      return true;
    }
    return false;
  };
  const append = (piece: string) => {
    if (!statement) startedIn = current;
    statement += piece;
  };

  for (const { 0: piece, index } of text.matchAll(PIECE)) {
    if (piece.trim() === '') {
      const isNewLine = piece.includes('\n');
      isLineStart ||= isNewLine;
      // the lines of a value are joined by one space
      if (statement) statement += isNewLine ? ' ' : piece;
      continue;
    }
    if (piece.startsWith('/*')) {
      const title = isLineStart && isRestOfLineBlank(text, index + piece.length) ? titleOf(piece) : undefined;
      if (title !== undefined) {
        current = { name: title, tokens: [] };
        groups.push(current);
      } else if (statement) statement += ' ';
      isLineStart = false;
      continue;
    }
    isLineStart = false;
    if (piece === ':' && open.length === 0) isCustom ??= CUSTOM_NAME.test(statement);
    const hasClosed = trackBracket(piece);
    if (!hasClosed && open.length === 0 && (piece === ';' || piece === '{' || piece === '}')) {
      // what a '{' ends is a selector
      endStatement(piece !== '{');
      continue;
    }
    append(piece);
  }
  endStatement(true);
  return groups;
}
