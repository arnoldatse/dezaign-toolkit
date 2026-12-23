// The use cases of the spaces of the UI design (lib/core/spaces.ts says what a space is): describe them, make, change, rename and
// delete one, give one its own spec, move a page or a component into another space. The rules are in core/spaces-config.mts,
// core/space-spec.mts and core/component-registry.mts; the files are reached through the DesignFiles port (the UI design is in ui/).
// A page that moves or whose space is renamed is followed in comments.json here, and in the documents by the injected
// `relinkPages` use case of the documents feature (an app feature never imports another one).
import { dirOf } from '../../../lib/core/spaces.js';
import * as core from '../../core/spaces-config.mjs';
import * as registry from '../../core/component-registry.mjs';
import { specPage, SPEC_SCREENS } from '../../core/space-spec.mjs';
import { rewriteCommentPages } from '../../core/comments.mjs';
import { LAYOUT, UI_LAYOUT, cleanSegments, uiPath } from '../../core/layout.mjs';
import { moved, sortedKeys } from '../../core/tree.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { countFiles, exists, parentOf, readDesign, writeJson } from '../shared/files.mjs';
import type { CommentsFile } from '../../core/comments.mjs';
import type { Dictionary } from '../../core/tree.mjs';
import type { DesignConfig, Space } from '../../../lib/core/design-config.js';
import type { DesignFiles, FilesPorts } from '../ports.mjs';
import type { RelinkPagesUseCase } from '../documents/use-cases.mjs';

const DESIGN = LAYOUT.designFile;
const COMMENTS = LAYOUT.commentsFile;

/** The documents feature's use case that gives every embedded page its new reference (its own `execute({ rename })`). */
export type RelinkPages = Pick<RelinkPagesUseCase, 'execute'>;

export interface RelinkPorts extends FilesPorts {
  relinkPages: RelinkPages;
}

/** The files a space has (the runtime loads them). */
export interface SpaceFiles {
  tokens: boolean;
  themes: string[];
  styles: string[];
  i18n: string[];
  components: boolean;
  spec: boolean;
}

export type DescribedSpace = Space & { files: SpaceFiles };

/** A space by its id: what a use case is asked, and what one that removes or writes answers. */
export interface SpaceId {
  id: string;
}

export interface SpaceChangeInput {
  id: string;
  title?: unknown;
  platform?: string;
}

export interface RenameSpaceInput {
  id: string;
  /** its new id */
  to: string;
}

export interface MoveEntryInput {
  kind: string;
  id: string;
  /** '' for the shared space */
  from?: string;
  /** '' for the shared space */
  to?: string;
}

/** How many texts moved, and the keys that stayed. */
export interface TextMove {
  moved: number;
  kept: string[];
}

/** The entry that moved; `texts` and `kept` only when it changed space. */
export type MovedEntry = { id: string; space: string; texts?: undefined; kept?: undefined } | { id: string; space: string; texts: number; kept: string[] };

/** A path of the UI design: ui/ and the parts given, the empty ones (the shared space) left out. */
const ui = uiPath;

function writeDesign(files: DesignFiles, design: DesignConfig) {
  if (design.spaces && !design.spaces.length) delete design.spaces;
  return writeJson(files, DESIGN, design);
}

/** The names in a folder that pass the test, sorted by code unit ([] when the folder is missing). */
async function namesIn(files: DesignFiles, path: string, test: (name: string) => boolean) {
  return (await files.list(path)).map((item) => item.name).filter(test).sort();
}

/** A page's URL and its reference in documents carry its space: they follow a renamed space or a moved page. */
async function followPaths(files: DesignFiles, relinkPages: RelinkPages, rewritePath: (path: string) => string, rewriteRef: (ref: string) => string) {
  // what the file holds is not checked
  const comments: CommentsFile = JSON.parse((await files.read(COMMENTS)) ?? '{"comments":[]}');
  if (rewriteCommentPages(comments, rewritePath)) await writeJson(files, COMMENTS, comments);
  await relinkPages.execute({ rename: rewriteRef });
}

/** Every space, the shared one first, with the files it has (the runtime loads them). */
export class DescribeSpacesUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute(): Promise<DescribedSpace[]> {
    const { files } = this;
    const design = await readDesign(files);
    const all = [{ id: '', title: '' }, ...(design.spaces ?? [])];
    return Promise.all(all.map(async (space) => {
      // an id written by hand is cleaned as the join of 0.1.x did (`client/`, `./client`); it is given back as written
      const base = ui(cleanSegments(space.id));
      const [tokens, themes, styles, i18n, components, spec] = await Promise.all([
        exists(files, `${base}/tokens/tokens.css`),
        namesIn(files, `${base}/tokens/themes`, (name) => name.endsWith('.css')).then((names) => names.map((name) => name.slice(0, -4))),
        namesIn(files, `${base}/styles`, (name) => name.endsWith('.css')),
        namesIn(files, `${base}/i18n`, (name) => name.endsWith('.json')).then((names) => names.map((name) => name.slice(0, -5))),
        exists(files, `${base}/${UI_LAYOUT.components}/${UI_LAYOUT.componentsIndex}`),
        exists(files, `${base}/${UI_LAYOUT.spec}/${UI_LAYOUT.indexPage}`),
      ]);
      return { ...space, files: { tokens, themes, styles, i18n, components, spec } };
    }));
  }
}

/** Makes a space: its folder (with a .gitkeep when empty) and its entry in design.json, with the spaces above it when missing. */
export class CreateSpaceUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id, title, platform }: SpaceChangeInput): Promise<SpaceId> {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    core.checkNewSpace(design, space);
    if (await exists(files, ui(space, UI_LAYOUT.pages)) || await exists(files, ui(space, UI_LAYOUT.components))) throw core.spaceHoldsDesignError(space);
    if (platform !== undefined) core.checkPlatform(platform);
    core.addSpace(design, space, title, platform);
    await files.makeFolder(ui(space));
    await keepFolder(files, ui(space));
    await writeDesign(files, design);
    return { id: space };
  }
}

/** Changes the title or the platform of a space. */
export class UpdateSpaceUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id, title, platform }: SpaceChangeInput): Promise<Space> {
    const design = await readDesign(this.files);
    const space = core.changeSpace(design, id, { title, platform });
    await writeDesign(this.files, design);
    return space;
  }
}

/** Renames a space: its folder, its screenshots and everything that names it (design.json, comments, documents). */
export class RenameSpaceUseCase {
  readonly files: DesignFiles;
  readonly relinkPages: RelinkPages;

  constructor({ files, relinkPages }: RelinkPorts) {
    this.files = files;
    this.relinkPages = relinkPages;
  }

  async execute({ id, to }: RenameSpaceInput): Promise<SpaceId> {
    const { files } = this;
    const [source, target] = [core.checkedSpaceId(id), core.checkedSpaceId(to)];
    if (source === target) return { id: target };
    core.checkNotInside(source, target);
    const design = await readDesign(files);
    core.checkKnownSource(design, source);
    if (core.knownSpace(design, target) || await exists(files, ui(target))) throw core.spaceTakenError(target);
    await files.makeFolder(parentOf(ui(target)));
    await files.move(ui(source), ui(target));
    const shots = ui(UI_LAYOUT.screenshots, source);
    if (await exists(files, shots)) {
      await files.makeFolder(parentOf(ui(UI_LAYOUT.screenshots, target)));
      await files.move(shots, ui(UI_LAYOUT.screenshots, target));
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
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: SpaceId): Promise<SpaceId> {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    core.checkDelete(design, space);
    const count = await countFiles(files, ui(space));
    if (count) throw core.spaceHoldsFilesError(space, count);
    await files.removeFolder(ui(space));
    // `!`: checkDelete passed, so the space is listed
    design.spaces = design.spaces!.filter((item) => item.id !== space);
    await writeDesign(files, design);
    return { id: space };
  }
}

/** The space's own spec page (spec/index.html, spec/screens.json): the generated parts of the shared spec and room for its rules. */
export class CreateSpaceSpecUseCase {
  readonly files: DesignFiles;

  constructor({ files }: FilesPorts) {
    this.files = files;
  }

  async execute({ id }: SpaceId): Promise<SpaceId> {
    const { files } = this;
    const space = core.checkedSpaceId(id);
    const design = await readDesign(files);
    const entry = core.specSpace(design, space);
    const folder = ui(space, UI_LAYOUT.spec);
    if (await exists(files, `${folder}/${UI_LAYOUT.indexPage}`)) throw core.specExistsError(space);
    await files.makeFolder(folder);
    await fillFolder(files, ui(space));
    await files.write(`${folder}/${UI_LAYOUT.indexPage}`, specPage(space, entry.title));
    await files.write(`${folder}/${UI_LAYOUT.screensFile}`, SPEC_SCREENS);
    return { id: space };
  }
}

// -- moving a page or a component into another space
// The two registry files of a space (null when missing). A move rewrites them, so they are read with `readToEdit`, and before
// anything moves: a file that is refused leaves the design as it was.
async function readRegistry(files: DesignFiles, space: string) {
  const folder = ui(space, UI_LAYOUT.components);
  const [scripts, styles] = await Promise.all([UI_LAYOUT.componentsIndex, UI_LAYOUT.componentsStyles].map((file) => files.readToEdit(`${folder}/${file}`)));
  // `!`: one text or null per file asked
  return { folder, scripts: scripts!, styles: styles! };
}

type Registry = Awaited<ReturnType<typeof readRegistry>>;

async function unregister(files: DesignFiles, space: string, id: string, { folder, scripts, styles }: Registry) {
  const [nextScripts, nextStyles] = registry.withoutComponent(scripts ?? '', styles ?? '', space, id);
  if (scripts !== null && nextScripts !== scripts) await files.write(`${folder}/${UI_LAYOUT.componentsIndex}`, nextScripts);
  if (styles !== null && nextStyles !== styles) await files.write(`${folder}/${UI_LAYOUT.componentsStyles}`, nextStyles);
}

async function register(files: DesignFiles, space: string, id: string, { folder, ...found }: Registry) {
  await files.makeFolder(folder);
  const scripts = found.scripts ?? registry.startScripts(space);
  const styles = found.styles ?? registry.startStyles(space);
  const [nextScripts, nextStyles] = registry.withComponent(scripts, styles, space, id);
  if (nextScripts !== scripts) await files.write(`${folder}/${UI_LAYOUT.componentsIndex}`, nextScripts);
  if (nextStyles !== styles) await files.write(`${folder}/${UI_LAYOUT.componentsStyles}`, nextStyles);
}

const readTexts = async (files: DesignFiles, path: string): Promise<Dictionary> => JSON.parse((await files.read(path)) ?? '{}');

// The texts of a page or a component are the keys that start with its id: they go with it when the old space's texts would not
// be seen from the new one. A key the new space already has keeps its value there: the old one stays where it was, never lost.
async function moveTexts(files: DesignFiles, id: string, from: string, to: string, languages: string[]): Promise<TextMove> {
  if (!core.textsFollowEntry(from, to)) return { moved: 0, kept: [] };
  let count = 0;
  const targets: Record<string, Dictionary> = {};
  const sources: Record<string, Dictionary> = {};
  for (const lang of languages) {
    targets[lang] = await readTexts(files, ui(to, UI_LAYOUT.i18n, `${lang}.json`));
    sources[lang] = await readTexts(files, ui(from, UI_LAYOUT.i18n, `${lang}.json`));
  }
  const { free, kept } = core.planTextMove(id, sources, targets, languages);
  for (const lang of languages) {
    // `!`: the texts of every language were read above
    const own = sources[lang]!;
    const keys = free.filter((key) => own[key] !== undefined);
    if (!keys.length) continue;
    const targetFile = ui(to, UI_LAYOUT.i18n, `${lang}.json`);
    const target = targets[lang]!;
    for (const key of keys) {
      target[key] = own[key]!;
      delete own[key];
    }
    count += keys.length;
    await files.makeFolder(parentOf(targetFile));
    await writeJson(files, targetFile, sortedKeys(target));
    await writeJson(files, ui(from, UI_LAYOUT.i18n, `${lang}.json`), sortedKeys(own));
  }
  return { moved: count, kept };
}

/**
 * Moves a page or a component into another space: its folder, its registration (a component), its texts (when the old space is
 * not above the new one; a key the new space has already is kept there: `kept`), its screenshots (deleted) and its comments.
 */
export class MoveSpaceEntryUseCase {
  readonly files: DesignFiles;
  readonly relinkPages: RelinkPages;

  constructor({ files, relinkPages }: RelinkPorts) {
    this.files = files;
    this.relinkPages = relinkPages;
  }

  async execute({ kind, id, from = '', to = '' }: MoveEntryInput): Promise<MovedEntry> {
    const { files } = this;
    core.checkMoveKind(kind);
    const design = await readDesign(files);
    const target = to === '' ? '' : core.checkedSpaceId(to);
    const entry = core.checkMove(design, { kind, id, from, target });
    if (from === target) return { id, space: target };
    if (kind === 'pages') core.checkPageFree(design, id, target);
    const destination = ui(target, kind, id);
    if (await exists(files, destination)) throw core.moveTakenError(target, kind, id);
    const registries = kind === 'components' ? { left: await readRegistry(files, from), joined: await readRegistry(files, target) } : null;
    await files.makeFolder(parentOf(destination));
    await files.move(ui(from, kind, id), destination);
    await fillFolder(files, ui(target));
    if (registries) {
      await unregister(files, from, id, registries.left);
      await register(files, target, id, registries.joined);
    }
    const { moved: texts, kept } = await moveTexts(files, id, from, target, design.languages);
    const shots = ui(UI_LAYOUT.screenshots, from, kind, id);
    if (await exists(files, shots)) await files.removeFolder(shots);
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
