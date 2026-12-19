// Checks of the design folder. No dependency.   node toolkit/tools/check.mjs
// Errors (exit 1): a page or component missing a file or its registration, a language missing a key,
// a text key used but not defined, a raw value in a stylesheet, an inline style.
// Also the design journal (DECISIONS.md, changes/DC-*.md): ids, fields, values.
// Warnings: unused text keys, screenshots older than the files they show, journal entries not carried to the backlog or memory,
// no design.json "target", a page.md or component .md without its sections for the development session.
// Spaces (lib/spaces.js): every space of design.json "spaces" is checked like the shared one, and a page or a component
// only uses the components and the texts its chain sees.
import { DESIGN_DIR } from './paths.mjs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { CONTENT, UI } from './serve.mjs';
import { journalErrors, readChanges, readDecisions } from './journal.mjs';
import { listShapes } from './diagrams-store.mjs';
import { ROOTS as DOCUMENT_ROOTS, listDocuments, readDocument, readEmbeds } from './documents-store.mjs';
import { chainOf, spaceOf } from '../lib/core/spaces.js';
import { LAYOUT, UI_LAYOUT, joinPath } from './core/layout.mjs';
import { checkedSpaces, deliveryProblems, developmentDocs, developmentWarnings, featureProblems, folderErrors, folderNameErrors, folderProbes, inSpaces, ownSpaces, registrationErrors, specErrors, specProbes, spaceFolderProbes, spaceProblems, themeIdOf, themeProblems } from './core/check-design.mjs';
import { OLD_LAYOUT } from './core/migration.mjs';
import { textProblems, usedKeys } from './core/check-texts.mjs';
import { componentChainErrors, componentDocPath, handWrittenMarkupWarnings, inlineStyleErrors, pageClassesOf, rawValueErrors, spaceOfComponents } from './core/check-styles.mjs';
import { diagramProblems, embedTarget, embedWarnings, wireframeProblems } from './core/check-canvases.mjs';
import { changeSectionWarnings, checkReport, journalWarnings, oldLayoutMessage, screenshotWarnings } from './core/check-upkeep.mjs';

// The rules are in core/check-*.mjs (data in, the problems out, in the order of 0.1.x); this reads the files and prints.
const errors = [];
const warnings = [];
const add = ({ errors: more = [], warnings: moreWarnings = [] }) => {
  errors.push(...more);
  warnings.push(...moreWarnings);
};
// The layout before content/ui/ (pages at the root of content/): npm run migrate moves it
if (!(await stat(UI).catch(() => null)) && (await stat(join(CONTENT, OLD_LAYOUT.pages)).catch(() => null))) {
  console.log(oldLayoutMessage(DESIGN_DIR));
  process.exit(1);
}
const config = JSON.parse(await readFile(join(CONTENT, LAYOUT.designFile), 'utf8'));
// the shared space first, then every space; a folder of the design in a space is under content/ui/<space>/
const SPACES = checkedSpaces(config);
const today = () => new Date().toISOString().slice(0, 10);
const display = (file) => relative(CONTENT, file).split(sep).join('/');

add(await spaceChecks());
for (const [kind, entries] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]]) errors.push(...(await folderChecks(kind, entries)));
errors.push(...(await registrationChecks()));
// spec.js and spec.css come from the toolkit (toolkit/spec/, served at /spec/); a space's own spec is optional
errors.push(...specErrors(SPACES, await existingOf(specProbes(SPACES))));
add(await textChecks());
add(await styleChecks());
warnings.push(...(await screenshotChecks()));
const changes = await readChanges();
warnings.push(...(await changeSectionChecks()));
warnings.push(...(await developmentChecks()));
add(await canvasChecks('wireframes'));
add(await canvasChecks('diagrams'));
warnings.push(...(await documentChecks()));
add(featureProblems(config));
errors.push(...folderNameErrors(config));
add(deliveryProblems(config));
add(await themeChecks());
await journalChecks();

const report = checkReport(warnings, errors);
report.lines.forEach((line) => console.log(line));
process.exit(report.code);

// the paths (relative to ui/) that exist among those given
async function existingOf(paths) {
  const found = await Promise.all(paths.map(async (path) => ((await exists(join(UI, path))) ? path : null)));
  return new Set(found.filter((path) => path !== null));
}

async function folderChecks(kind, entries) {
  const present = new Map();
  for (const space of SPACES) present.set(space.id, await subfolders(join(UI, space.id, kind)));
  return folderErrors({ kind, entries, spaces: SPACES, present, existing: await existingOf(folderProbes(kind, entries)) });
}

async function spaceChecks() {
  const spaceFolders = await existingOf(spaceFolderProbes(config));
  const directories = (await readdir(UI, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, parent: relative(UI, entry.parentPath).split(sep).join('/') }));
  return spaceProblems({ config, spaceFolders, directories });
}

async function registrationChecks() {
  const registries = new Map();
  for (const space of SPACES) {
    const scripts = await readFile(join(UI, space.id, UI_LAYOUT.components, 'index.js'), 'utf8').catch(() => '');
    const styles = await readFile(join(UI, space.id, UI_LAYOUT.components, 'components.css'), 'utf8').catch(() => '');
    registries.set(space.id, { scripts, styles });
  }
  return registrationErrors({ config, spaces: SPACES, registries });
}

async function textChecks() {
  const texts = new Map();
  for (const space of SPACES) {
    const own = new Map();
    for (const code of config.languages) own.set(code, await readFile(join(UI, space.id, UI_LAYOUT.i18n, `${code}.json`), 'utf8').catch(() => null));
    texts.set(space.id, own);
  }
  const sources = [];
  for (const { space, folders } of inSpaces(SPACES, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const file of await filesOf(folders, ['.html', '.js'])) sources.push({ file: display(file), space, text: await readFile(file, 'utf8') });
  }
  return textProblems({ config, spaces: SPACES, texts, used: usedKeys(sources) });
}

async function styleChecks() {
  const problems = { errors: [], warnings: [] };
  const sourcesOf = async (folders, extensions) => Promise.all((await filesOf(folders, extensions)).map(async (file) => ({ file, text: await readFile(file, 'utf8') })));
  for (const { file, text } of await sourcesOf(inSpaces(SPACES, [UI_LAYOUT.pages, UI_LAYOUT.components, UI_LAYOUT.styles]).flatMap((item) => item.folders), ['.css'])) {
    problems.errors.push(...rawValueErrors({ label: relative(CONTENT, file), text }));
  }
  for (const { file, text } of await sourcesOf(inSpaces(SPACES, [UI_LAYOUT.pages, UI_LAYOUT.components]).flatMap((item) => item.folders), ['.html'])) {
    problems.errors.push(...inlineStyleErrors({ label: relative(CONTENT, file), text }));
  }
  // a page or a component uses the components of its chain only (never those of a sibling space)
  const spaceOfComponent = spaceOfComponents(config);
  for (const { space, folders } of inSpaces(SPACES, [UI_LAYOUT.pages, UI_LAYOUT.components])) {
    for (const { file, text } of await sourcesOf(folders, ['.html', '.js'])) problems.errors.push(...componentChainErrors({ label: display(file), space, text }, spaceOfComponent));
  }
  // a page uses the components, it does not rewrite their markup
  const ids = config.components.map(({ id }) => id);
  const docs = new Map();
  for (const id of ids) docs.set(id, await readFile(join(UI, componentDocPath(config, id)), 'utf8').catch(() => ''));
  const allowed = pageClassesOf(docs);
  for (const { file, text } of await sourcesOf(inSpaces(SPACES, [UI_LAYOUT.pages]).flatMap((item) => item.folders), ['.html'])) {
    problems.warnings.push(...handWrittenMarkupWarnings({ label: relative(CONTENT, file), text }, ids, allowed));
  }
  return problems;
}

async function screenshotChecks() {
  const shotsDir = join(UI, UI_LAYOUT.screenshots);
  const hasScreenshots = (await exists(join(shotsDir, UI_LAYOUT.pages))) || (await exists(join(shotsDir, UI_LAYOUT.components)));
  const entries = [];
  if (hasScreenshots) {
    for (const [kind, list] of [[UI_LAYOUT.pages, config.pages], [UI_LAYOUT.components, config.components]]) {
      for (const entry of list) {
        const shots = await mtimes(await filesOf([join(UI_LAYOUT.screenshots, spaceOf(entry), kind, entry.id)], ['.png'], UI));
        const sources = shots.length ? await mtimes(await filesOf([join(spaceOf(entry), kind, entry.id)], ['.html', '.css', '.js', '.json'])) : [];
        entries.push({ kind, entry, shots, sources });
      }
    }
  }
  return screenshotWarnings({ designDir: DESIGN_DIR, hasScreenshots, entries });
}

async function changeSectionChecks() {
  const template = await readFile(join(UI, UI_LAYOUT.changes, UI_LAYOUT.changeTemplate), 'utf8').catch(() => '');
  const texts = new Map();
  for (const change of changes) if (change.status === 'done') texts.set(change.file, await readFile(join(UI, change.file), 'utf8'));
  return changeSectionWarnings(template, changes, texts);
}

async function developmentChecks() {
  const texts = new Map();
  for (const doc of developmentDocs(config)) texts.set(doc, await readFile(join(UI, doc), 'utf8').catch(() => null));
  return developmentWarnings(config, texts);
}

// The wireframes (ui/wireframes/<id>.json) and the architecture diagrams (architecture/diagrams/<id>.json): the files and their times
async function canvasChecks(kind) {
  const extra = { errors: [], warnings: [] };
  let shapeIds;
  if (kind === 'diagrams') {
    const shapeErrors = [];
    shapeIds = new Set((await listShapes({ errors: shapeErrors })).keys());
    extra.errors.push(...shapeErrors);
  }
  const folder = join(CONTENT, kind === 'diagrams' ? LAYOUT.diagrams : LAYOUT.wireframes);
  // every folder: an id holds its folders (mobile/onboarding)
  const files = (await readdir(folder, { recursive: true }).catch(() => [])).map((file) => file.split(sep).join('/'));
  const reads = new Map();
  const times = new Map();
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    reads.set(file, await readFile(join(folder, file), 'utf8').then((text) => ({ text }), (error) => ({ error: error.message })));
    const [json, svg] = await Promise.all([stat(join(folder, file)).catch(() => null), stat(join(folder, `${file.slice(0, -5)}.svg`)).catch(() => null)]);
    times.set(file, { json: json?.mtimeMs, svg: svg ? svg.mtimeMs : null });
  }
  const result = kind === 'diagrams' ? diagramProblems({ files, reads, times, today: today(), shapeIds }) : wireframeProblems({ files, reads, times, today: today() });
  return { errors: [...extra.errors, ...result.errors], warnings: result.warnings };
}

// The documents (documents/, architecture/docs/): every canvas they show exists
async function documentChecks() {
  const documents = [];
  for (const root of DOCUMENT_ROOTS) {
    for (const { path } of await listDocuments(root)) documents.push({ path, embeds: readEmbeds((await readDocument(path)).text) });
  }
  const targets = [...new Set(documents.flatMap(({ embeds }) => embeds.map(embedTarget)))];
  const found = await Promise.all(targets.map(async (target) => ((await exists(join(CONTENT, target))) ? target : null)));
  return embedWarnings(documents, new Set(found.filter((target) => target !== null)));
}

// A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json
async function themeChecks() {
  const baseTokens = await readFile(join(UI, UI_LAYOUT.tokensFile), 'utf8');
  const themeFilesOf = async (folder) => Promise.all((await filesOf([folder], ['.css'])).map(async (file) => ({ id: themeIdOf(file.split(sep).join('/')), text: await readFile(file, 'utf8') })));
  const themeFiles = await themeFilesOf(UI_LAYOUT.themes);
  const themeExists = new Set();
  for (const theme of config.themes ?? []) if (await exists(join(UI, UI_LAYOUT.themes, `${theme.id}.css`))) themeExists.add(theme.id);
  const levelTokens = new Map();
  const spaceThemeFiles = new Map();
  for (const space of ownSpaces(SPACES)) {
    for (const level of chainOf(space.id)) levelTokens.set(level, await readFile(join(UI, level, UI_LAYOUT.tokensFile), 'utf8').catch(() => ''));
    spaceThemeFiles.set(space.id, await themeFilesOf(joinPath(space.id, UI_LAYOUT.themes)));
  }
  return themeProblems({ config, spaces: SPACES, baseTokens, themeFiles, themeExists, levelTokens, spaceThemeFiles });
}

async function journalChecks() {
  const decisions = await readDecisions();
  errors.push(...journalErrors(changes, decisions));
  warnings.push(...journalWarnings(changes, decisions));
}

async function subfolders(path) {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function filesOf(folders, extensions, base = UI) {
  const files = [];
  for (const folder of folders) {
    const entries = await readdir(join(base, folder), { withFileTypes: true, recursive: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) files.push(join(entry.parentPath, entry.name));
    }
  }
  return files;
}

async function mtimes(files) {
  return Promise.all(files.map(async (file) => (await stat(file)).mtimeMs));
}

async function exists(path) {
  return Boolean(await stat(path).catch(() => null));
}
