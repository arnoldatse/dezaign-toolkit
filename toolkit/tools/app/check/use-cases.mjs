// The use case of `npm run check` (behavior of check.mjs of 0.1.x): the checks of the design folder, and the report the command
// prints. The rules are in core/check-*.mjs (data in, the problems out, in the wording and the order of 0.1.x); this reads the
// design through the ports, calls them in the order of 0.1.x and returns what the command prints and its exit code. The
// shapes, the documents and the journal are read through the use cases of their features, given by the constructor.
import { chainOf, spaceOf } from '../../../lib/core/spaces.js';
import { renderMarkdown } from '../../../lib/core/markdown.js';
import { LAYOUT, UI_LAYOUT, joinPath, uiPath } from '../../core/layout.mjs';
import { ROOTS as DOCUMENT_ROOTS } from '../../core/documents.mjs';
import { OLD_LAYOUT } from '../../core/migration.mjs';
import { journalErrors } from '../../core/journal.mjs';
import { checkedSpaces, deliveryProblems, developmentDocs, developmentWarnings, featureProblems, folderErrors, folderNameErrors, folderProbes, inSpaces, ownSpaces, registrationErrors, specErrors, specProbes, spaceFolderProbes, spaceProblems, themeIdOf, themeProblems } from '../../core/check-design.mjs';
import { textProblems, usedKeys } from '../../core/check-texts.mjs';
import { componentChainErrors, componentDocPath, handWrittenMarkupWarnings, inlineStyleErrors, pageClassesOf, rawValueErrors, spaceOfComponents } from '../../core/check-styles.mjs';
import { diagramProblems, embedTarget, embedWarnings, wireframeProblems } from '../../core/check-canvases.mjs';
import { changeSectionWarnings, checkReport, journalWarnings, oldLayoutMessage, screenshotWarnings } from '../../core/check-upkeep.mjs';
import { fileMissingError } from '../../core/errors.mjs';
import { exists, readDesign, readExisting, walk } from '../shared/files.mjs';
import { byName } from '../shared/names.mjs';
import { filesWith, lenient } from './reads.mjs';

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../ports.mjs').Clock} Clock */
/** @typedef {import('../ports.mjs').FileTimes} FileTimes */
/** @typedef {import('../diagrams/use-cases.mjs').ListShapesUseCase} ListShapesUseCase (type only: the use case is injected) */
/** @typedef {import('../documents/use-cases.mjs').ListDocumentsUseCase} ListDocumentsUseCase (type only: the use case is injected) */
/** @typedef {import('../documents/use-cases.mjs').ReadDocumentUseCase} ReadDocumentUseCase (type only: the use case is injected) */
/** @typedef {import('../journal/use-cases.mjs').ReadChangesUseCase} ReadChangesUseCase (type only: the use case is injected) */
/** @typedef {import('../journal/use-cases.mjs').ReadDecisionsUseCase} ReadDecisionsUseCase (type only: the use case is injected) */
/** @typedef {{ errors: string[], warnings: string[] }} Problems */

export class CheckDesignUseCase {
  /**
   * @param {{ files: DesignFiles, times: FileTimes, clock: Clock, listShapes: ListShapesUseCase, listDocuments: ListDocumentsUseCase,
   *   readDocument: ReadDocumentUseCase, readChanges: ReadChangesUseCase, readDecisions: ReadDecisionsUseCase }} ports
   */
  constructor({ files, times, clock, listShapes, listDocuments, readDocument, readChanges, readDecisions }) {
    this.files = files;
    this.times = times;
    this.clock = clock;
    this.listShapes = listShapes;
    this.listDocuments = listDocuments;
    this.readDocument = readDocument;
    this.readChanges = readChanges;
    this.readDecisions = readDecisions;
  }

  /**
   * @param {{ designDir: string }} input the design folder as the messages name it (content, design, …)
   * @returns {Promise<{ errors: string[], warnings: string[], lines: string[], exitCode: 0 | 1 }>} the problems, the lines the
   *   command prints (warnings, errors, the verdict; only the message of the old layout when the design is in it) and its exit code.
   *   A design.json that is missing or is not JSON, a missing ui/tokens/tokens.css or ui/DECISIONS.md, and a design.json with no
   *   `pages` or `components` stop the check with an error, as in 0.1.x.
   */
  async execute({ designDir }) {
    const files = lenient(this.files);
    // The layout before content/ui/ (pages at the root of content/): npm run migrate moves it
    if ((await files.kind(LAYOUT.ui)) === null && (await files.kind(OLD_LAYOUT.pages)) !== null) {
      return { errors: [], warnings: [], lines: [oldLayoutMessage(designDir)], exitCode: 1 };
    }
    const config = await readDesign(this.files);
    // the shared space first, then every space; a folder of the design in a space is under content/ui/<space>/
    const run = { files, config, spaces: checkedSpaces(config) };
    const found = collector();
    await this.#structureChecks(run, found);
    const changes = await this.#contentChecks(run, found, designDir);
    await this.#configurationChecks(run, found);
    await this.#journalChecks(found, changes);
    const report = checkReport(found.warnings, found.errors);
    return { errors: found.errors, warnings: found.warnings, lines: report.lines, exitCode: report.code };
  }

  // spaces, folders, registration, spec: what design.json promises about the files
  async #structureChecks(run, found) {
    const { files, config, spaces } = run;
    found.add(await spaceChecks(run));
    for (const [kind, entries] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]]) found.errors.push(...(await folderChecks(run, kind, entries)));
    found.errors.push(...(await registrationChecks(run)));
    // spec.js and spec.css come from the toolkit (toolkit/spec/, served at /spec/); a space's own spec is optional
    found.errors.push(...specErrors(spaces, await existingOf(files, specProbes(spaces))));
  }

  // what the pages, the components, the canvases and the documents hold; gives the changes of the journal
  async #contentChecks(run, found, designDir) {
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
  async #configurationChecks(run, found) {
    found.add(featureProblems(run.config));
    found.errors.push(...folderNameErrors(run.config));
    found.add(deliveryProblems(run.config));
    found.add(await themeChecks(run));
  }

  async #journalChecks(found, changes) {
    const decisions = await this.readDecisions.execute();
    found.errors.push(...journalErrors(changes, decisions));
    found.warnings.push(...journalWarnings(changes, decisions));
  }

  async #screenshotChecks({ files, config }, designDir) {
    const shotsDir = uiPath(UI_LAYOUT.screenshots);
    const hasScreenshots = (await exists(files, joinPath(shotsDir, UI_LAYOUT.pages))) || (await exists(files, joinPath(shotsDir, UI_LAYOUT.components)));
    const entries = [];
    if (hasScreenshots) {
      for (const [kind, list] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]]) {
        for (const entry of list) {
          const shots = await this.#modifiedAt(await filesWith(files, [uiPath(UI_LAYOUT.screenshots, spaceOf(entry), kind, entry.id)], ['.png']));
          const sources = shots.length ? await this.#modifiedAt(await filesWith(files, [uiPath(spaceOf(entry), kind, entry.id)], ['.html', '.css', '.js', '.json'])) : [];
          entries.push({ kind, entry, shots, sources });
        }
      }
    }
    return screenshotWarnings({ designDir, hasScreenshots, entries });
  }

  /** The wireframes (ui/wireframes/<id>.json) and the architecture diagrams (architecture/diagrams/<id>.json): the files and their times */
  async #canvasChecks({ files }, kind) {
    const extra = { errors: [], warnings: [] };
    let shapeIds;
    if (kind === 'diagrams') {
      const { shapes, errors } = await this.listShapes.execute();
      shapeIds = new Set(shapes.keys());
      extra.errors.push(...errors);
    }
    const folder = kind === 'diagrams' ? LAYOUT.diagrams : LAYOUT.wireframes;
    // every folder: an id holds its folders (mobile/onboarding)
    const names = (await walk(files, folder)).map((entry) => entry.path);
    const reads = new Map();
    const times = new Map();
    for (const name of names.filter((item) => item.endsWith('.json'))) {
      const path = joinPath(folder, name);
      const text = await files.read(path);
      // a folder named x.json is read as nothing (0.1.x gave the file system's own message: the settled file-missing text stands for it)
      reads.set(name, text === null ? { error: fileMissingError(path).message } : { text });
      const [json, svg] = await Promise.all([this.times.modifiedAt(path), this.times.modifiedAt(joinPath(folder, `${name.slice(0, -5)}.svg`))]);
      times.set(name, { json: json ?? undefined, svg });
    }
    const input = { files: names, reads, times, today: this.clock.today() };
    const result = kind === 'diagrams' ? diagramProblems({ ...input, shapeIds }) : wireframeProblems(input);
    return { errors: [...extra.errors, ...result.errors], warnings: result.warnings };
  }

  /** The documents (documents/, architecture/docs/): every canvas they show exists */
  async #documentChecks({ files }) {
    const documents = [];
    for (const root of DOCUMENT_ROOTS) {
      for (const { path } of await this.listDocuments.execute({ root })) documents.push({ path, embeds: renderMarkdown((await this.readDocument.execute({ path })).text).embeds });
    }
    const targets = [...new Set(documents.flatMap(({ embeds }) => embeds.map(embedTarget)))];
    const found = await Promise.all(targets.map(async (target) => ((await exists(files, target)) ? target : null)));
    return embedWarnings(documents, new Set(found.filter((target) => target !== null)));
  }

  async #modifiedAt(paths) {
    return Promise.all(paths.map(async (path) => {
      const time = await this.times.modifiedAt(path);
      if (time === null) throw fileMissingError(path);
      return time;
    }));
  }
}

/** The accumulator of the problems of a check: errors and warnings in the order they are found. */
function collector() {
  const found = {
    errors: [],
    warnings: [],
    add({ errors = [], warnings = [] }) {
      found.errors.push(...errors);
      found.warnings.push(...warnings);
    },
  };
  return found;
}

/** The paths (relative to ui/) that exist among those given. */
async function existingOf(files, paths) {
  const found = await Promise.all(paths.map(async (path) => ((await exists(files, uiPath(path))) ? path : null)));
  return new Set(found.filter((path) => path !== null));
}

async function subfolders(files, path) {
  return [...(await files.list(path))].filter((entry) => entry.folder).sort(byName).map((entry) => entry.name);
}

async function folderChecks({ files, spaces }, kind, entries) {
  const present = new Map();
  for (const space of spaces) present.set(space.id, await subfolders(files, uiPath(space.id, kind)));
  return folderErrors({ kind, entries, spaces, present, existing: await existingOf(files, folderProbes(kind, entries)) });
}

async function spaceChecks({ files, config }) {
  const spaceFolders = await existingOf(files, spaceFolderProbes(config));
  const directories = (await walk(files, LAYOUT.ui)).filter((entry) => entry.folder).map(({ name, parent }) => ({ name, parent }));
  return spaceProblems({ config, spaceFolders, directories });
}

async function registrationChecks({ files, config, spaces }) {
  const registries = new Map();
  for (const space of spaces) {
    const scripts = (await files.read(uiPath(space.id, UI_LAYOUT.components, UI_LAYOUT.componentsIndex))) ?? '';
    const styles = (await files.read(uiPath(space.id, UI_LAYOUT.components, UI_LAYOUT.componentsStyles))) ?? '';
    registries.set(space.id, { scripts, styles });
  }
  return registrationErrors({ config, spaces, registries });
}

async function textChecks({ files, config, spaces }) {
  const texts = new Map();
  for (const space of spaces) {
    const own = new Map();
    for (const code of config.languages) own.set(code, await files.read(uiPath(space.id, UI_LAYOUT.i18n, `${code}.json`)));
    texts.set(space.id, own);
  }
  const sources = [];
  for (const { space, folders } of inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const file of await filesWith(files, folders.map((folder) => uiPath(folder)), ['.html', '.js'])) sources.push({ file, space, text: await readExisting(files, file) });
  }
  return textProblems({ config, spaces, texts, used: usedKeys(sources) });
}

async function styleChecks({ files, config, spaces }) {
  const problems = { errors: [], warnings: [] };
  const sourcesOf = async (folders, extensions) => Promise.all((await filesWith(files, folders.map((folder) => uiPath(folder)), extensions)).map(async (file) => ({ file, text: await readExisting(files, file) })));
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components, UI_LAYOUT.styles]).flatMap((item) => item.folders), ['.css'])) {
    problems.errors.push(...rawValueErrors({ label: file, text }));
  }
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components]).flatMap((item) => item.folders), ['.html'])) {
    problems.errors.push(...inlineStyleErrors({ label: file, text }));
  }
  // a page or a component uses the components of its chain only (never those of a sibling space)
  const spaceOfComponent = spaceOfComponents(config);
  for (const { space, folders } of inSpaces(spaces, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const { file, text } of await sourcesOf(folders, ['.html', '.js'])) problems.errors.push(...componentChainErrors({ label: file, space, text }, spaceOfComponent));
  }
  // a page uses the components, it does not rewrite their markup
  const ids = config.components.map(({ id }) => id);
  const docs = new Map();
  for (const id of ids) docs.set(id, (await files.read(uiPath(componentDocPath(config, id)))) ?? '');
  const allowed = pageClassesOf(docs);
  for (const { file, text } of await sourcesOf(inSpaces(spaces, [UI_LAYOUT.pages]).flatMap((item) => item.folders), ['.html'])) {
    problems.warnings.push(...handWrittenMarkupWarnings({ label: file, text }, ids, allowed));
  }
  return problems;
}

async function changeSectionChecks({ files }, changes) {
  const template = (await files.read(uiPath(UI_LAYOUT.changes, UI_LAYOUT.changeTemplate))) ?? '';
  const texts = new Map();
  for (const change of changes) if (change.status === 'done') texts.set(change.file, await readExisting(files, uiPath(change.file)));
  return changeSectionWarnings(template, changes, texts);
}

async function developmentChecks({ files, config }) {
  const texts = new Map();
  for (const doc of developmentDocs(config)) texts.set(doc, await files.read(uiPath(doc)));
  return developmentWarnings(config, texts);
}

// A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json
async function themeChecks({ files, config, spaces }) {
  const baseTokens = await readExisting(files, uiPath(UI_LAYOUT.tokensFile));
  const themeFilesOf = async (folder) => Promise.all((await filesWith(files, [uiPath(folder)], ['.css'])).map(async (file) => ({ id: themeIdOf(file), text: await readExisting(files, file) })));
  const themeFiles = await themeFilesOf(UI_LAYOUT.themes);
  const themeExists = new Set();
  for (const theme of config.themes ?? []) if (await exists(files, uiPath(UI_LAYOUT.themes, `${theme.id}.css`))) themeExists.add(theme.id);
  const levelTokens = new Map();
  const spaceThemeFiles = new Map();
  for (const space of ownSpaces(spaces)) {
    for (const level of chainOf(space.id)) levelTokens.set(level, (await files.read(uiPath(level, UI_LAYOUT.tokensFile))) ?? '');
    spaceThemeFiles.set(space.id, await themeFilesOf(joinPath(space.id, UI_LAYOUT.themes)));
  }
  return themeProblems({ config, spaces, baseTokens, themeFiles, themeExists, levelTokens, spaceThemeFiles });
}
