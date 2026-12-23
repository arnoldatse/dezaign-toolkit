// Pure rules of `npm run migrate`: which options the command line takes, which old folder of a design goes to which new one,
// which JSON texts become typed texts, and what the command says. No I/O (app/migrate looks at the folders and moves them).
// Paths are from the design folder, with `/`.
import { DesignError } from './errors.mjs';
import { LAYOUT, SHOT_FOLDERS, UI_LAYOUT, cleanSegments, textFile, uiPath } from './layout.mjs';
import { checkedSpaces } from './check-design.mjs';
import { spaceFolder } from './spaces-config.mjs';
import { isLanguageCode, keysFile, textsFile } from './text-files.mjs';
import { inside, moved as movedPath, newlineOf } from './tree.mjs';
import type { Dictionary } from './tree.mjs';
import type { RawDesign } from '../../lib/core/design-config.js';
import { TSCONFIG_ADVICE_END } from './setup.mjs';

/** The names of the old layout (the design before `ui/`), kept as they were whatever the current layout calls its own. */
export const OLD_LAYOUT = Object.freeze({
  /** What was at the root of the design folder and moves to `ui/`. */
  uiEntries: Object.freeze(['pages', 'components', 'tokens', 'styles', 'i18n', 'spec', 'wireframes', 'changes', 'DECISIONS.md']),
  /** The folder of the screenshots (one for every kind). */
  screenshots: 'screenshots',
  /** The folder of the pages: its presence at the root of the design is how the old layout is recognised. */
  pages: 'pages',
  /** The kinds of the old `screenshots/<kind>` folders, in the order they move. */
  screenshotKinds: Object.freeze(['pages', 'components', 'spec', 'wireframes', 'diagrams'] as const),
});

/** The error of a word of the command line that `npm run migrate` does not know. */
export const unknownMigrateArgumentError = (arg: string) => new DesignError('migrate-argument', `unknown argument "${arg}" (the only option is --dry-run)`, { arg });

const DRY_RUN_OPTION = '--dry-run';

/** The values of `npm_config_dry_run` that mean npm's option is off; any other one is a dry run, the safe side. */
const NPM_OFF_VALUES: ReadonlyArray<string | undefined> = Object.freeze([undefined, '', 'false', '0', 'null']);

/**
 * The options of the command line. Any word but `--dry-run` is refused.
 * @param npmDryRun `npm_config_dry_run`, set when `--dry-run` was given to npm itself
 * @returns `fromNpm`: the dry run comes from npm alone, not from the command line
 */
export function migrateOptions(args: string[], npmDryRun: string | undefined) {
  const unknown = args.find((arg) => arg !== DRY_RUN_OPTION);
  if (unknown !== undefined) throw unknownMigrateArgumentError(unknown);
  const asked = args.includes(DRY_RUN_OPTION);
  const fromNpm = !asked && !NPM_OFF_VALUES.includes(npmDryRun);
  return { dryRun: asked || fromNpm, fromNpm };
}

/** The path of an entry of the old screenshots folder. */
const oldShot = (name: string) => `${OLD_LAYOUT.screenshots}/${name}`;

/** Every path the plan looks at: the command tells which of them exist. */
export function probedPaths() {
  return [...OLD_LAYOUT.uiEntries, ...OLD_LAYOUT.uiEntries.map((entry) => uiPath(entry)), ...OLD_LAYOUT.screenshotKinds.flatMap((kind) => [oldShot(kind), `${SHOT_FOLDERS[kind]}/${kind}`])];
}

/** One move of the plan, and its label for the report. */
export interface Move {
  from: string;
  to: string;
  label: string;
}

/**
 * The plan: what moves and what stays because its new place is taken already.
 * @param present the paths that exist
 */
export function planMigration(present: { has: (path: string) => boolean }) {
  const moves: Move[] = [];
  const skipped: string[] = [];
  for (const entry of OLD_LAYOUT.uiEntries) {
    if (!present.has(entry)) continue;
    if (present.has(uiPath(entry))) skipped.push(entry);
    else moves.push({ from: entry, to: uiPath(entry), label: entry });
  }
  // the screenshots, kind by kind (a kind already in its new place stays where it was, to merge by hand)
  for (const kind of OLD_LAYOUT.screenshotKinds) {
    const folder = SHOT_FOLDERS[kind];
    const from = oldShot(kind);
    const to = `${folder}/${kind}`;
    if (!present.has(from)) continue;
    if (present.has(to)) skipped.push(from);
    else moves.push({ from, to, label: `${from} → ${to}` });
  }
  return { moves, skipped };
}

/** Whether the old screenshots folder holds nothing but its .gitkeep (it goes then). */
export const isOnlyGitkeep = (names: string[]) => names.every((name) => name === '.gitkeep');

/**
 * The forecast of the dry run: whether the old screenshots folder is left with nothing but its .gitkeep once the moves are
 * made. `names` are those read before the moves. It never decides a removal: after the moves, the folder is read again and
 * `isOnlyGitkeep` decides.
 */
export function isEmptiedBy(moves: Move[], names: string[]) {
  const movedAway = new Set(moves.map((move) => move.from));
  return isOnlyGitkeep(names.filter((name) => !movedAway.has(oldShot(name))));
}

/** Where a file is before the moves, from where it will be. */
export function placeNow(moves: readonly Move[], path: string) {
  const move = moves.find(({ to }) => inside(path, to));
  return move ? movedPath(path, move.to, move.from) : path;
}

export interface TextConversionInput {
  languages: readonly string[];
  defaultLanguage: string;
  /**
   * `typed`: the space has its keys.ts; `files`: the texts of its .json files that convert (isConverted), by language (null when
   * not there); `kept`: the languages of its other .json files, which stay
   */
  spaces: readonly { id: string; typed: boolean; files: ReadonlyMap<string, string | null>; kept: readonly string[] }[];
}

/** The files the conversion writes (a space's keys.ts after its languages) and removes, and the .json files that stay. */
export interface TextConversion {
  writes: { path: string; text: string }[];
  removals: string[];
  left: string[];
}

type SpaceToConvert = TextConversionInput['spaces'][number];

/** What the conversion takes from design.json: its languages and the ids of its spaces, the shared one first. */
export type DesignToConvert = Pick<TextConversionInput, 'languages' | 'defaultLanguage'> & { spaces: string[] };

const designProblem = (problem: string) => ({ problems: [`${LAYOUT.designFile}: ${problem}`] });

/** design.json (its text, null when there is none) as the conversion needs it, or why it cannot be used. */
export function designToConvert(text: string | null): DesignToConvert | { problems: string[] } {
  if (text === null) return designProblem('missing');
  let design: RawDesign | null;
  try {
    design = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return designProblem('not valid JSON');
  }
  if (!Array.isArray(design?.languages)) return designProblem('"languages" is not a list');
  if (design.spaces !== undefined && !Array.isArray(design.spaces)) return designProblem('"spaces" is not a list');
  // CR-31: a path read from design.json is cleaned where it is made
  const ids = checkedSpaces(design).map((space) => space.id);
  const unusable = ids.find((id) => spaceFolder(id) === null);
  if (unusable !== undefined) return designProblem(`the space "${unusable}" cannot name a folder`);
  const spaces = [...new Set(ids.map(cleanSegments))];
  // `as`: not checked; a default language that is not one of the languages is refused by the conversion
  return { languages: design.languages, defaultLanguage: design.defaultLanguage as string, spaces };
}

/** Whether the .json file of a language is converted: not in a typed space, and only for a language of the design. */
export const isConverted = (typed: boolean, code: string, languages: readonly string[]) => !typed && languages.includes(code);

// a file kept only because its name differs from a language by its case (Windows opens it under either)
const otherCase = (kept: readonly string[], code: string) => kept.find((name) => name.toLowerCase() === String(code).toLowerCase());

// the codes of design.json, which nothing has checked
function languageProblems({ languages, defaultLanguage }: TextConversionInput) {
  const problems: string[] = [];
  const seen = new Set<string>();
  if (!languages.length) problems.push(`${LAYOUT.designFile}: no language is listed`);
  for (const code of languages) {
    if (!isLanguageCode(code)) problems.push(`${LAYOUT.designFile}: "${code}" cannot name a text file`);
    // two codes that differ by their case name the same file on Windows
    else if (seen.has(code.toLowerCase())) problems.push(`${LAYOUT.designFile}: the language "${code}" is there twice`);
    else seen.add(code.toLowerCase());
  }
  if (!languages.includes(defaultLanguage)) problems.push(`${LAYOUT.designFile}: the default language ${defaultLanguage} is not one of the languages`);
  return problems;
}

const jsonPath = (space: string, code: string) => uiPath(space, UI_LAYOUT.i18n, textFile(code, 'json'));

/** The texts of one .json file, or why they cannot be converted. */
function textsIn(path: string, text: string | null): { dictionary: Dictionary; newline: string } | { problems: string[] } {
  if (text === null) return { problems: [`${path}: missing`] };
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { problems: [`${path}: not valid JSON`] };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { problems: [`${path}: not a set of texts`] };
  const twice = duplicateKey(text.replace(/^\uFEFF/, ''));
  if (twice !== null) return { problems: [`${path}: ${twice} is there twice`] };
  const problems = Object.entries(value).flatMap(([key, item]) => {
    if (key === '__proto__') return [`${path}: __proto__ cannot be a key`];
    return typeof item === 'string' ? [] : [`${path}: ${key} is not a text`];
  });
  // `as`: every value was just checked to be a text
  return problems.length ? { problems } : { dictionary: value as Dictionary, newline: newlineOf(text) };
}

// the first key of the object of a JSON text that is there twice (`JSON.parse` keeps the last value without a word), or null.
// The text was parsed: only its strings and brackets are looked at
function duplicateKey(json: string) {
  const seen = new Set<string>();
  let depth = 0;
  let last: string | null = null;
  for (const [token] of json.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:]/g)) {
    if (token === ':' && depth === 1 && last !== null) {
      const key: string = JSON.parse(last);
      if (seen.has(key)) return key;
      seen.add(key);
    }
    if (token === '{' || token === '[') depth += 1;
    if (token === '}' || token === ']') depth -= 1;
    last = token.startsWith('"') ? token : null;
  }
  return null;
}

// one space: every language converts and has the keys of the default language, whose file gives the order
function spaceConversion({ languages, defaultLanguage }: TextConversionInput, { id, files, kept }: SpaceToConvert) {
  const read = languages.map((code) => {
    const path = jsonPath(id, code);
    const near = files.get(code) === undefined ? otherCase(kept, code) : undefined;
    const texts = near === undefined ? textsIn(path, files.get(code) ?? null) : { problems: [`${path}: missing (${near}.json is there: rename it to ${code}.json)`] };
    return { code, path, texts };
  });
  const problems = read.flatMap(({ texts }) => ('problems' in texts ? texts.problems : []));
  const readable = read.flatMap(({ code, path, texts }) => ('problems' in texts ? [] : [{ code, path, ...texts }]));
  const reference = readable.find(({ code }) => code === defaultLanguage);
  if (!reference) return { problems, writes: [], removals: [] };
  const keys = Object.keys(reference.dictionary);
  for (const { path, dictionary } of readable) {
    problems.push(...keys.filter((key) => !Object.hasOwn(dictionary, key)).map((key) => `${path}: missing ${key}`));
    problems.push(...Object.keys(dictionary).filter((key) => !Object.hasOwn(reference.dictionary, key)).map((key) => `${path}: ${key} not in ${textFile(defaultLanguage, 'json')}`));
  }
  if (problems.length) return { problems, writes: [], removals: [] };
  const typed = (name: string) => uiPath(id, UI_LAYOUT.i18n, name);
  return {
    problems,
    writes: [
      ...readable.map(({ code, dictionary, newline }) => ({ path: typed(textFile(code, 'typed')), text: textsFile(code, dictionary, keys, newline) })),
      { path: typed(UI_LAYOUT.textKeys), text: keysFile(keys, reference.newline) },
    ],
    removals: readable.map(({ path }) => path),
  };
}

/**
 * The JSON texts of every space as typed texts, or everything that stops it (then nothing is converted). A typed space and a
 * space without texts are not converted.
 */
export function planTextConversion(input: TextConversionInput): TextConversion | { problems: string[] } {
  const { languages, spaces } = input;
  const untyped = spaces.filter((space) => !space.typed);
  const converted = untyped.filter((space) => languages.some((code) => (space.files.get(code) ?? null) !== null || otherCase(space.kept, code) !== undefined));
  const left = spaces.flatMap(({ id, kept }) => kept.map((code) => jsonPath(id, code)));
  // a list of languages that names no file must not pass in silence when there are texts
  const unusable = (!languages.length || !languages.every(isLanguageCode)) && untyped.some((space) => space.files.size + space.kept.length > 0);
  if (!converted.length && !unusable) return { writes: [], removals: [], left };
  const wrongLanguages = languageProblems(input);
  if (wrongLanguages.length) return { problems: wrongLanguages };
  const plans = converted.map((space) => spaceConversion(input, space));
  const problems = plans.flatMap((plan) => plan.problems);
  if (problems.length) return { problems };
  return { writes: plans.flatMap((plan) => plan.writes), removals: plans.flatMap((plan) => plan.removals), left };
}

/** What the conversion of the texts gave: the .json files converted and those left, or why none was converted. */
export interface TextOutcome {
  converted?: readonly string[];
  /** the .json files that stay as they are */
  left?: readonly string[];
  problems?: readonly string[];
}

const convertedLine = (verb: string, converted: readonly string[]) => (converted.length ? [`${verb} to typed texts (${UI_LAYOUT.textKeys} and <lang>.ts beside them): ${converted.join(', ')}`] : []);
const leftLine = (verb: string, left: readonly string[]) => (left.length ? [`${verb} as JSON, not converted: ${left.join(', ')}`] : []);
const refusedLines = (title: string, problems: readonly string[]) => (problems.length ? [title, ...problems.map((problem) => `  ${problem}`)] : []);

// a project with a tsconfig.json of its own would now type-check the typed texts of the design
const typescriptProjectLines = (converted: readonly string[]) => (converted.length ? [`If this project has a tsconfig.json that covers the design folder, add that folder to its "exclude" ${TSCONFIG_ADVICE_END}`] : []);

const NOTHING_TO_MOVE = 'Nothing to move: the design is already in the current layout.';

/** What a dry run found: the labels of what would move and stay, and whether the old screenshots folder would go. */
export interface MigrationPreview extends TextOutcome {
  moved: string[];
  skipped: string[];
  emptied: boolean;
  /** The dry run comes from npm's own option (see migrateOptions): the last line then says how to migrate. */
  fromNpm: boolean;
}

/** What the command says after a dry run. */
export function migrationPreview({ moved, skipped, emptied, fromNpm, converted = [], left = [], problems = [] }: MigrationPreview) {
  return [
    ...(moved.length ? [`Would move: ${moved.join(', ')}`] : []),
    ...(skipped.length ? [`Would stay in place (already in their new place, merge them by hand): ${skipped.join(', ')}`] : []),
    ...(!moved.length && !skipped.length ? [NOTHING_TO_MOVE] : []),
    ...(emptied ? [`Would remove: ${OLD_LAYOUT.screenshots} (nothing left in it)`] : []),
    ...convertedLine('Would convert', converted),
    ...leftLine('Would stay', left),
    ...refusedLines('Texts that would not be converted (none would be):', problems),
    ...typescriptProjectLines(converted),
    fromNpm ? "Dry run (npm's dry-run option is on): nothing changed. To migrate: run it again with npm's --no-dry-run option (before the command name with npx)" : 'Dry run: nothing changed.',
  ];
}

/** What the command says at the end. */
export function migrationReport(moved: string[], skipped: string[], { converted = [], left = [], problems = [] }: TextOutcome = {}) {
  return [
    ...(moved.length ? [`Moved: ${moved.join(', ')}`] : []),
    ...(skipped.length ? [`Left in place (already in their new place, merge them by hand): ${skipped.join(', ')}`] : []),
    ...(!moved.length && !skipped.length ? [NOTHING_TO_MOVE] : []),
    ...convertedLine('Converted', converted),
    ...leftLine('Left', left),
    ...refusedLines('Texts not converted (none was):', problems),
    ...typescriptProjectLines(converted),
    ...(moved.length && !converted.length ? ['Then: npm run check, and commit the move (git sees it as renames).'] : []),
    ...(converted.length ? ['Then: run the check command, and commit the change.'] : []),
  ];
}
