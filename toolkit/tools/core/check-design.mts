// Pure rules of `npm run check`, first part: the structure of design.json and the files it promises (spaces, pages and
// components, their registration, the spec page, the delivery, the folders, the features, the themes, the sections of the
// development documents). Every function takes data already read and returns the problems as texts (the wording and the order
// of 0.1.x); check.mts reads the files and prints. A function that needs to know whether a file exists is given the set of the
// paths that do (its `...Probes` function lists the paths to look at). No I/O.
import { BASE_THEME } from '../../lib/core/page-state.js';
import { RESERVED, chainOf, checkSpaceId, dirOf, parentOf, spaceOf } from '../../lib/core/spaces.js';
import { DELIVERY_PARTS, FEATURE_PARTS, FOLDER_PARTS, UI_LAYOUT, cleanSegments, isReadablePath, joinPath } from './layout.mjs';
import { FOLDER } from './folders.mjs';
import { PLATFORMS } from './spaces-config.mjs';
import { hiddenSources } from './scripts.mjs';
import { SIGN_IN_ADVICE, heldInDesign, hidesCredential, shownName } from './delivery.mjs';
import type { FolderPart } from './layout.mjs';
import type { DesignConfig, DesignEntry, RawDesign, Space } from '../../lib/core/design-config.js';

const { pages: PAGES, components: COMPONENTS, spec: SPEC, themes: THEMES, screensFile: SCREENS, indexPage: INDEX_PAGE, componentsIndex: COMPONENTS_INDEX, componentsIndexTyped: COMPONENTS_INDEX_TYPED, componentsStyles: COMPONENTS_STYLES } = UI_LAYOUT;

// The functions take design.json not checked: what they read without looking for it (the pages, the components, the languages)
// is typed as there, and a design without it stops the check, as in 0.1.x. The content of the entries is not checked either:
// the rules below are what checks it.

export interface Problems {
  errors: string[];
  warnings: string[];
}
/** A space the check looks at; '' is the shared one. */
export interface SpaceRef {
  id: string;
}

/** The shared space first (id ''), then every space of design.json "spaces". */
export const checkedSpaces = (config: Pick<RawDesign, 'spaces'>): SpaceRef[] => [{ id: '' }, ...(config.spaces ?? []).filter((space) => typeof space?.id === 'string')];

/** The spaces of design.json: `checkedSpaces` without the shared one (the first). */
export const ownSpaces = (spaces: SpaceRef[]) => spaces.slice(1);

/** The folders of each space (`spaces` from checkedSpaces): [{ space, folders: ['<space>/pages', …] }]. */
export const inSpaces = (spaces: SpaceRef[], folders: string[]) => spaces.map((space) => ({ space: space.id, folders: folders.map((folder) => joinPath(space.id, folder)) }));

/** The files a page or a component folder must hold. */
export const requiredFiles = (kind: FolderPart, id: string) => (kind === PAGES ? [INDEX_PAGE, 'page.md', SCREENS] : [`${id}.js`, `${id}.css`, `${id}.md`, 'demo.html', SCREENS]);

// the files any of which stands for a required file: a component's script is in JavaScript or in TypeScript
const standingFor = (kind: FolderPart, id: string, file: string) => (kind === COMPONENTS && file === `${id}.js` ? [file, `${id}.ts`] : [file]);

/** The paths (relative to ui/) of the required files of every declared page or component, for `folderErrors`. */
export const folderProbes = (kind: FolderPart, entries: DesignEntry[]) =>
  entries.flatMap((entry) => requiredFiles(kind, entry.id).flatMap((file) => standingFor(kind, entry.id, file)).map((file) => joinPath(spaceOf(entry), kind, entry.id, file)));

export interface FolderInput {
  kind: FolderPart;
  entries: DesignEntry[];
  spaces: SpaceRef[];
  /** the subfolders of ui/<space>/<kind>/ by space */
  present: ReadonlyMap<string, string[]>;
  /** the paths of `folderProbes` that exist */
  existing: ReadonlySet<string>;
}

/**
 * The pages or the components: each folder declared in design.json is there with its files, each folder there is declared, an id
 * is not declared twice, a status is known. Returns errors.
 */
export function folderErrors({ kind, entries, spaces, present, existing }: FolderInput) {
  const errors: string[] = [];
  for (const space of spaces) {
    const dir = dirOf(space.id);
    const declared = new Set(entries.filter((entry) => spaceOf(entry) === space.id).map((entry) => entry.id));
    const found = new Set(present.get(space.id) ?? []);
    for (const id of declared) {
      if (!found.has(id)) errors.push(`${dir}${kind}/${id}: declared in design.json, folder missing`);
      for (const file of requiredFiles(kind, id)) {
        const there = standingFor(kind, id, file).some((name) => existing.has(joinPath(space.id, kind, id, name)));
        if (found.has(id) && !there) errors.push(`${dir}${kind}/${id}/${file}: missing`);
      }
    }
    for (const id of found) if (!declared.has(id)) errors.push(`${dir}${kind}/${id}: folder not declared in design.json${space.id ? ` (with "space": "${space.id}")` : ''}`);
  }
  // a component's id is its element name (ds-<id>) in every page: one in the whole design; a page's id, one per space
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = kind === COMPONENTS ? entry.id : `${spaceOf(entry)}/${entry.id}`;
    if (seen.has(key)) errors.push(`design.json: ${kind === COMPONENTS ? `the component ${entry.id} is declared twice (an id is unique in the whole design)` : `the page ${entry.id} is declared twice in ${spaceOf(entry) || 'the shared space'}`}`);
    seen.add(key);
  }
  for (const entry of entries) {
    if (!(['draft', 'review', 'validated'] satisfies DesignEntry['status'][]).includes(entry.status)) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: status must be draft, review or validated`);
    if (entry.status === 'validated' && !entry.validatedOn) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: validated without validatedOn`);
  }
  return errors;
}

/** The folders of ui/ the check looks at to know whether a space folder is there (the string ids of design.json "spaces"). */
export const spaceFolderProbes = (config: Pick<RawDesign, 'spaces'>) => (config.spaces ?? []).map((space) => space?.id).filter((id) => typeof id === 'string');

export interface SpaceInput {
  config: Pick<DesignConfig, 'spaces' | 'pages' | 'components'>;
  /** the ids of `spaceFolderProbes` whose folder exists */
  spaceFolders: ReadonlySet<string>;
  /** every folder under ui/: its name and the path of its parent relative to ui/, with `/` */
  directories: { name: string; parent: string }[];
}

/**
 * design.json "spaces": valid ids, each with the spaces above it, a title; every space a page or a component names is one; a
 * folder of ui/ that holds pages or components is a declared space.
 */
export function spaceProblems({ config, spaceFolders, directories }: SpaceInput): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ids = new Set(['']);
  for (const space of config.spaces ?? []) {
    try {
      checkSpaceId(space?.id);
    } catch (error) {
      // `as`: checkSpaceId throws Errors
      errors.push(`design.json: space ${space?.id}: ${(error as Error).message}`);
      continue;
    }
    if (ids.has(space.id)) errors.push(`design.json: the space ${space.id} is declared twice`);
    ids.add(space.id);
    if (typeof space.title !== 'string' || !space.title.trim()) errors.push(`design.json: the space ${space.id} needs a "title"`);
    if (space.platform !== undefined && !PLATFORMS.includes(space.platform)) errors.push(`design.json: the "platform" of the space ${space.id} is ${PLATFORMS.slice(0, -1).join(', ')} or ${PLATFORMS.at(-1)}`);
    if (!spaceFolders.has(space.id)) warnings.push(`${space.id}/: declared in design.json "spaces", folder missing`);
  }
  for (const space of config.spaces ?? []) {
    const parent = parentOf(space?.id ?? '');
    if (parent && !ids.has(parent)) errors.push(`design.json: the space ${space.id} needs the space ${parent} above it in "spaces"`);
  }
  for (const entry of [...config.pages, ...config.components]) {
    if (entry.space !== undefined && !ids.has(entry.space)) errors.push(`design.json: ${entry.id} is in the space ${entry.space}, not declared in "spaces"`);
  }
  for (const { name, parent } of directories) {
    // `as`: widened to ask about any text
    if (!(FOLDER_PARTS as readonly string[]).includes(name)) continue;
    if (!parent || parent.split('/').some((part) => RESERVED.has(part))) continue;
    if (!ids.has(parent)) errors.push(`${parent}/${name}: in a folder that is not a space of design.json "spaces"`);
  }
  return { errors, warnings };
}

export interface RegistrationInput {
  config: Pick<DesignConfig, 'components'>;
  spaces: SpaceRef[];
  /** the two texts by space ('' when a file is not there); `typedScripts`: the scripts are those of index.ts, not of index.js */
  registries: ReadonlyMap<string, { scripts: string; styles: string; typedScripts?: boolean }>;
}

/**
 * Every component is imported by the index and the stylesheet of its space. Returns errors.
 */
export function registrationErrors({ config, spaces, registries }: RegistrationInput) {
  const errors: string[] = [];
  for (const space of spaces) {
    const own = config.components.filter((component) => spaceOf(component) === space.id);
    if (!own.length) continue;
    const dir = dirOf(space.id);
    const { scripts, styles, typedScripts } = registries.get(space.id) ?? { scripts: '', styles: '' };
    const index = typedScripts ? COMPONENTS_INDEX_TYPED : COMPONENTS_INDEX;
    for (const { id } of own) {
      if (!scripts.includes(`./${id}/${id}.js`)) errors.push(`${dir}components/${index}: ${id} not imported`);
      if (!styles.includes(`/${dir}components/${id}/${id}.css`)) errors.push(`${dir}components/${COMPONENTS_STYLES}: ${id} not imported`);
    }
  }
  return errors;
}

/**
 * A script that is there in JavaScript and in TypeScript: the .js is served, the .ts beside it never is. Returns warnings.
 * @param files the files of the design's scripts, as the warnings show them
 */
export function shadowedScriptWarnings(files: readonly string[]) {
  return [...hiddenSources(files)].map((source) => `${source.slice(0, -'.ts'.length)}.js: served instead of ${source} (delete one of the two)`);
}

/** The paths (relative to ui/) whose existence `specErrors` needs. */
export const specProbes = (spaces: SpaceRef[]) => [`${SPEC}/${INDEX_PAGE}`, `${SPEC}/${SCREENS}`, ...ownSpaces(spaces).flatMap((space) => [`${space.id}/${SPEC}`, `${space.id}/${SPEC}/${SCREENS}`])];

/**
 * The spec page (the shared one is required); a space's own spec is optional, but has its screens.json. Returns errors.
 * @param existing the paths of `specProbes` that exist
 */
export function specErrors(spaces: SpaceRef[], existing: ReadonlySet<string>) {
  const errors: string[] = [];
  for (const file of [INDEX_PAGE, SCREENS]) {
    if (!existing.has(`${SPEC}/${file}`)) errors.push(`${SPEC}/${file}: missing (the design specification page)`);
  }
  for (const space of ownSpaces(spaces)) {
    if (existing.has(`${space.id}/${SPEC}`) && !existing.has(`${space.id}/${SPEC}/${SCREENS}`)) errors.push(`${space.id}/${SPEC}/${SCREENS}: missing`);
  }
  return errors;
}

const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/g;
/** A text as one line can show it: each control character written as its \\u code. */
export const printable = (text: string) => text.replace(CONTROL_CHARACTER, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
// a value that is not a list names nothing (the other rules say what is wrong with it)
const listOf = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/** The names of design.json that become parts of paths and that the toolkit would refuse, or cannot show. Returns errors. */
export function unsafeNameErrors(config: Pick<RawDesign, 'pages' | 'components' | 'languages' | 'themes' | 'viewports'>) {
  const named: [what: string, values: unknown[]][] = [
    ['page id', listOf(config.pages).map((page) => page?.id)],
    ['component id', listOf(config.components).map((component) => component?.id)],
    ['language', listOf(config.languages)],
    ['theme id', listOf(config.themes).map((theme) => theme?.id)],
    ['viewport name', Object.keys(config.viewports ?? {})],
  ];
  const errors: string[] = [];
  for (const [what, values] of named) {
    for (const value of values) {
      // a missing or non-text name is another rule's matter
      if (typeof value !== 'string') continue;
      const shown = printable(value);
      const hasControlCharacter = shown !== value;
      if (!hasControlCharacter && isReadablePath(cleanSegments(value))) continue;
      errors.push(`design.json: "${shown}" is not a name that can be used in a path (${what})`);
    }
  }
  return errors;
}

/**
 * design.json "delivery" (npm run deliver): where the design goes in the developers' repository; and the credentials written
 * anywhere in design.json, which is sent whole. `config`: all of it; `text`: the file it was parsed from.
 */
export function deliveryProblems(config: Pick<RawDesign, 'delivery'>, text = ''): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  const delivery = config.delivery;
  if (delivery !== undefined) deliverySettingProblems(delivery, { errors, warnings });
  // warnings, not errors: the other parts can still be delivered; the address is never shown, nor one written as a key
  const { passwords, names } = heldInDesign(config);
  for (const key of passwords) warnings.push(`design.json: "${printable(key)}" holds a password or token: the deliver command refuses the ui part, which sends this file. ${SIGN_IN_ADVICE}. If this file was ever committed or delivered with it, revoke it: git's history still holds it.`);
  for (const key of names) warnings.push(`design.json: "${printable(key)}" holds a user name that may be a password or token: the deliver command refuses the ui part, which sends this file. ${SIGN_IN_ADVICE}. If it is a password or token and this file was ever committed or delivered with it, revoke it: git's history still holds it.`);
  if (hidesCredential(text, config)) warnings.push(`design.json: a key is written twice, and a value that is not read holds a password, a token or a user name that may be one: the deliver command refuses the ui part, which sends this file. Write each key once. ${SIGN_IN_ADVICE}. If this file was ever committed or delivered with it, revoke it: git's history still holds it.`);
  return { errors, warnings };
}

function deliverySettingProblems(delivery: RawDesign['delivery'], { errors, warnings }: Problems) {
  if (typeof delivery?.repository !== 'string' || !delivery.repository.trim()) errors.push('design.json: "delivery.repository" is the developers\' repository (a git URL or a local path)');
  for (const name of ['base', 'folder'] as const) if (delivery?.[name] !== undefined && typeof delivery[name] !== 'string') errors.push(`design.json: "delivery.${name}" is a text`);
  // `as`: widened to ask about any text
  for (const part of Object.keys(delivery?.paths ?? {})) if (!(DELIVERY_PARTS as readonly string[]).includes(part)) warnings.push(`design.json: "delivery.paths" has an unknown part ${shownName(part)}`);
}

/**
 * design.json "folder" of a page or a component (how the toolkit groups them: mobile/onboarding; the files stay flat) and
 * "folders" (the empty folders of the pages and of the components, kept until deleted; the shared space's at the root of
 * design.json, a space's in its entry of "spaces"). Returns errors.
 */
export function folderNameErrors(config: Pick<DesignConfig, 'pages' | 'components' | 'spaces' | 'folders'>) {
  const errors: string[] = [];
  for (const entry of [...config.pages, ...config.components]) {
    if (entry.folder !== undefined && (typeof entry.folder !== 'string' || !FOLDER.test(entry.folder))) {
      errors.push(`design.json: "folder" of ${entry.id} is kebab-case folders (mobile/onboarding)`);
    }
  }
  for (const holder of [config, ...(config.spaces ?? [])]) {
    // `as`: every holder but the design is a space
    const where = holder === config ? 'design.json: "folders"' : `design.json: "folders" of the space ${(holder as Space).id}`;
    if (holder.folders === undefined) continue;
    if (typeof holder.folders !== 'object' || Array.isArray(holder.folders)) {
      errors.push(`${where} is { "pages": [...], "components": [...] }`);
      continue;
    }
    // `as`: what a hand-written design.json lists is not checked yet
    for (const [name, list] of Object.entries(holder.folders) as [string, unknown][]) {
      // `as`: widened to ask about any text
      if (!(FOLDER_PARTS as readonly string[]).includes(name)) errors.push(`${where}: ${name} is not a part with folders (pages, components)`);
      else if (!Array.isArray(list) || list.some((folder: unknown) => typeof folder !== 'string' || !FOLDER.test(folder))) errors.push(`${where}: ${name} is a list of kebab-case folders (mobile/onboarding)`);
    }
  }
  return errors;
}

/** design.json "features": which parts of the toolkit the project uses (each true or false; absent means used). */
export function featureProblems(config: Pick<RawDesign, 'features'>): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (config.features === undefined) return { errors, warnings };
  if (typeof config.features !== 'object' || Array.isArray(config.features)) {
    errors.push('design.json: "features" is an object such as { "architecture": false }');
    return { errors, warnings };
  }
  for (const [name, value] of Object.entries(config.features)) {
    // `as`: widened to ask about any text
    if (!(FEATURE_PARTS as readonly string[]).includes(name)) warnings.push(`design.json: "features" has an unknown part ${name} (${FEATURE_PARTS.join(', ')})`);
    else if (typeof value !== 'boolean') errors.push(`design.json: "features.${name}" must be true or false`);
  }
  return { errors, warnings };
}

/** The development documents of the design (page.md of each page, <id>.md of each component), relative to ui/. */
export const developmentDocs = (config: Pick<DesignConfig, 'pages' | 'components'>) => [
  ...config.pages.map((page) => joinPath(spaceOf(page), PAGES, page.id, 'page.md')),
  ...config.components.map((component) => joinPath(spaceOf(component), COMPONENTS, component.id, `${component.id}.md`)),
];

/**
 * page.md and the component .md files explain the design to the development session, in its technology (design.json "target").
 * Returns warnings.
 * @param texts the text of each document of `developmentDocs` (null when it is not there)
 */
export function developmentWarnings(config: Pick<DesignConfig, 'pages' | 'components' | 'target'>, texts: ReadonlyMap<string, string | null>) {
  const warnings: string[] = [];
  if (!config.target?.frontend) warnings.push('design.json: no "target" (how the application\'s front end is built; see references/structure.md)');
  for (const doc of developmentDocs(config)) {
    const text = texts.get(doc) ?? null;
    if (text === null) continue;
    const missing = ['How the design builds it', 'Implementing it'].filter((heading) => !new RegExp(`^## ${heading}`, 'm').test(text));
    if (missing.length) warnings.push(`${doc}: sections missing (${missing.join(', ')})`);
  }
  return warnings;
}

/** The names of the custom properties a stylesheet declares. */
// `!`: the group of the pattern is always there
export const tokensOf = (css: string) => [...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]!);

/** The id of a theme from the path of its file (`tokens/themes/<id>.css`, written with `/`). */
// `!`: split always gives at least one part
export const themeIdOf = (file: string) => file.split('/').pop()!.replace(/\.css$/, '');

/** A theme stylesheet: the id of its theme and its text. */
export interface ThemeFile {
  id: string;
  text: string;
}

export interface ThemeInput {
  config: Pick<RawDesign, 'themes' | 'theme'>;
  spaces: SpaceRef[];
  /** tokens/tokens.css; null when there is none: the tokens of the themes are then not compared */
  baseTokens: string | null;
  /** the .css files of tokens/themes/ */
  themeFiles: ThemeFile[];
  /** the listed themes that have their file */
  themeExists: ReadonlySet<string>;
  /** the tokens.css of each level of the chains ('' when there is none) */
  levelTokens: ReadonlyMap<string, string>;
  /** the theme files of each space (not the shared one) */
  spaceThemeFiles: ReadonlyMap<string, ThemeFile[]>;
}

/**
 * A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json; a
 * space's theme files give its own values in a listed theme, to the tokens of its chain.
 */
export function themeProblems({ config, spaces, baseTokens, themeFiles, themeExists, levelTokens, spaceThemeFiles }: ThemeInput): Problems {
  const errors: string[] = [];
  const warnings: string[] = [];
  const compared = baseTokens !== null;
  const base = new Set(tokensOf(baseTokens ?? ''));
  const listed = new Set((config.themes ?? []).map((theme) => theme.id));
  for (const { id, text } of themeFiles) {
    if (!listed.has(id)) errors.push(`${THEMES}/${id}.css: theme not listed in design.json "themes"`);
    const unknown = tokensOf(text).filter((name) => !base.has(name));
    if (compared && unknown.length) warnings.push(`${THEMES}/${id}.css: tokens not in tokens.css (${unknown.join(', ')})`);
  }
  for (const id of listed) if (!themeExists.has(id)) errors.push(`design.json: theme ${id} has no ${THEMES}/${id}.css`);
  for (const space of ownSpaces(spaces)) {
    const chain = new Set<string>();
    for (const level of chainOf(space.id)) for (const name of tokensOf(levelTokens.get(level) ?? '')) chain.add(name);
    for (const { id, text } of spaceThemeFiles.get(space.id) ?? []) {
      if (!listed.has(id)) errors.push(`${space.id}/${THEMES}/${id}.css: theme not listed in design.json "themes"`);
      const unknown = tokensOf(text).filter((name) => !chain.has(name));
      if (compared && unknown.length) warnings.push(`${space.id}/${THEMES}/${id}.css: tokens not in the tokens of its chain (${unknown.join(', ')})`);
    }
  }
  if (config.theme && config.theme !== BASE_THEME && !listed.has(config.theme)) errors.push(`design.json: "theme" ${config.theme} is not a listed theme`);
  return { errors, warnings };
}
