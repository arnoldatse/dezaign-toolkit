// The spaces of the UI design (lib/spaces.js says what a space is): made, renamed, deleted, given its own spec, and the
// pages and components moved from one to another. Read and written by the screens through serve.mjs (/__spaces).
//   describeSpaces()                       every space, the shared one first, with the files it has (the runtime loads them)
//   createSpace({ id, title, platform })   its folder (and the spaces above it when missing)
//   updateSpace({ id, title, platform })
//   renameSpace(from, to)                  moves its folder and everything that names it (design.json, comments, documents)
//   deleteSpace(id)                        only an empty one (no page, component, space or file in it)
//   createSpec(space)                      the space's own spec page (spec/index.html, screens.json)
//   moveEntry({ kind, id, from, to })      a page or a component into another space: its folder, its registration (a
//                                          component), its texts (when the old space is not above the new one; a key the
//                                          new space has already is kept there: { kept }), its comments
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { CONTENT, UI } from './paths.mjs';
import { dirname, join } from 'node:path';
import { chainOf, checkSpaceId, dirOf } from '../lib/core/spaces.js';
import * as core from './core/spaces-config.mjs';
import * as registry from './core/component-registry.mjs';
import { specPage, SPEC_SCREENS } from './core/space-spec.mjs';
import { rewriteCommentPages } from './core/comments.mjs';
import { moved, sortedKeys } from './core/tree.mjs';
import { legacy, toLegacy } from './legacy-error.mjs';

const DESIGN = join(CONTENT, 'design.json');
const COMMENTS = join(CONTENT, 'comments.json');
const exists = async (path) => Boolean(await stat(path).catch(() => null));

async function readDesign() {
  return JSON.parse(await readFile(DESIGN, 'utf8'));
}
async function writeJson(file, value) {
  const text = await readFile(file, 'utf8').catch(() => '');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(file, `${JSON.stringify(value, null, 2).replace(/\n/g, newline)}${newline}`, 'utf8');
}
const writeDesign = (design) => {
  if (design.spaces && !design.spaces.length) delete design.spaces;
  return writeJson(DESIGN, design);
};

async function list(dir, test = () => true) {
  return (await readdir(dir).catch(() => [])).filter(test).sort();
}

export async function describeSpaces() {
  const design = await readDesign();
  const all = [{ id: '', title: '' }, ...(design.spaces ?? [])];
  return Promise.all(all.map(async (space) => {
    const base = join(UI, space.id);
    const [tokens, themes, styles, i18n, components, spec] = await Promise.all([
      exists(join(base, 'tokens', 'tokens.css')),
      list(join(base, 'tokens', 'themes'), (name) => name.endsWith('.css')).then((names) => names.map((name) => name.slice(0, -4))),
      list(join(base, 'styles'), (name) => name.endsWith('.css')),
      list(join(base, 'i18n'), (name) => name.endsWith('.json')).then((names) => names.map((name) => name.slice(0, -5))),
      exists(join(base, 'components', 'index.js')),
      exists(join(base, 'spec', 'index.html')),
    ]);
    return { ...space, files: { tokens, themes, styles, i18n, components, spec } };
  }));
}

export async function createSpace({ id, title, platform }) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  legacy(() => core.checkNewSpace(design, space));
  if (await exists(join(UI, space, 'pages')) || await exists(join(UI, space, 'components'))) throw toLegacy(core.spaceHoldsDesignError(space));
  if (platform !== undefined) legacy(() => core.checkPlatform(platform));
  core.addSpace(design, space, title, platform);
  await mkdir(join(UI, space), { recursive: true });
  if (!(await readdir(join(UI, space))).length) await writeFile(join(UI, space, '.gitkeep'), '', 'utf8');
  await writeDesign(design);
  return { id: space };
}

export async function updateSpace({ id, title, platform }) {
  const design = await readDesign();
  const space = legacy(() => core.changeSpace(design, id, { title, platform }));
  await writeDesign(design);
  return space;
}

// A page's URL and its reference in documents carry its space: they follow a renamed space or a moved page
async function followPaths(rewritePath, rewriteRef) {
  const comments = JSON.parse(await readFile(COMMENTS, 'utf8').catch(() => '{"comments":[]}'));
  if (rewriteCommentPages(comments, rewritePath)) await writeJson(COMMENTS, comments);
  const { relinkPages } = await import('./documents-store.mjs');
  await relinkPages(rewriteRef);
}

export async function renameSpace(from, to) {
  const [source, target] = [checkSpaceId(from), checkSpaceId(to)];
  if (source === target) return { id: target };
  legacy(() => core.checkNotInside(source, target));
  const design = await readDesign();
  legacy(() => core.checkKnownSource(design, source));
  if (core.knownSpace(design, target) || await exists(join(UI, target))) throw toLegacy(core.spaceTakenError(target));
  await mkdir(dirname(join(UI, target)), { recursive: true });
  await rename(join(UI, source), join(UI, target));
  const shots = join(UI, 'screenshots', source);
  if (await exists(shots)) {
    await mkdir(dirname(join(UI, 'screenshots', target)), { recursive: true });
    await rename(shots, join(UI, 'screenshots', target));
  }
  core.renameInDesign(design, source, target);
  await writeDesign(design);
  await followPaths(
    (path) => (path.startsWith(`/${source}/`) ? `/${target}/${path.slice(source.length + 2)}` : path),
    (ref) => moved(ref, source, target),
  );
  return { id: target };
}

export async function deleteSpace(id) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  legacy(() => core.checkDelete(design, space));
  const files = (await readdir(join(UI, space), { withFileTypes: true, recursive: true }).catch(() => [])).filter((entry) => entry.isFile() && entry.name !== '.gitkeep');
  if (files.length) throw toLegacy(core.spaceHoldsFilesError(space, files.length));
  await rm(join(UI, space), { recursive: true, force: true });
  design.spaces = design.spaces.filter((item) => item.id !== space);
  await writeDesign(design);
  return { id: space };
}

// The spec of a space: the generated parts of the shared spec (its tokens and its components), and room for its own rules
export async function createSpec(id) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  const entry = legacy(() => core.specSpace(design, space));
  const folder = join(UI, space, 'spec');
  if (await exists(join(folder, 'index.html'))) throw toLegacy(core.specExistsError(space));
  await mkdir(folder, { recursive: true });
  await rm(join(UI, space, '.gitkeep'), { force: true });
  await writeFile(join(folder, 'index.html'), specPage(space, entry.title), 'utf8');
  await writeFile(join(folder, 'screens.json'), SPEC_SCREENS, 'utf8');
  return { id: space };
}

// -- moving a page or a component into another space
async function unregister(space, id) {
  const folder = join(UI, space, 'components');
  const [scripts, styles] = await Promise.all(['index.js', 'components.css'].map((file) => readFile(join(folder, file), 'utf8').catch(() => null)));
  const [nextScripts, nextStyles] = registry.withoutComponent(scripts ?? '', styles ?? '', space, id);
  if (scripts !== null) await writeFile(join(folder, 'index.js'), nextScripts, 'utf8');
  if (styles !== null) await writeFile(join(folder, 'components.css'), nextStyles, 'utf8');
}
async function register(space, id) {
  const folder = join(UI, space, 'components');
  await mkdir(folder, { recursive: true });
  const scripts = await readFile(join(folder, 'index.js'), 'utf8').catch(() => registry.startScripts(space));
  const styles = await readFile(join(folder, 'components.css'), 'utf8').catch(() => registry.startStyles(space));
  const [nextScripts, nextStyles] = registry.withComponent(scripts, styles, space, id);
  if (nextScripts !== scripts) await writeFile(join(folder, 'index.js'), nextScripts, 'utf8');
  if (nextStyles !== styles) await writeFile(join(folder, 'components.css'), nextStyles, 'utf8');
}

// The texts of a page or a component are the keys that start with its id: they go with it when the old space's texts
// would not be seen from the new one. A key the new space already has keeps its value there: the old one stays where it
// was (npm run check then says it is not used), never lost
async function moveTexts(id, from, to, languages) {
  if (chainOf(to).includes(from)) return { moved: 0, kept: [] };
  let moved = 0;
  const targets = {};
  const sources = {};
  for (const lang of languages) {
    targets[lang] = JSON.parse(await readFile(join(UI, to, 'i18n', `${lang}.json`), 'utf8').catch(() => '{}'));
    sources[lang] = JSON.parse(await readFile(join(UI, from, 'i18n', `${lang}.json`), 'utf8').catch(() => '{}'));
  }
  const { free, kept } = core.planTextMove(id, sources, targets, languages);
  for (const lang of languages) {
    const source = join(UI, from, 'i18n', `${lang}.json`);
    const own = sources[lang];
    const keys = free.filter((key) => own[key] !== undefined);
    if (!keys.length) continue;
    const targetFile = join(UI, to, 'i18n', `${lang}.json`);
    const target = targets[lang];
    for (const key of keys) {
      target[key] = own[key];
      delete own[key];
    }
    moved += keys.length;
    await mkdir(dirname(targetFile), { recursive: true });
    await writeJson(targetFile, sortedKeys(target));
    await writeJson(source, sortedKeys(own));
  }
  return { moved, kept };
}

export async function moveEntry({ kind, id, from = '', to = '' }) {
  if (!['pages', 'components'].includes(kind)) throw new Error('Only a page or a component moves into another space');
  const design = await readDesign();
  const target = to === '' ? '' : checkSpaceId(to);
  const entry = legacy(() => core.checkMove(design, { kind, id, from, target }));
  if (from === target) return { id, space: target };
  if (kind === 'pages') legacy(() => core.checkPageFree(design, id, target));
  const source = join(UI, from, kind, id);
  const destination = join(UI, target, kind, id);
  if (await exists(destination)) throw toLegacy(core.moveTakenError(target, kind, id));
  await mkdir(dirname(destination), { recursive: true });
  await rename(source, destination);
  await rm(join(UI, target, '.gitkeep'), { force: true });
  if (kind === 'components') {
    await unregister(from, id);
    await register(target, id);
  }
  const { moved: texts, kept } = await moveTexts(id, from, target, design.languages);
  const shots = join(UI, 'screenshots', from, kind, id);
  if (await exists(shots)) await rm(shots, { recursive: true, force: true });
  core.placeEntry(entry, target);
  await writeDesign(design);
  const oldPath = `/${dirOf(from)}${kind}/${id}/`;
  const newPath = `/${dirOf(target)}${kind}/${id}/`;
  await followPaths(
    (path) => (path.startsWith(oldPath) ? newPath + path.slice(oldPath.length) : path),
    (ref) => (kind === 'pages' && ref === `${dirOf(from)}${id}` ? `${dirOf(target)}${id}` : ref),
  );
  return { id, space: target, texts, kept };
}
