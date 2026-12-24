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
import { LAYOUT, UI_LAYOUT, cleanSegments, isPrivateName, uiPath } from '../../core/layout.mjs';
import { moved, parsedJson } from '../../core/tree.mjs';
import { fillFolder, keepFolder } from '../shared/folders.mjs';
import { countFiles, exists, isNotJson, isNotUtf8, namesIn, parentOf, reachable, readDesign, readDesignToEdit, readScriptRegistry, SCRIPT_REGISTRIES, writeJson } from '../shared/files.mjs';
import { moveTexts, planTextsMove, textLanguages } from '../shared/texts.mjs';
import type { CommentsFile } from '../../core/comments.mjs';
import type { DesignConfig, Space } from '../../../lib/core/design-config.js';
import type { DesignFiles, FilesPorts } from '../ports.mjs';
import type { RelinkPagesUseCase } from '../documents/use-cases.mjs';

const DESIGN = LAYOUT.designFile;
const COMMENTS = LAYOUT.commentsFile;

/** The documents feature's use case that gives every embedded page its new reference: `plan({ rename })` gives the rewrites, `execute({ writes })` makes them. */
export type RelinkPages = Pick<RelinkPagesUseCase, 'plan' | 'execute'>;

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
  from?: string | undefined;
  /** '' for the shared space */
  to?: string | undefined;
}

/** The entry that moved; `texts` and `kept` only when it changed space. */
export type MovedEntry = { id: string; space: string; texts?: undefined; kept?: undefined } | { id: string; space: string; texts: number; kept: string[] };

/** A path of the UI design: ui/ and the parts given, the empty ones (the shared space) left out. */
const ui = uiPath;

function writeDesign(files: DesignFiles, design: DesignConfig) {
  if (design.spaces && !design.spaces.length) delete design.spaces;
  return writeJson(files, DESIGN, design);
}

// what the file holds is not checked
const readCommentsToEdit = async (files: DesignFiles): Promise<CommentsFile> => parsedJson(COMMENTS, (await files.readToEdit(COMMENTS)) ?? '{"comments":[]}');

// A page's URL and its reference in documents carry its space: they follow a renamed space or a moved page. `planFollow` refuses
// what cannot follow, before the first move, and gives the documents to rewrite; `applyFollow` reads comments.json and those
// documents again, so that what changed meanwhile is kept. A file that is not UTF-8 any more, or a comments.json that is not
// JSON any more, is then left as it is, the other writes are made, and it is refused.
async function planFollow(files: DesignFiles, relinkPages: RelinkPages, rewriteRef: (ref: string) => string) {
  await readCommentsToEdit(files);
  return relinkPages.plan({ rename: rewriteRef });
}

async function applyFollow(files: DesignFiles, relinkPages: RelinkPages, rewritePath: (path: string) => string, writes: Awaited<ReturnType<RelinkPages['plan']>>) {
  const refused: unknown[] = [];
  try {
    const comments = await readCommentsToEdit(files);
    if (rewriteCommentPages(comments, rewritePath)) await writeJson(files, COMMENTS, comments);
  } catch (error) {
    if (!isNotUtf8(error) && !isNotJson(error)) throw error;
    refused.push(error);
  }
  await relinkPages.execute({ writes });
  if (refused.length) throw refused[0];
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
    // a private file is never served, so it is not listed for the runtime to load
    const isStylesheet = (name: string) => name.endsWith('.css') && !isPrivateName(name);
    return Promise.all(all.map(async (space) => {
      // an id written by hand is cleaned as the join of 0.1.x did (`client/`, `./client`); it is given back as written
      const base = ui(cleanSegments(space.id));
      const [tokens, themes, styles, i18n, components, spec] = await Promise.all([
        exists(files, `${base}/tokens/tokens.css`),
        namesIn(files, `${base}/tokens/themes`, isStylesheet).then((names) => names.map((name) => name.slice(0, -4))),
        namesIn(files, `${base}/styles`, isStylesheet),
        textLanguages(files, cleanSegments(space.id)),
        reachable(files, SCRIPT_REGISTRIES.map((file) => `${base}/${UI_LAYOUT.components}/${file}`)).then((found) => found.length > 0),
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
    const design = await readDesignToEdit(files);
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
    const design = await readDesignToEdit(this.files);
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
    await this.#checked(source, target);
    const writes = await planFollow(files, this.relinkPages, (ref) => moved(ref, source, target));
    // read again: what changed while the documents were read is kept
    const design = await this.#checked(source, target);
    await files.makeFolder(parentOf(ui(target)));
    await files.move(ui(source), ui(target));
    const shots = ui(UI_LAYOUT.screenshots, source);
    if (await exists(files, shots)) {
      await files.makeFolder(parentOf(ui(UI_LAYOUT.screenshots, target)));
      await files.move(shots, ui(UI_LAYOUT.screenshots, target));
    }
    core.renameInDesign(design, source, target);
    await writeDesign(files, design);
    await applyFollow(files, this.relinkPages, (path) => (path.startsWith(`/${source}/`) ? `/${target}/${path.slice(source.length + 2)}` : path), writes);
    return { id: target };
  }

  // design.json, once the source is a space of it and the target is free
  async #checked(source: string, target: string) {
    const design = await readDesignToEdit(this.files);
    core.checkKnownSource(design, source);
    if (core.knownSpace(design, target) || await exists(this.files, ui(target))) throw core.spaceTakenError(target);
    return design;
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
    const design = await readDesignToEdit(files);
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
    const design = await readDesignToEdit(files);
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
// anything moves: a file that is refused leaves the design as it was. The scripts are those of index.js, else of index.ts;
// `index` is the one read and written. A space with neither takes the name of the shared space's registry, else index.js.
async function sharedRegistryName(files: DesignFiles) {
  const { name } = await readScriptRegistry((file) => files.read(ui(UI_LAYOUT.components, file)));
  return name;
}

async function readRegistry(files: DesignFiles, space: string) {
  const folder = ui(space, UI_LAYOUT.components);
  const read = (file: string) => files.readToEdit(`${folder}/${file}`);
  const [{ name: ownName, text: scripts }, styles] = await Promise.all([readScriptRegistry(read), read(UI_LAYOUT.componentsStyles)]);
  const index = scripts === null ? await sharedRegistryName(files) : ownName;
  return { folder, index, scripts, styles };
}

type Registry = Awaited<ReturnType<typeof readRegistry>>;

async function unregister(files: DesignFiles, space: string, id: string, { folder, index, scripts, styles }: Registry) {
  const [nextScripts, nextStyles] = registry.withoutComponent(scripts ?? '', styles ?? '', space, id);
  if (scripts !== null && nextScripts !== scripts) await files.write(`${folder}/${index}`, nextScripts);
  if (styles !== null && nextStyles !== styles) await files.write(`${folder}/${UI_LAYOUT.componentsStyles}`, nextStyles);
}

async function register(files: DesignFiles, space: string, id: string, { folder, index, ...found }: Registry) {
  await files.makeFolder(folder);
  const scripts = found.scripts ?? registry.startScripts(space);
  const styles = found.styles ?? registry.startStyles(space);
  const [nextScripts, nextStyles] = registry.withComponent(scripts, styles, space, id);
  if (nextScripts !== scripts) await files.write(`${folder}/${index}`, nextScripts);
  if (nextStyles !== styles) await files.write(`${folder}/${UI_LAYOUT.componentsStyles}`, nextStyles);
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
    const { target } = await this.#checked(kind, id, from, to);
    if (from === target) return { id, space: target };
    const writes = await planFollow(files, this.relinkPages, (ref) => (kind === 'pages' && ref === `${dirOf(from)}${id}` ? `${dirOf(target)}${id}` : ref));
    // read again: what changed while the documents were read is kept
    const { design, entry } = await this.#checked(kind, id, from, to);
    const destination = ui(target, kind, id);
    const registries = kind === 'components' ? { left: await readRegistry(files, from), joined: await readRegistry(files, target) } : null;
    // the texts of a page or a component are the keys that start with its id: they go with it when the old space's texts would
    // not be seen from the new one. Read and planned before the move (CR-72)
    const texts = core.textsFollowEntry(from, target) ? await planTextsMove(files, { id, from, to: target, languages: design.languages }) : null;
    await files.makeFolder(parentOf(destination));
    await files.move(ui(from, kind, id), destination);
    await fillFolder(files, ui(target));
    if (registries) {
      await unregister(files, from, id, registries.left);
      await register(files, target, id, registries.joined);
    }
    if (texts) await moveTexts(files, texts);
    const shots = ui(UI_LAYOUT.screenshots, from, kind, id);
    if (await exists(files, shots)) await files.removeFolder(shots);
    core.placeEntry(entry, target);
    await writeDesign(files, design);
    const oldPath = `/${dirOf(from)}${kind}/${id}/`;
    const newPath = `/${dirOf(target)}${kind}/${id}/`;
    await applyFollow(files, this.relinkPages, (path) => (path.startsWith(oldPath) ? newPath + path.slice(oldPath.length) : path), writes);
    return { id, space: target, texts: texts?.moved ?? 0, kept: texts?.kept ?? [] };
  }

  // design.json, the target space and the entry, once the entry is there and its new place is free
  async #checked(kind: string, id: string, from: string, to: string) {
    const design = await readDesignToEdit(this.files);
    const target = to === '' ? '' : core.checkedSpaceId(to);
    const entry = core.checkMove(design, { kind, id, from, target });
    if (from !== target) {
      if (kind === 'pages') core.checkPageFree(design, id, target);
      if (await exists(this.files, ui(target, kind, id))) throw core.moveTakenError(target, kind, id);
    }
    return { design, target, entry };
  }
}
