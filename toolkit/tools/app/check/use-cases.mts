// The use case of `npm run check` (behavior of check.mjs of 0.1.x): the checks of the design folder, and the report the command
// prints. The rules are in core/check-*.mts (data in, the problems out, in the wording and the order of 0.1.x); this reads the
// design through the ports, calls them in the order of 0.1.x and returns what the command prints and its exit code. The
// shapes, the documents and the journal are read through the use cases of their features, given by the constructor. The types
// of the design's TypeScript are checked by the TypeChecker port (app/check/ports.mts), last.
import { chainOf, spaceOf } from '../../../lib/core/spaces.js';
import { renderMarkdown } from '../../../lib/core/markdown.js';
import { LAYOUT, UI_LAYOUT, isReadablePath, joinPath, uiPath } from '../../core/layout.mjs';
import { ROOTS as DOCUMENT_ROOTS } from '../../core/documents.mjs';
import { OLD_LAYOUT } from '../../core/migration.mjs';
import { journalErrors } from '../../core/journal.mjs';
import { checkedSpaces, deliveryProblems, developmentDocs, developmentWarnings, featureProblems, folderErrors, folderNameErrors, folderProbes, inSpaces, ownSpaces, registrationErrors, shadowedScriptWarnings, specErrors, specProbes, spaceFolderProbes, spaceProblems, themeIdOf, themeProblems, unsafeNameErrors } from '../../core/check-design.mjs';
import { textProblems, usedKeys } from '../../core/check-texts.mjs';
import { componentChainErrors, componentDocPath, handWrittenMarkupWarnings, inlineStyleErrors, pageClassesOf, rawValueErrors, spaceOfComponents } from '../../core/check-styles.mjs';
import { diagramProblems, embedTarget, embedWarnings, wireframeProblems } from '../../core/check-canvases.mjs';
import { REQUIRED_FILES, blockedFileErrors, changeSectionWarnings, checkReport, journalWarnings, missingFileErrors, oldLayoutMessage, screenshotWarnings, unreachableWarnings } from '../../core/check-upkeep.mjs';
import { tooLargeScriptError, typeCheckSources, typeErrors } from '../../core/check-types.mjs';
import { DesignError, fileMissingError, fileNotUtf8Error } from '../../core/errors.mjs';
import { MAX_SOURCE_LENGTH, hiddenSources, isDeclaration, servedSources } from '../../core/scripts.mjs';
import { exists, filesAmong, isNotUtf8, reachable, readDesignAndText, readExisting, readScriptRegistry, walk } from '../shared/files.mjs';
import { byName } from '../shared/names.mjs';
import { readSpaceTexts, typedTextPaths } from '../shared/texts.mjs';
import { filesWith, lenient, unreachablePaths } from './reads.mjs';
import type { Reads } from './reads.mjs';
import type { Problems, SpaceRef, ThemeFile } from '../../core/check-design.mjs';
import type { Read, Times } from '../../core/check-canvases.mjs';
import type { KeyUse, SpaceTexts } from '../../core/check-texts.mjs';
import type { ScreenshotInput } from '../../core/check-upkeep.mjs';
import type { Change } from '../../core/journal.mjs';
import type { FolderPart } from '../../core/layout.mjs';
import type { ImageKind } from '../../core/shots.mjs';
import type { DesignConfig, DesignEntry } from '../../../lib/core/design-config.js';
import type { Embed } from '../../../lib/core/markdown.js';
import type { Clock, DesignFiles, FileTimes, ToolkitFiles } from '../ports.mjs';
import type { TypeChecker } from './ports.mjs';
import type { ListShapesUseCase } from '../diagrams/use-cases.mjs';
import type { ListDocumentsUseCase, ReadDocumentUseCase } from '../documents/use-cases.mjs';
import type { ReadChangesUseCase, ReadDecisionsUseCase } from '../journal/use-cases.mjs';

export interface CheckPorts {
  files: DesignFiles;
  times: FileTimes;
  clock: Clock;
  listShapes: ListShapesUseCase;
  listDocuments: ListDocumentsUseCase;
  readDocument: ReadDocumentUseCase;
  readChanges: ReadChangesUseCase;
  readDecisions: ReadDecisionsUseCase;
  toolkit: ToolkitFiles;
  checker: TypeChecker;
}

export interface CheckInput {
  /** the design folder as the messages name it (content, design, …) */
  designDir: string;
}

export interface CheckResult extends Problems {
  /** what the command prints */
  lines: string[];
  exitCode: 0 | 1;
}

/** The design as one check reads it. */
interface Run {
  files: Reads;
  config: DesignConfig;
  /** design.json as written */
  designText: string;
  spaces: SpaceRef[];
  scripts: Scripts;
}

/** The scripts of ui/, as paths relative to the design. */
interface Scripts {
  /** every .js and .ts */
  all: readonly string[];
  /** the .ts its .js hides: never served */
  hidden: ReadonlySet<string>;
  /** the typed texts the text checks read */
  texts: ReadonlySet<string>;
  /** the .ts the server can serve (`servedSources`) */
  served: readonly string[];
}

/** The problems found, in the order they are found. */
interface Collector extends Problems {
  add: (problems: Partial<Problems>) => void;
}

/** A kind of folder of the design and what design.json declares in it. */
type DeclaredKind = [FolderPart, DesignEntry[]];

export class CheckDesignUseCase {
  readonly files: DesignFiles;
  readonly times: FileTimes;
  readonly clock: Clock;
  readonly listShapes: ListShapesUseCase;
  readonly listDocuments: ListDocumentsUseCase;
  readonly readDocument: ReadDocumentUseCase;
  readonly readChanges: ReadChangesUseCase;
  readonly readDecisions: ReadDecisionsUseCase;
  readonly toolkit: ToolkitFiles;
  readonly checker: TypeChecker;

  constructor({ files, times, clock, listShapes, listDocuments, readDocument, readChanges, readDecisions, toolkit, checker }: CheckPorts) {
    this.files = files;
    this.times = times;
    this.clock = clock;
    this.listShapes = listShapes;
    this.listDocuments = listDocuments;
    this.readDocument = readDocument;
    this.readChanges = readChanges;
    this.readDecisions = readDecisions;
    this.toolkit = toolkit;
    this.checker = checker;
  }

  /**
   * Gives the problems, the lines the command prints (warnings, errors, the verdict; only the message of the old layout when the
   * design is in it) and its exit code. When a link that cannot be reached hides design.json, ui/tokens/tokens.css or
   * ui/DECISIONS.md, only those links and one error per file they hide are reported. A required file that is simply missing is an error:
   * without design.json nothing else is checked; without tokens.css (the token names of the themes are then not compared) or
   * DECISIONS.md the rest is. A design.json that is not JSON (`file-not-json`), or has no `pages` or `components`, stops
   * the check with an error. A design with a TypeScript script also has its types checked: each type error is an error, and so is
   * a checker that is missing or does not answer.
   */
  async execute({ designDir }: CheckInput): Promise<CheckResult> {
    const files = lenient(this.files);
    // The layout before content/ui/ (pages at the root of content/): npm run migrate moves it
    if ((await files.kind(LAYOUT.ui)) === null && (await files.kind(OLD_LAYOUT.pages)) !== null) {
      return { errors: [], warnings: [], lines: [oldLayoutMessage(designDir)], exitCode: 1 };
    }
    const unreachable = await unreachablePaths(files);
    const found = collector();
    found.warnings.push(...unreachableWarnings(unreachable));
    // a required file behind a link that cannot be reached: said with its cause, and nothing else is checked
    const blocked = blockedFileErrors(unreachable);
    if (blocked.length) return resultOf({ errors: blocked, warnings: found.warnings });
    const present = new Set(await filesAmong(files, REQUIRED_FILES));
    const missing = REQUIRED_FILES.filter((file) => !present.has(file));
    found.errors.push(...missingFileErrors(missing));
    if (!present.has(LAYOUT.designFile)) return resultOf(found);
    const { config, text: designText } = await readDesignAndText(this.files);
    // the shared space first, then every space; a folder of the design in a space is under content/ui/<space>/
    const spaces = checkedSpaces(config);
    const run = { files, config, designText, spaces, scripts: await scriptsOf(files, config, spaces) };
    const refused = await this.#structureChecks(run, found);
    const changes = await this.#contentChecks(run, found, designDir);
    await this.#configurationChecks(run, found);
    await this.#journalChecks(found, changes, present.has(uiPath(UI_LAYOUT.decisionsFile)));
    found.errors.push(...(await this.#typeChecks(run, refused)));
    return resultOf(found);
  }

  // spaces, folders, registration, spec: what design.json promises about the files; gives the scripts the server refuses
  async #structureChecks(run: Run, found: Collector) {
    const { files, config, spaces } = run;
    found.add(await spaceChecks(run));
    for (const [kind, entries] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]] satisfies DeclaredKind[]) found.errors.push(...(await folderChecks(run, kind, entries)));
    found.errors.push(...(await registrationChecks(run)));
    const scripts = await scriptChecks(run);
    found.add(scripts);
    // spec.js and spec.css come from the toolkit (toolkit/spec/, served at /spec/); a space's own spec is optional
    found.errors.push(...specErrors(spaces, await existingOf(files, specProbes(spaces))));
    return scripts.refused;
  }

  // what the pages, the components, the canvases and the documents hold; gives the changes of the journal
  async #contentChecks(run: Run, found: Collector, designDir: string) {
    found.add(await textChecks(run));
    found.add(await styleChecks(run));
    found.warnings.push(...(await this.#screenshotChecks(run, designDir)));
    const changes = await this.readChanges.execute();
    found.warnings.push(...(await changeSectionChecks(run, changes)));
    found.warnings.push(...(await developmentChecks(run)));
    found.add(await this.#canvasChecks(run, 'wireframes'));
    found.add(await this.#canvasChecks(run, 'diagrams'));
    found.warnings.push(...(await this.#documentChecks(run)));
    return changes;
  }

  // design.json's own sections and the themes
  async #configurationChecks(run: Run, found: Collector) {
    found.add(featureProblems(run.config));
    found.errors.push(...folderNameErrors(run.config));
    found.errors.push(...unsafeNameErrors(run.config));
    found.add(deliveryProblems(run.config, run.designText));
    found.add(await themeChecks(run));
  }

  // without DECISIONS.md (already reported) the changes are still checked
  async #journalChecks(found: Collector, changes: Change[], hasDecisions: boolean) {
    const decisions = hasDecisions ? await this.readDecisions.execute() : [];
    found.errors.push(...journalErrors(changes, decisions));
    found.warnings.push(...journalWarnings(changes, decisions));
  }

  // a design with no script of its own to check never starts the checker, nor has toolkit/lib read
  // a refused script stays in what is given (a file that imports it finds it); its own problems are left out
  async #typeChecks({ files, scripts }: Run, refused: readonly string[]) {
    const sources = typeCheckSources(scripts);
    if (!sources.length) return [];
    const design = await textsOf(files, sources);
    const toolkit = await textsOf(this.toolkit, await filesWith(this.toolkit, [LAYOUT.toolkitLibrary], ['.js', '.d.ts']));
    try {
      return typeErrors(await this.checker.check({ design, toolkit }), new Set([...scripts.texts, ...refused]));
    } catch (error) {
      if (!(error instanceof DesignError)) throw error;
      return [error.message];
    }
  }

  async #screenshotChecks({ files, config }: Run, designDir: string) {
    const shotsDir = uiPath(UI_LAYOUT.screenshots);
    const hasScreenshots = (await exists(files, joinPath(shotsDir, UI_LAYOUT.pages))) || (await exists(files, joinPath(shotsDir, UI_LAYOUT.components)));
    const entries: ScreenshotInput['entries'] = [];
    if (hasScreenshots) {
      for (const [kind, list] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]] satisfies DeclaredKind[]) {
        for (const entry of list) {
          const shots = await this.#modifiedAt(await filesWith(files, [uiPath(UI_LAYOUT.screenshots, spaceOf(entry), kind, entry.id)], ['.png']));
          const sources = shots.length ? await this.#modifiedAt(withoutDeclarations(await filesWith(files, [uiPath(spaceOf(entry), kind, entry.id)], ['.html', '.css', '.js', '.ts', '.json']))) : [];
          entries.push({ kind, entry, shots, sources });
        }
      }
    }
    return screenshotWarnings({ designDir, hasScreenshots, entries });
  }

  /** The wireframes (ui/wireframes/<id>.json) and the architecture diagrams (architecture/diagrams/<id>.json): the files and their times */
  async #canvasChecks({ files }: Run, kind: ImageKind) {
    const extra: Problems = { errors: [], warnings: [] };
    // `!`: only read for the diagrams, where it is set
    let shapeIds!: Set<string>;
    if (kind === 'diagrams') {
      const { shapes, errors } = await this.listShapes.execute();
      shapeIds = new Set(shapes.keys());
      extra.errors.push(...errors);
    }
    const folder = kind === 'diagrams' ? LAYOUT.diagrams : LAYOUT.wireframes;
    // every folder: an id holds its folders (mobile/onboarding)
    const names = (await walk(files, folder)).map((entry) => entry.path);
    const reads = new Map<string, Read>();
    const times = new Map<string, Times>();
    for (const name of names.filter((item) => item.endsWith('.json'))) {
      const path = joinPath(folder, name);
      const text = await files.read(path);
      // a folder named x.json is read as nothing (0.1.x gave the file system's own message: the settled file-missing text stands for it)
      reads.set(name, text === null ? { error: fileMissingError(path).message } : { text });
      const [json, svg] = await Promise.all([this.#timeOf(path), this.#timeOf(joinPath(folder, `${name.slice(0, -5)}.svg`))]);
      times.set(name, { json: json ?? undefined, svg });
    }
    const input = { files: names, reads, times, today: this.clock.today() };
    const result = kind === 'diagrams' ? diagramProblems({ ...input, shapeIds }) : wireframeProblems(input);
    return { errors: [...extra.errors, ...result.errors], warnings: result.warnings };
  }

  /** The documents (documents/, architecture/docs/): every canvas they show exists */
  async #documentChecks({ files }: Run) {
    const documents: { path: string; embeds: Embed[] }[] = [];
    for (const root of DOCUMENT_ROOTS) {
      for (const { path } of await this.listDocuments.execute({ root })) documents.push({ path, embeds: renderMarkdown((await this.readDocument.execute({ path })).text).embeds });
    }
    const targets = [...new Set(documents.flatMap(({ embeds }) => embeds.map(embedTarget)))];
    return embedWarnings(documents, new Set(await reachable(files, targets)));
  }

  // a name the ports refuse (a backslash) has no time: the canvas keeps the error of its read
  async #timeOf(path: string) {
    return isReadablePath(path) ? this.times.modifiedAt(path) : null;
  }

  async #modifiedAt(paths: string[]) {
    return Promise.all(paths.map(async (path) => {
      const time = await this.times.modifiedAt(path);
      if (time === null) throw fileMissingError(path);
      return time;
    }));
  }
}

/** The accumulator of the problems of a check: errors and warnings in the order they are found. */
function collector() {
  const found: Collector = {
    errors: [],
    warnings: [],
    add({ errors = [], warnings = [] }) {
      found.errors.push(...errors);
      found.warnings.push(...warnings);
    },
  };
  return found;
}

/** What the check gives: the problems, the lines that report them and the exit code. */
function resultOf({ errors, warnings }: Problems): CheckResult {
  const report = checkReport(warnings, errors);
  return { errors, warnings, lines: report.lines, exitCode: report.code };
}

/** The paths (relative to ui/) that exist among those given. */
async function existingOf(files: Reads, paths: string[]) {
  return new Set(await reachable({ kind: (path) => files.kind(uiPath(path)) }, paths));
}

async function subfolders(files: Reads, path: string) {
  return [...(await files.list(path))].filter((entry) => entry.folder).sort(byName).map((entry) => entry.name);
}

async function folderChecks({ files, spaces }: Run, kind: FolderPart, entries: DesignEntry[]) {
  const present = new Map<string, string[]>();
  for (const space of spaces) present.set(space.id, await subfolders(files, uiPath(space.id, kind)));
  return folderErrors({ kind, entries, spaces, present, existing: await existingOf(files, folderProbes(kind, entries)) });
}

async function spaceChecks({ files, config }: Run) {
  const spaceFolders = await existingOf(files, spaceFolderProbes(config));
  const directories = (await walk(files, LAYOUT.ui)).filter((entry) => entry.folder).map(({ name, parent }) => ({ name, parent }));
  return spaceProblems({ config, spaceFolders, directories });
}

async function registrationChecks({ files, config, spaces }: Run) {
  const registries = new Map<string, { scripts: string; styles: string; typedScripts: boolean }>();
  for (const space of spaces) {
    const read = (file: string) => files.read(uiPath(space.id, UI_LAYOUT.components, file));
    const { name, text } = await readScriptRegistry(read);
    const styles = (await read(UI_LAYOUT.componentsStyles)) ?? '';
    registries.set(space.id, { scripts: text ?? '', styles, typedScripts: name === UI_LAYOUT.componentsIndexTyped });
  }
  return registrationErrors({ config, spaces, registries });
}

// a declaration (.d.ts) is no script of the design: the server never serves it
const withoutDeclarations = (paths: readonly string[]) => paths.filter((path) => !(path.endsWith('.ts') && isDeclaration(path)));

async function scriptsOf(files: Reads, config: DesignConfig, spaces: SpaceRef[]): Promise<Scripts> {
  const all = await filesWith(files, [uiPath()], ['.js', '.ts']);
  const texts = new Set<string>();
  for (const space of spaces) for (const path of await typedTextPaths(files, space.id, config.languages)) texts.add(path);
  const hidden = hiddenSources(all);
  return { all, hidden, texts, served: servedSources(all, hidden) };
}

// the scripts of ui/: a .ts that the .js beside it hides, and one the server refuses, not UTF-8 or too long (CR-80);
// `refused`: the paths of those
async function scriptChecks({ files, scripts: { all, texts, served } }: Run) {
  // as shown: relative to ui/
  const shown = (path: string) => path.slice(uiPath().length + 1);
  const errors: string[] = [];
  const refused: string[] = [];
  const refuse = (path: string, error: string) => {
    errors.push(error);
    refused.push(path);
  };
  // the typed texts are read, decoded, by the text checks
  for (const path of served.filter((file) => !texts.has(file))) {
    try {
      const text = (await files.readToEdit(path)) ?? '';
      if (text.length > MAX_SOURCE_LENGTH) refuse(path, tooLargeScriptError(shown(path)));
    } catch (error) {
      if (!isNotUtf8(error)) throw error;
      refuse(path, fileNotUtf8Error(shown(path)).message);
    }
  }
  return { errors, warnings: shadowedScriptWarnings(all.map(shown)), refused };
}

/** The texts of files that are there, by path. */
async function textsOf(files: Pick<DesignFiles, 'read'>, paths: readonly string[]) {
  return new Map(await Promise.all(paths.map(async (path) => [path, await readExisting(files, path)] as const)));
}

async function textChecks({ files, config, spaces }: Run) {
  const texts = new Map<string, SpaceTexts>();
  for (const space of spaces) {
    texts.set(space.id, await readSpaceTexts(files, space.id, config.languages));
  }
  const sources: (KeyUse & { text: string })[] = [];
  for (const { space, folders } of inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const file of withoutDeclarations(await filesWith(files, folders.map((folder) => uiPath(folder)), ['.html', '.js', '.ts']))) sources.push({ file, space, text: await readExisting(files, file) });
  }
  return textProblems({ config, spaces, texts, used: usedKeys(sources) });
}

async function styleChecks({ files, config, spaces }: Run) {
  const problems: Problems = { errors: [], warnings: [] };
  const sourcesOf = async (folders: string[], extensions: string[]) => Promise.all(withoutDeclarations(await filesWith(files, folders.map((folder) => uiPath(folder)), extensions)).map(async (file) => ({ file, text: await readExisting(files, file) })));
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components, UI_LAYOUT.styles]).flatMap((item) => item.folders), ['.css'])) {
    problems.errors.push(...rawValueErrors({ label: file, text }));
  }
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components]).flatMap((item) => item.folders), ['.html'])) {
    problems.errors.push(...inlineStyleErrors({ label: file, text }));
  }
  // a page or a component uses the components of its chain only (never those of a sibling space)
  const spaceOfComponent = spaceOfComponents(config);
  for (const { space, folders } of inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const { file, text } of await sourcesOf(folders, ['.html', '.js', '.ts'])) problems.errors.push(...componentChainErrors({ label: file, space, text }, spaceOfComponent));
  }
  // a page uses the components, it does not rewrite their markup
  const ids = config.components.map(({ id }) => id);
  const docs = new Map<string, string>();
  for (const id of ids) docs.set(id, (await files.read(uiPath(componentDocPath(config, id)))) ?? '');
  const allowed = pageClassesOf(docs);
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages]).flatMap((item) => item.folders), ['.html'])) {
    problems.warnings.push(...handWrittenMarkupWarnings({ label: file, text }, ids, allowed));
  }
  return problems;
}

async function changeSectionChecks({ files }: Run, changes: Change[]) {
  const template = (await files.read(uiPath(UI_LAYOUT.changes, UI_LAYOUT.changeTemplate))) ?? '';
  const texts = new Map<string, string>();
  for (const change of changes) if (change.status === 'done') texts.set(change.file, await readExisting(files, uiPath(change.file)));
  return changeSectionWarnings(template, changes, texts);
}

async function developmentChecks({ files, config }: Run) {
  const texts = new Map<string, string | null>();
  for (const doc of developmentDocs(config)) texts.set(doc, await files.read(uiPath(doc)));
  return developmentWarnings(config, texts);
}

// A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json
async function themeChecks({ files, config, spaces }: Run) {
  const baseTokens = await files.read(uiPath(UI_LAYOUT.tokensFile));
  const themeFilesOf = async (folder: string) => Promise.all((await filesWith(files, [uiPath(folder)], ['.css'])).map(async (file) => ({ id: themeIdOf(file), text: await readExisting(files, file) })));
  const themeFiles = await themeFilesOf(UI_LAYOUT.themes);
  const themeExists = new Set<string>();
  for (const theme of config.themes ?? []) if (await exists(files, uiPath(UI_LAYOUT.themes, `${theme.id}.css`))) themeExists.add(theme.id);
  const levelTokens = new Map<string, string>();
  const spaceThemeFiles = new Map<string, ThemeFile[]>();
  for (const space of ownSpaces(spaces)) {
    for (const level of chainOf(space.id)) levelTokens.set(level, (await files.read(uiPath(level, UI_LAYOUT.tokensFile))) ?? '');
    spaceThemeFiles.set(space.id, await themeFilesOf(joinPath(space.id, UI_LAYOUT.themes)));
  }
  return themeProblems({ config, spaces, baseTokens, themeFiles, themeExists, levelTokens, spaceThemeFiles });
}
