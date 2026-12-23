// Pure rules of `npm run check`, the types of a design: what the type check found, as the error lines of the report. No I/O:
// the compiler is in the details.

import { LAYOUT, UI_LAYOUT, uiPath } from './layout.mjs';
import { sourceTooLargeError } from './errors.mjs';
import { servedSources } from './scripts.mjs';
import type { ScriptProblem } from './scripts.mjs';

/** A type problem of a design: `path` in the design folder, `line` from 1, `code` the number of TypeScript. */
export interface TypeProblem extends ScriptProblem {
  code: number;
}

// a message can quote a whole type: the start of its first line says enough
const MAX_MESSAGE_LENGTH = 300;

// `!`: a split gives at least one part
const shownMessage = (message: string) => message.split(/[\r\n]/, 1)[0]!.slice(0, MAX_MESSAGE_LENGTH);

// by path, in the order of the code units (the same on every machine), then by line
function byPlace(first: TypeProblem, second: TypeProblem) {
  if (first.path === second.path) return first.line - second.line;
  return first.path < second.path ? -1 : 1;
}

/**
 * The folder of the addresses where a script of the design goes whose address the toolkit has: still checked, no address
 * imports it. The checker looks a relative import up from both this folder and the root, so that its own are still found.
 */
export const TAKEN_FOLDER = '@taken';

// an address without what a browser's import would not tell apart: `x` for x.js, x.ts and x.d.ts
const stemOf = (path: string) => path.replace(/(\.d)?\.(ts|js)$/, '');

/**
 * The address of each script of ui/ on the server, by its path in the design folder: its path below ui/, unless the toolkit
 * has a script there, which the server serves first. `toolkit`: the toolkit's scripts, by their address.
 */
export function sourceAddresses(design: Iterable<string>, toolkit: Iterable<string>) {
  const taken = new Set([...toolkit].map(stemOf));
  return new Map([...design].map((path) => {
    const address = path.slice(`${LAYOUT.ui}/`.length);
    // an address of the design that is already below the folder goes below it too: two scripts never share an address
    const moved = taken.has(stemOf(address)) || address.startsWith(`${TAKEN_FOLDER}/`);
    return [path, moved ? `${TAKEN_FOLDER}/${address}` : address] as const;
  }));
}

/** The scripts of ui/, by their path in the design folder. */
export interface TypeCheckScripts {
  /** every .js and .ts */
  all: readonly string[];
  /** the .ts its .js hides (`hiddenSources`) */
  hidden: ReadonlySet<string>;
  /** the typed texts the text checks read (app/shared `typedTextPaths`) */
  texts: ReadonlySet<string>;
}

/**
 * The files the type checker is given: the scripts of ui/ without the pictures' folder nor a hidden .ts. None when no served
 * .ts among them is other than a typed text: the design then has no types of its own to check.
 */
export function typeCheckSources({ all, hidden, texts }: TypeCheckScripts) {
  const pictures = `${uiPath(UI_LAYOUT.screenshots)}/`;
  const sources = all.filter((path) => !path.startsWith(pictures) && !hidden.has(path));
  return servedSources(sources, hidden).some((path) => !texts.has(path)) ? sources : [];
}

/**
 * The error lines of the type check, by path then line. The problems of `leftOut`, the files another check reports, are left
 * out: the typed texts and the scripts the server refuses. Any other file of their folders is not.
 */
export function typeErrors(problems: readonly TypeProblem[], leftOut: ReadonlySet<string>) {
  return problems
    .filter(({ path }) => !leftOut.has(path))
    .sort(byPlace)
    .map(({ path, line, code, message }) => `${path}:${line}: ${shownMessage(message)} (TS${code})`);
}

/** The line of a script the server refuses to compile for its length; `path` as the report shows it. */
export const tooLargeScriptError = (path: string) => `${path}: ${sourceTooLargeError().message}`;
