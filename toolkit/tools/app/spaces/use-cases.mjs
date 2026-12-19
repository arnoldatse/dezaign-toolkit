// The use cases of the spaces of the UI design (lib/core/spaces.js says what a space is): describe them, make, change, rename and
// delete one, give one its own spec, move a page or a component into another space. The rules are in core/spaces-config.mjs,
// core/space-spec.mjs and core/component-registry.mjs; the files are reached through the DesignFiles port (the UI design is in ui/).
// A page that moves or whose space is renamed is followed in comments.json here, and in the documents by the injected
// `relinkPages` use case of the documents feature (an app feature never imports another one).
import { fileMissingError } from '../../core/errors.mjs';
import { chainOf, dirOf } from '../../../lib/core/spaces.js';
import * as core from '../../core/spaces-config.mjs';
import * as registry from '../../core/component-registry.mjs';
import { specPage, SPEC_SCREENS } from '../../core/space-spec.mjs';
import { rewriteCommentPages } from '../../core/comments.mjs';
import { moved, sortedKeys } from '../../core/tree.mjs';

const DESIGN = 'design.json';
const COMMENTS = 'comments.json';
const MOVE_KINDS = Object.freeze(['pages', 'components']);

/** @typedef {import('../ports.mjs').DesignFiles} DesignFiles */
/** @typedef {import('../../core/spaces-config.mjs').Space} Space */
/**
 * The documents feature's use case that gives every embedded page its new reference.
 * @typedef {{ execute: (rename: (ref: string) => string) => Promise<void> }} RelinkPages
 */

/** A path of the UI design: ui/ and the parts given, the empty ones (the shared space) left out. */
const ui = (...parts) => ['ui', ...parts].filter((part) => part !== '').join('/');
const parentOf = (path) => path.split('/').slice(0, -1).join('/');
const exists = async (files, path) => (await files.kind(path)) !== null;


async function readDesign(files) {
  const text = await files.read(DESIGN);
  if (text === null) throw fileMissingError(DESIGN);
  return JSON.parse(text);
}

/** Writes JSON with 2 spaces and a final newline, keeping the CRLF line ends of the file it replaces. */
async function writeJson(files, path, value) {
  const text = (await files.read(path)) ?? '';
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await files.write(path, `${JSON.stringify(value, null, 2).replace(/\n/g, newline)}${newline}`);
}

function writeDesign(files, design) {
  if (design.spaces && !design.spaces.length) delete design.spaces;
  return writeJson(files, DESIGN, design);
}

/** The names in a folder that pass the test, sorted by code unit ([] when the folder is missing). */
async function namesIn(files, path, test) {
  return (await files.list(path)).map((item) => item.name).filter(test).sort();
}

/** The files under a folder, at every depth, but .gitkeep. */
async function countFiles(files, path) {
  let count = 0;
  for (const item of await files.list(path)) {
    if (item.folder) count += await countFiles(files, `${path}/${item.name}`);
    else if (item.name !== '.gitkeep') count += 1;
  }
  return count;
}

/** A page's URL and its reference in documents carry its space: they follow a renamed space or a moved page. */
async function followPaths(files, relinkPages, rewritePath, rewriteRef) {
  const comments = JSON.parse((await files.read(COMMENTS)) ?? '{"comments":[]}');
  if (rewriteCommentPages(comments, rewritePath)) await writeJson(files, COMMENTS, comments);
  await relinkPages.execute(rewriteRef);
}

/** Every space, the shared one first, with the files it has (the runtime loads them). */
export class DescribeSpacesUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  async execute() {
    const { files } = this;
    const design = await readDesign(files);
    const all = [{ id: '', title: '' }, ...(design.spaces ?? [])];
    return Promise.all(all.map(async (space) => {
      const base = ui(space.id);
      const [tokens, themes, styles, i18n, components, spec] = await Promise.all([
        exists(files, `${base}/tokens/tokens.css`),
        namesIn(files, `${base}/tokens/themes`, (name) => name.endsWith('.css')).then((names) => names.map((name) => name.slice(0, -4))),
        namesIn(files, `${base}/styles`, (name) => name.endsWith('.css')),
        namesIn(files, `${base}/i18n`, (name) => name.endsWith('.json')).then((names) => names.map((name) => name.slice(0, -5))),
        exists(files, `${base}/components/index.js`),
        exists(files, `${base}/spec/index.html`),
      ]);
      return { ...space, files: { tokens, themes, styles, i18n, components, spec } };
    }));
  }
}

/** Makes a space: its folder (with a .gitkeep when empty) and its entry in design.json, with the spaces above it when missing. */
export class CreateSpaceUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string, title?: string, platform?: string }} input @returns {Promise<{ id: string }>} */
  async execute({ id, title, platform }) {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    core.checkNewSpace(design, space);
    if (await exists(files, ui(space, 'pages')) || await exists(files, ui(space, 'components'))) throw core.spaceHoldsDesignError(space);
    if (platform !== undefined) core.checkPlatform(platform);
    core.addSpace(design, space, title, platform);
    await files.makeFolder(ui(space));
    if (!(await files.list(ui(space))).length) await files.write(ui(space, '.gitkeep'), '');
    await writeDesign(files, design);
    return { id: space };
  }
}

/** Changes the title or the platform of a space. */
export class UpdateSpaceUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string, title?: string, platform?: string }} input @returns {Promise<Space>} */
  async execute({ id, title, platform }) {
    const design = await readDesign(this.files);
    const space = core.changeSpace(design, id, { title, platform });
    await writeDesign(this.files, design);
    return space;
  }
}

/** Renames a space: its folder, its screenshots and everything that names it (design.json, comments, documents). */
export class RenameSpaceUseCase {
  /** @param {{ files: DesignFiles, relinkPages: RelinkPages }} ports */
  constructor({ files, relinkPages }) {
    this.files = files;
    this.relinkPages = relinkPages;
  }

  /** @param {{ id: string, to: string }} input the space and its new id @returns {Promise<{ id: string }>} */
  async execute({ id, to }) {
    const { files } = this;
    const [source, target] = [core.checkedSpaceId(id), core.checkedSpaceId(to)];
    if (source === target) return { id: target };
    core.checkNotInside(source, target);
    const design = await readDesign(files);
    core.checkKnownSource(design, source);
    if (core.knownSpace(design, target) || await exists(files, ui(target))) throw core.spaceTakenError(target);
    await files.makeFolder(parentOf(ui(target)));
    await files.move(ui(source), ui(target));
    const shots = ui('screenshots', source);
    if (await exists(files, shots)) {
      await files.makeFolder(parentOf(ui('screenshots', target)));
      await files.move(shots, ui('screenshots', target));
    }
    core.renameInDesign(design, source, target);
    await writeDesign(files, design);
    await followPaths(
      files,
      this.relinkPages,
      (path) => (path.startsWith(`/${source}/`) ? `/${target}/${path.slice(source.length + 2)}` : path),
      (ref) => moved(ref, source, target),
    );
    return { id: target };
  }
}

/** Deletes an empty space only (no page, component, space or file in it but .gitkeep). */
export class DeleteSpaceUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string }} input @returns {Promise<{ id: string }>} */
  async execute({ id }) {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    core.checkDelete(design, space);
    const count = await countFiles(files, ui(space));
    if (count) throw core.spaceHoldsFilesError(space, count);
    await files.remove(ui(space));
    design.spaces = design.spaces.filter((item) => item.id !== space);
    await writeDesign(files, design);
    return { id: space };
  }
}

/** The space's own spec page (spec/index.html, spec/screens.json): the generated parts of the shared spec and room for its rules. */
export class CreateSpaceSpecUseCase {
  /** @param {{ files: DesignFiles }} ports */
  constructor({ files }) {
    this.files = files;
  }

  /** @param {{ id: string }} input @returns {Promise<{ id: string }>} */
  async execute({ id }) {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    const entry = core.specSpace(design, space);
    const folder = ui(space, 'spec');
    if (await exists(files, `${folder}/index.html`)) throw core.specExistsError(space);
    await files.makeFolder(folder);
    await files.remove(ui(space, '.gitkeep'));
    await files.write(`${folder}/index.html`, specPage(space, entry.title));
    await files.write(`${folder}/screens.json`, SPEC_SCREENS);
    return { id: space };
  }
}

// -- moving a page or a component into another space
async function unregister(files, space, id) {
  const folder = ui(space, 'components');
  const [scripts, styles] = await Promise.all(['index.js', 'components.css'].map((file) => files.read(`${folder}/${file}`)));
  const [nextScripts, nextStyles] = registry.withoutComponent(scripts ?? '', styles ?? '', space, id);
  if (scripts !== null) await files.write(`${folder}/index.js`, nextScripts);
  if (styles !== null) await files.write(`${folder}/components.css`, nextStyles);
}

async function register(files, space, id) {
  const folder = ui(space, 'components');
  await files.makeFolder(folder);
  const scripts = (await files.read(`${folder}/index.js`)) ?? registry.startScripts(space);
  const styles = (await files.read(`${folder}/components.css`)) ?? registry.startStyles(space);
  const [nextScripts, nextStyles] = registry.withComponent(scripts, styles, space, id);
  if (nextScripts !== scripts) await files.write(`${folder}/index.js`, nextScripts);
  if (nextStyles !== styles) await files.write(`${folder}/components.css`, nextStyles);
}

const readTexts = async (files, path) => JSON.parse((await files.read(path)) ?? '{}');

// The texts of a page or a component are the keys that start with its id: they go with it when the old space's texts would not
// be seen from the new one. A key the new space already has keeps its value there: the old one stays where it was, never lost.
async function moveTexts(files, id, from, to, languages) {
  if (chainOf(to).includes(from)) return { moved: 0, kept: [] };
  let count = 0;
  const targets = {};
  const sources = {};
  for (const lang of languages) {
    targets[lang] = await readTexts(files, ui(to, 'i18n', `${lang}.json`));
    sources[lang] = await readTexts(files, ui(from, 'i18n', `${lang}.json`));
  }
  const { free, kept } = core.planTextMove(id, sources, targets, languages);
  for (const lang of languages) {
    const own = sources[lang];
    const keys = free.filter((key) => own[key] !== undefined);
    if (!keys.length) continue;
    const targetFile = ui(to, 'i18n', `${lang}.json`);
    const target = targets[lang];
    for (const key of keys) {
      target[key] = own[key];
      delete own[key];
    }
    count += keys.length;
    await files.makeFolder(parentOf(targetFile));
    await writeJson(files, targetFile, sortedKeys(target));
    await writeJson(files, ui(from, 'i18n', `${lang}.json`), sortedKeys(own));
  }
  return { moved: count, kept };
}

/**
 * Moves a page or a component into another space: its folder, its registration (a component), its texts (when the old space is
 * not above the new one; a key the new space has already is kept there: `kept`), its screenshots (deleted) and its comments.
 */
export class MoveSpaceEntryUseCase {
  /** @param {{ files: DesignFiles, relinkPages: RelinkPages }} ports */
  constructor({ files, relinkPages }) {
    this.files = files;
    this.relinkPages = relinkPages;
  }

  /**
   * @param {{ kind: string, id: string, from?: string, to?: string }} input `from` and `to` are '' for the shared space
   * @returns {Promise<{ id: string, space: string, texts?: number, kept?: string[] }>}
   */
  async execute({ kind, id, from = '', to = '' }) {
    const { files } = this;
    if (!MOVE_KINDS.includes(kind)) throw core.moveKindError(kind);
    const design = await readDesign(files);
    const target = to === '' ? '' : core.checkedSpaceId(to);
    const entry = core.checkMove(design, { kind, id, from, target });
    if (from === target) return { id, space: target };
    if (kind === 'pages') core.checkPageFree(design, id, target);
    const destination = ui(target, kind, id);
    if (await exists(files, destination)) throw core.moveTakenError(target, kind, id);
    await files.makeFolder(parentOf(destination));
    await files.move(ui(from, kind, id), destination);
    await files.remove(ui(target, '.gitkeep'));
    if (kind === 'components') {
      await unregister(files, from, id);
      await register(files, target, id);
    }
    const { moved: texts, kept } = await moveTexts(files, id, from, target, design.languages);
    const shots = ui('screenshots', from, kind, id);
    if (await exists(files, shots)) await files.remove(shots);
    core.placeEntry(entry, target);
    await writeDesign(files, design);
    const oldPath = `/${dirOf(from)}${kind}/${id}/`;
    const newPath = `/${dirOf(target)}${kind}/${id}/`;
    await followPaths(
      files,
      this.relinkPages,
      (path) => (path.startsWith(oldPath) ? newPath + path.slice(oldPath.length) : path),
      (ref) => (kind === 'pages' && ref === `${dirOf(from)}${id}` ? `${dirOf(target)}${id}` : ref),
    );
    return { id, space: target, texts, kept };
  }
}
