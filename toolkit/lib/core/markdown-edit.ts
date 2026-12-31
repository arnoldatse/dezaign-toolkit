// What the documents panel does to the Markdown of a selection, and where a link of a document leads. The words written
// where there is nothing to keep are given by the caller (the toolkit's texts).

/** The words written when the Markdown has none of its own there. */
export interface EditWords {
  /** the label of a link */
  link: string;
  /** what a mark is put around */
  text: string;
  /** the header of a column of a table */
  column: string;
}

/** The Markdown after an edit, and what is then selected. */
export interface Edited {
  text: string;
  selection: [number, number];
}

type MarkName = 'h1' | 'h2' | 'h3' | 'bold' | 'italic' | 'code' | 'strike' | 'bullet' | 'numbered' | 'task' | 'quote';

/** The names of the toolbar's buttons. */
export type FormatName = MarkName | 'link' | 'codeblock' | 'table' | 'rule';

const MARKS: Readonly<Record<MarkName, readonly [mark: string, kind: 'line' | 'wrap']>> = {
  h1: ['# ', 'line'], h2: ['## ', 'line'], h3: ['### ', 'line'],
  bold: ['**', 'wrap'], italic: ['*', 'wrap'], code: ['`', 'wrap'], strike: ['~~', 'wrap'],
  bullet: ['- ', 'line'], numbered: ['1. ', 'line'], task: ['- [ ] ', 'line'], quote: ['> ', 'line'],
};
const OLD_MARK = /^(#{1,6}\s|[-*+]\s\[[ xX]\]\s|[-*+]\s|\d+[.)]\s|>\s?)/;

/** The block on its own lines at `start` (what is selected stays after it), the caret `caret` characters into it. */
export function insertBlock(block: string, caret: number, text: string, start: number): Edited {
  const before = text.slice(0, start);
  const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
  const inserted = `${lead}${block}\n`;
  return { text: before + inserted + text.slice(start), selection: [start + lead.length + caret, start + lead.length + caret] };
}

/** What a button of the toolbar (or its shortcut) does to the selection. */
export function formatSelection(name: FormatName, text: string, start: number, end: number, words: EditWords): Edited {
  if (name === 'link') {
    const label = text.slice(start, end) || words.link;
    const inserted = `[${label}](https://)`;
    return { text: text.slice(0, start) + inserted + text.slice(end), selection: [start + label.length + 3, start + inserted.length - 1] };
  }
  if (name === 'codeblock') return insertBlock('```\n\n```', 4, text, start);
  if (name === 'table') return insertBlock(`| ${words.column} | ${words.column} |\n| --- | --- |\n|  |  |`, 2, text, start);
  if (name === 'rule') return insertBlock('---', 3, text, start);
  const [mark, kind] = MARKS[name];
  if (kind === 'wrap') {
    const inner = text.slice(start, end) || words.text;
    return { text: `${text.slice(0, start)}${mark}${inner}${mark}${text.slice(end)}`, selection: [start + mark.length, start + mark.length + inner.length] };
  }
  // a line mark: on every line of the selection, replacing another heading or list mark
  // today (DT-187): at 0, a text that starts with an empty line is read from its second line, and that empty line is written twice
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', end) === -1 ? text.length : text.indexOf('\n', end);
  const block = text.slice(lineStart, lineEnd).split('\n').map((line) => mark + line.replace(OLD_MARK, '')).join('\n');
  return { text: text.slice(0, lineStart) + block + text.slice(lineEnd), selection: [lineStart + block.length, lineStart + block.length] };
}

/**
 * The document of the design a link of the document `path` leads to, or null when the link is left to the browser: an
 * address (http:, https:), an anchor, a file that is no .md, or one outside documents/ and architecture/docs/.
 * Today, an address that cannot be read, as `//`, throws (DT-188).
 */
export function linkTarget(path: string, href: string): string | null {
  if (/^(https?:|#)/.test(href)) return null;
  const target = new URL(href, `http://x/${path}`).pathname.slice(1);
  return target.endsWith('.md') && (target.startsWith('documents/') || target.startsWith('architecture/docs/')) ? target : null;
}
