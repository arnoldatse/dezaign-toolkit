// Pure rules of `npm run check`, first part: the structure of design.json and the files it promises (spaces, pages and
// components, their registration, the spec page, the delivery, the folders, the features, the themes, the sections of the
// development documents). Every function takes data already read and returns the problems as texts (the wording and the order
// of 0.1.x); check.mjs reads the files and prints. A function that needs to know whether a file exists is given the set of the
// paths that do (its `...Probes` function lists the paths to look at). No I/O.
import { RESERVED, chainOf, checkSpaceId, dirOf, parentOf, spaceOf } from '../../lib/core/spaces.js';
import { DELIVERY_PARTS, FEATURE_PARTS, FOLDER_PARTS, UI_LAYOUT, joinPath } from './layout.mjs';
import { FOLDER } from './folders.mjs';
import { PLATFORMS } from './spaces-config.mjs';

const { pages: PAGES, components: COMPONENTS, spec: SPEC, themes: THEMES, screensFile: SCREENS, indexPage: INDEX_PAGE, componentsIndex: COMPONENTS_INDEX, componentsStyles: COMPONENTS_STYLES } = UI_LAYOUT;

/**
 * @typedef {{ errors: string[], warnings: string[] }} Problems
 * @typedef {{ id: string }} SpaceRef
 */

/** The shared space first (id ''), then every space of design.json "spaces". */
export const checkedSpaces = (config) => [{ id: '' }, ...(config.spaces ?? []).filter((space) => typeof space?.id === 'string')];

/** The spaces of design.json: `checkedSpaces` without the shared one (the first). */
export const ownSpaces = (spaces) => spaces.slice(1);

/** The folders of each space (`spaces` from checkedSpaces): [{ space, folders: ['<space>/pages', …] }]. */
export const inSpaces = (spaces, folders) => spaces.map((space) => ({ space: space.id, folders: folders.map((folder) => joinPath(space.id, folder)) }));

/** The files a page or a component folder must hold. */
export const requiredFiles = (kind, id) => (kind === PAGES ? [INDEX_PAGE, 'page.md', SCREENS] : [`${id}.js`, `${id}.css`, `${id}.md`, 'demo.html', SCREENS]);

/** The paths (relative to ui/) of the required files of every declared page or component, for `folderErrors`. */
export const folderProbes = (kind, entries) => entries.flatMap((entry) => requiredFiles(kind, entry.id).map((file) => joinPath(spaceOf(entry), kind, entry.id, file)));

/**
 * The pages or the components: each folder declared in design.json is there with its files, each folder there is declared, an id
 * is not declared twice, a status is known.
 * @param {{ kind: 'pages' | 'components', entries: any[], spaces: SpaceRef[], present: Map<string, string[]>, existing: Set<string> }} input
 * `present`: the subfolders of ui/<space>/<kind>/ by space; `existing`: the paths of `folderProbes` that exist.
 * @returns {string[]}
 */
export function folderErrors({ kind, entries, spaces, present, existing }) {
  const errors = [];
  for (const space of spaces) {
    const dir = dirOf(space.id);
    const declared = new Set(entries.filter((entry) => spaceOf(entry) === space.id).map((entry) => entry.id));
    const found = new Set(present.get(space.id) ?? []);
    for (const id of declared) {
      if (!found.has(id)) errors.push(`${dir}${kind}/${id}: declared in design.json, folder missing`);
      for (const file of requiredFiles(kind, id)) {
        if (found.has(id) && !existing.has(joinPath(space.id, kind, id, file))) errors.push(`${dir}${kind}/${id}/${file}: missing`);
      }
    }
    for (const id of found) if (!declared.has(id)) errors.push(`${dir}${kind}/${id}: folder not declared in design.json${space.id ? ` (with "space": "${space.id}")` : ''}`);
  }
  // a component's id is its element name (ds-<id>) in every page: one in the whole design; a page's id, one per space
  const seen = new Set();
  for (const entry of entries) {
    const key = kind === COMPONENTS ? entry.id : `${spaceOf(entry)}/${entry.id}`;
    if (seen.has(key)) errors.push(`design.json: ${kind === COMPONENTS ? `the component ${entry.id} is declared twice (an id is unique in the whole design)` : `the page ${entry.id} is declared twice in ${spaceOf(entry) || 'the shared space'}`}`);
    seen.add(key);
  }
  for (const entry of entries) {
    if (!['draft', 'review', 'validated'].includes(entry.status)) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: status must be draft, review or validated`);
    if (entry.status === 'validated' && !entry.validatedOn) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: validated without validatedOn`);
  }
  return errors;
}

/** The folders of ui/ the check looks at to know whether a space folder is there (the string ids of design.json "spaces"). */
export const spaceFolderProbes = (config) => (config.spaces ?? []).map((space) => space?.id).filter((id) => typeof id === 'string');

/**
 * design.json "spaces": valid ids, each with the spaces above it, a title; every space a page or a component names is one; a
 * folder of ui/ that holds pages or components is a declared space.
 * @param {{ config: any, spaceFolders: Set<string>, directories: { name: string, parent: string }[] }} input
 * `spaceFolders`: the ids of `spaceFolderProbes` whose folder exists; `directories`: every folder under ui/ (its name and the
 * path of its parent relative to ui/, with `/`).
 * @returns {Problems}
 */
export function spaceProblems({ config, spaceFolders, directories }) {
  const errors = [];
  const warnings = [];
  const ids = new Set(['']);
  for (const space of config.spaces ?? []) {
    try {
      checkSpaceId(space?.id);
    } catch (error) {
      errors.push(`design.json: space ${space?.id}: ${error.message}`);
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
    if (!FOLDER_PARTS.includes(name)) continue;
    if (!parent || parent.split('/').some((part) => RESERVED.has(part))) continue;
    if (!ids.has(parent)) errors.push(`${parent}/${name}: in a folder that is not a space of design.json "spaces"`);
  }
  return { errors, warnings };
}

/**
 * Every component is imported by the index and the stylesheet of its space.
 * @param {{ config: any, spaces: SpaceRef[], registries: Map<string, { scripts: string, styles: string }> }} input
 * `registries`: the two texts by space ('' when a file is not there).
 * @returns {string[]}
 */
export function registrationErrors({ config, spaces, registries }) {
  const errors = [];
  for (const space of spaces) {
    const own = config.components.filter((component) => spaceOf(component) === space.id);
    if (!own.length) continue;
    const dir = dirOf(space.id);
    const { scripts, styles } = registries.get(space.id) ?? { scripts: '', styles: '' };
    for (const { id } of own) {
      if (!scripts.includes(`./${id}/${id}.js`)) errors.push(`${dir}components/${COMPONENTS_INDEX}: ${id} not imported`);
      if (!styles.includes(`/${dir}components/${id}/${id}.css`)) errors.push(`${dir}components/${COMPONENTS_STYLES}: ${id} not imported`);
    }
  }
  return errors;
}

/** The paths (relative to ui/) whose existence `specErrors` needs. */
export const specProbes = (spaces) => [`${SPEC}/${INDEX_PAGE}`, `${SPEC}/${SCREENS}`, ...ownSpaces(spaces).flatMap((space) => [`${space.id}/${SPEC}`, `${space.id}/${SPEC}/${SCREENS}`])];

/**
 * The spec page (the shared one is required); a space's own spec is optional, but has its screens.json.
 * @param {SpaceRef[]} spaces
 * @param {Set<string>} existing the paths of `specProbes` that exist
 * @returns {string[]}
 */
export function specErrors(spaces, existing) {
  const errors = [];
  for (const file of [INDEX_PAGE, SCREENS]) {
    if (!existing.has(`${SPEC}/${file}`)) errors.push(`${SPEC}/${file}: missing (the design specification page)`);
  }
  for (const space of ownSpaces(spaces)) {
    if (existing.has(`${space.id}/${SPEC}`) && !existing.has(`${space.id}/${SPEC}/${SCREENS}`)) errors.push(`${space.id}/${SPEC}/${SCREENS}: missing`);
  }
  return errors;
}

/** design.json "delivery" (npm run deliver): where the design goes in the developers' repository. */
export function deliveryProblems(config) {
  const errors = [];
  const warnings = [];
  const delivery = config.delivery;
  if (delivery === undefined) return { errors, warnings };
  if (typeof delivery?.repository !== 'string' || !delivery.repository.trim()) errors.push('design.json: "delivery.repository" is the developers\' repository (a git URL or a local path)');
  for (const name of ['base', 'folder']) if (delivery?.[name] !== undefined && typeof delivery[name] !== 'string') errors.push(`design.json: "delivery.${name}" is a text`);
  for (const part of Object.keys(delivery?.paths ?? {})) if (!DELIVERY_PARTS.includes(part)) warnings.push(`design.json: "delivery.paths" has an unknown part ${part}`);
  return { errors, warnings };
}

/**
 * design.json "folder" of a page or a component (how the toolkit groups them: mobile/onboarding; the files stay flat) and
 * "folders" (the empty folders of the pages and of the components, kept until deleted; the shared space's at the root of
 * design.json, a space's in its entry of "spaces").
 * @returns {string[]}
 */
export function folderNameErrors(config) {
  const errors = [];
  for (const entry of [...config.pages, ...config.components]) {
    if (entry.folder !== undefined && (typeof entry.folder !== 'string' || !FOLDER.test(entry.folder))) {
      errors.push(`design.json: "folder" of ${entry.id} is kebab-case folders (mobile/onboarding)`);
    }
  }
  for (const holder of [config, ...(config.spaces ?? [])]) {
    const where = holder === config ? 'design.json: "folders"' : `design.json: "folders" of the space ${holder.id}`;
    if (holder.folders === undefined) continue;
    if (typeof holder.folders !== 'object' || Array.isArray(holder.folders)) {
      errors.push(`${where} is { "pages": [...], "components": [...] }`);
      continue;
    }
    for (const [name, list] of Object.entries(holder.folders)) {
      if (!FOLDER_PARTS.includes(name)) errors.push(`${where}: ${name} is not a part with folders (pages, components)`);
      else if (!Array.isArray(list) || list.some((folder) => typeof folder !== 'string' || !FOLDER.test(folder))) errors.push(`${where}: ${name} is a list of kebab-case folders (mobile/onboarding)`);
    }
  }
  return errors;
}

/** design.json "features": which parts of the toolkit the project uses (each true or false; absent means used). */
export function featureProblems(config) {
  const errors = [];
  const warnings = [];
  if (config.features === undefined) return { errors, warnings };
  if (typeof config.features !== 'object' || Array.isArray(config.features)) {
    errors.push('design.json: "features" is an object such as { "architecture": false }');
    return { errors, warnings };
  }
  for (const [name, value] of Object.entries(config.features)) {
    if (!FEATURE_PARTS.includes(name)) warnings.push(`design.json: "features" has an unknown part ${name} (${FEATURE_PARTS.join(', ')})`);
    else if (typeof value !== 'boolean') errors.push(`design.json: "features.${name}" must be true or false`);
  }
  return { errors, warnings };
}

/** The development documents of the design (page.md of each page, <id>.md of each component), relative to ui/. */
export const developmentDocs = (config) => [
  ...config.pages.map((page) => joinPath(spaceOf(page), PAGES, page.id, 'page.md')),
  ...config.components.map((component) => joinPath(spaceOf(component), COMPONENTS, component.id, `${component.id}.md`)),
];

/**
 * page.md and the component .md files explain the design to the development session, in its technology (design.json "target").
 * @param {any} config
 * @param {Map<string, string | null>} texts the text of each document of `developmentDocs` (null when it is not there)
 * @returns {string[]} warnings
 */
export function developmentWarnings(config, texts) {
  const warnings = [];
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
export const tokensOf = (css) => [...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]);

/** The id of a theme from the path of its file (`tokens/themes/<id>.css`, written with `/`). */
export const themeIdOf = (file) => file.split('/').pop().replace(/\.css$/, '');

/**
 * A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json; a
 * space's theme files give its own values in a listed theme, to the tokens of its chain.
 * @param {{ config: any, spaces: SpaceRef[], baseTokens: string, themeFiles: { id: string, text: string }[], themeExists: Set<string>, levelTokens: Map<string, string>, spaceThemeFiles: Map<string, { id: string, text: string }[]> }} input
 * `baseTokens`: tokens/tokens.css; `themeFiles`: the .css files of tokens/themes/; `themeExists`: the listed themes that have
 * their file; `levelTokens`: the tokens.css of each level of the chains ('' when there is none); `spaceThemeFiles`: the theme
 * files of each space (not the shared one).
 * @returns {Problems}
 */
export function themeProblems({ config, spaces, baseTokens, themeFiles, themeExists, levelTokens, spaceThemeFiles }) {
  const errors = [];
  const warnings = [];
  const base = new Set(tokensOf(baseTokens));
  const listed = new Set((config.themes ?? []).map((theme) => theme.id));
  for (const { id, text } of themeFiles) {
    if (!listed.has(id)) errors.push(`${THEMES}/${id}.css: theme not listed in design.json "themes"`);
    const unknown = tokensOf(text).filter((name) => !base.has(name));
    if (unknown.length) warnings.push(`${THEMES}/${id}.css: tokens not in tokens.css (${unknown.join(', ')})`);
  }
  for (const id of listed) if (!themeExists.has(id)) errors.push(`design.json: theme ${id} has no ${THEMES}/${id}.css`);
  for (const space of ownSpaces(spaces)) {
    const chain = new Set();
    for (const level of chainOf(space.id)) for (const name of tokensOf(levelTokens.get(level) ?? '')) chain.add(name);
    for (const { id, text } of spaceThemeFiles.get(space.id) ?? []) {
      if (!listed.has(id)) errors.push(`${space.id}/${THEMES}/${id}.css: theme not listed in design.json "themes"`);
      const unknown = tokensOf(text).filter((name) => !chain.has(name));
      if (unknown.length) warnings.push(`${space.id}/${THEMES}/${id}.css: tokens not in the tokens of its chain (${unknown.join(', ')})`);
    }
  }
  if (config.theme && config.theme !== 'base' && !listed.has(config.theme)) errors.push(`design.json: "theme" ${config.theme} is not a listed theme`);
  return { errors, warnings };
}
