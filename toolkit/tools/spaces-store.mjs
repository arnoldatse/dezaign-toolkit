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
import { chainOf, checkSpaceId, dirOf, spaceOf } from '../lib/spaces.js';

const DESIGN = join(CONTENT, 'design.json');
const COMMENTS = join(CONTENT, 'comments.json');
const PLATFORMS = ['web', 'mobile', 'desktop'];
const exists = async (path) => Boolean(await stat(path).catch(() => null));
const inside = (path, space) => path === space || path.startsWith(`${space}/`);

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
const knownSpace = (design, id) => id === '' || (design.spaces ?? []).some((space) => space.id === id);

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

function cleanTitle(title, id) {
  return String(title ?? '').trim().slice(0, 60) || id.split('/').pop().replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export async function createSpace({ id, title, platform }) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  if (knownSpace(design, space)) throw new Error(`The space ${space} already exists`);
  if (await exists(join(UI, space, 'pages')) || await exists(join(UI, space, 'components'))) throw new Error(`content/ui/${space}/ already holds a design: declare it in design.json instead`);
  if (platform !== undefined && !PLATFORMS.includes(platform)) throw new Error(`A platform is ${PLATFORMS.join(', ')}`);
  design.spaces ??= [];
  // the spaces above it come with it (client for client/web)
  for (const level of chainOf(space).slice(1, -1)) if (!knownSpace(design, level)) design.spaces.push({ id: level, title: cleanTitle('', level) });
  design.spaces.push({ id: space, title: cleanTitle(title, space), ...(platform ? { platform } : {}) });
  design.spaces.sort((a, b) => a.id.localeCompare(b.id));
  await mkdir(join(UI, space), { recursive: true });
  if (!(await readdir(join(UI, space))).length) await writeFile(join(UI, space, '.gitkeep'), '', 'utf8');
  await writeDesign(design);
  return { id: space };
}

export async function updateSpace({ id, title, platform }) {
  const design = await readDesign();
  const space = (design.spaces ?? []).find((item) => item.id === id);
  if (!space) throw new Error(`No space ${id}`);
  if (title !== undefined) space.title = cleanTitle(title, id);
  if (platform !== undefined) {
    if (platform && !PLATFORMS.includes(platform)) throw new Error(`A platform is ${PLATFORMS.join(', ')}`);
    if (platform) space.platform = platform;
    else delete space.platform;
  }
  await writeDesign(design);
  return space;
}

// A page's URL and its reference in documents carry its space: they follow a renamed space or a moved page
async function followPaths(rewritePath, rewriteRef) {
  const comments = JSON.parse(await readFile(COMMENTS, 'utf8').catch(() => '{"comments":[]}'));
  let changed = false;
  for (const comment of comments.comments ?? []) {
    const next = rewritePath(comment.page);
    if (next !== comment.page) {
      comment.page = next;
      changed = true;
    }
  }
  if (changed) await writeJson(COMMENTS, comments);
  const { relinkPages } = await import('./documents-store.mjs');
  await relinkPages(rewriteRef);
}

export async function renameSpace(from, to) {
  const [source, target] = [checkSpaceId(from), checkSpaceId(to)];
  if (source === target) return { id: target };
  if (inside(target, source)) throw new Error(`A space cannot go into itself: ${source} → ${target}`);
  const design = await readDesign();
  if (!knownSpace(design, source)) throw new Error(`No space ${source}`);
  if (knownSpace(design, target) || await exists(join(UI, target))) throw new Error(`The space ${target} already exists`);
  const moved = (space) => (inside(space, source) ? target + space.slice(source.length) : space);
  await mkdir(dirname(join(UI, target)), { recursive: true });
  await rename(join(UI, source), join(UI, target));
  const shots = join(UI, 'screenshots', source);
  if (await exists(shots)) {
    await mkdir(dirname(join(UI, 'screenshots', target)), { recursive: true });
    await rename(shots, join(UI, 'screenshots', target));
  }
  for (const space of design.spaces) space.id = moved(space.id);
  for (const level of chainOf(target).slice(1, -1)) if (!knownSpace(design, level)) design.spaces.push({ id: level, title: cleanTitle('', level) });
  design.spaces.sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of [...design.pages, ...design.components]) if (entry.space && inside(entry.space, source)) entry.space = moved(entry.space);
  await writeDesign(design);
  await followPaths(
    (path) => (path.startsWith(`/${source}/`) ? `/${target}/${path.slice(source.length + 2)}` : path),
    (ref) => (inside(ref, source) ? target + ref.slice(source.length) : ref),
  );
  return { id: target };
}

export async function deleteSpace(id) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  if (!knownSpace(design, space)) throw new Error(`No space ${space}`);
  const children = design.spaces.filter((item) => item.id.startsWith(`${space}/`));
  if (children.length) throw new Error(`The space ${space} holds other spaces: ${children.map((item) => item.id).join(', ')}`);
  const entries = [...design.pages, ...design.components].filter((entry) => spaceOf(entry) === space);
  if (entries.length) throw new Error(`The space ${space} is not empty: ${entries.map((entry) => entry.id).join(', ')}`);
  const files = (await readdir(join(UI, space), { withFileTypes: true, recursive: true }).catch(() => [])).filter((entry) => entry.isFile() && entry.name !== '.gitkeep');
  if (files.length) throw new Error(`content/ui/${space}/ still holds ${files.length} file(s) (tokens, styles, texts or spec): move or delete them first`);
  await rm(join(UI, space), { recursive: true, force: true });
  design.spaces = design.spaces.filter((item) => item.id !== space);
  await writeDesign(design);
  return { id: space };
}

// The spec of a space: the generated parts of the shared spec (its tokens and its components), and room for its own rules
export async function createSpec(id) {
  const space = checkSpaceId(id);
  const design = await readDesign();
  const entry = (design.spaces ?? []).find((item) => item.id === space);
  if (!entry) throw new Error(`No space ${space}`);
  const folder = join(UI, space, 'spec');
  if (await exists(join(folder, 'index.html'))) throw new Error(`The space ${space} already has its spec`);
  await mkdir(folder, { recursive: true });
  await rm(join(UI, space, '.gitkeep'), { force: true });
  const title = String(entry.title).replace(/[<>&"]/g, '');
  await writeFile(join(folder, 'index.html'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Design specification: ${title}</title>
    <link rel="stylesheet" href="/tokens/tokens.css" />
    <link rel="stylesheet" href="/styles/base.css" />
    <link rel="stylesheet" href="/spec/spec.css" />
    <script type="module" src="/lib/runtime.js"></script>
    <script type="module" src="/spec/spec.js"></script>
  </head>
  <body data-states="default">
    <!--
      The specification of the space ${space}: what it adds to the shared specification (/spec/) or gives another value.
      Generated parts: its tokens (the shared ones with this space's values) and its own components.
      Hand-written parts: the rules of this space only (its layout, its patterns). Keep them true.
    -->
    <main class="spec">
      <header class="spec__header">
        <h1>Design specification: ${title}</h1>
        <p class="spec__lead">What the space <code>${space}</code> adds to the <a href="/spec/">shared specification</a>. Values are tokens: implement the token, never the raw value.</p>
      </header>

      <!-- [spec.colors] generated from the tokens, with this space's values -->
      <section id="colors" class="spec__section">
        <h2>Colors</h2>
        <div class="spec__grid" data-token-group="Colors" data-preview="color"></div>
      </section>

      <!-- [spec.components] generated: the components of this space -->
      <section id="components" class="spec__section">
        <h2>Components of this space</h2>
        <div data-components></div>
      </section>

      <!-- [spec.rules] hand-written: the rules of this space -->
      <section id="rules" class="spec__section">
        <h2>Rules of this space</h2>
        <p>None yet.</p>
      </section>
    </main>
  </body>
</html>
`, 'utf8');
  await writeFile(join(folder, 'screens.json'), '[{ "name": "spec", "viewports": ["desktop"] }]\n', 'utf8');
  return { id: space };
}

// -- moving a page or a component into another space
const IMPORT_LINE = (id) => new RegExp(`^import '\\./${id}/${id}\\.js';\\r?\\n?`, 'm');
const STYLE_LINE = (dir, id) => new RegExp(`^@import url\\('/${dir.replace(/[/]/g, '\\/')}components/${id}/${id}\\.css'\\);\\r?\\n?`, 'm');

async function unregister(space, id) {
  const folder = join(UI, space, 'components');
  for (const [file, line] of [['index.js', IMPORT_LINE(id)], ['components.css', STYLE_LINE(dirOf(space), id)]]) {
    const text = await readFile(join(folder, file), 'utf8').catch(() => null);
    if (text !== null) await writeFile(join(folder, file), text.replace(line, ''), 'utf8');
  }
}
async function register(space, id) {
  const folder = join(UI, space, 'components');
  await mkdir(folder, { recursive: true });
  const scripts = await readFile(join(folder, 'index.js'), 'utf8').catch(() => `// Registers every component of this space (${space || 'shared'}). A new component adds its import here and its stylesheet in components.css.\n`);
  const styles = await readFile(join(folder, 'components.css'), 'utf8').catch(() => `/* Every component stylesheet of this space (${space || 'shared'}). A new component adds its line here and its import in index.js. */\n`);
  const end = (text) => (text.endsWith('\n') ? text : `${text}\n`);
  if (!IMPORT_LINE(id).test(scripts)) await writeFile(join(folder, 'index.js'), `${end(scripts)}import './${id}/${id}.js';\n`, 'utf8');
  if (!STYLE_LINE(dirOf(space), id).test(styles)) await writeFile(join(folder, 'components.css'), `${end(styles)}@import url('/${dirOf(space)}components/${id}/${id}.css');\n`, 'utf8');
}

// The texts of a page or a component are the keys that start with its id: they go with it when the old space's texts
// would not be seen from the new one. A key the new space already has keeps its value there: the old one stays where it
// was (npm run check then says it is not used), never lost
async function moveTexts(id, from, to, languages) {
  if (chainOf(to).includes(from)) return { moved: 0, kept: [] };
  let moved = 0;
  const kept = new Set();
  const targets = {};
  const sources = {};
  for (const lang of languages) {
    targets[lang] = JSON.parse(await readFile(join(UI, to, 'i18n', `${lang}.json`), 'utf8').catch(() => '{}'));
    sources[lang] = JSON.parse(await readFile(join(UI, from, 'i18n', `${lang}.json`), 'utf8').catch(() => '{}'));
  }
  // the same keys in every language: those the new space has in none
  const mine = [...new Set(languages.flatMap((lang) => Object.keys(sources[lang]).filter((key) => key.startsWith(`${id}.`))))];
  const free = mine.filter((key) => !languages.some((lang) => targets[lang][key] !== undefined));
  mine.filter((key) => !free.includes(key)).forEach((key) => kept.add(key));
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
    const sorted = (value) => Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
    await mkdir(dirname(targetFile), { recursive: true });
    await writeJson(targetFile, sorted(target));
    await writeJson(source, sorted(own));
  }
  return { moved, kept: [...kept] };
}

export async function moveEntry({ kind, id, from = '', to = '' }) {
  if (!['pages', 'components'].includes(kind)) throw new Error('Only a page or a component moves into another space');
  const design = await readDesign();
  const target = to === '' ? '' : checkSpaceId(to);
  if (!knownSpace(design, target)) throw new Error(`No space ${target}`);
  const entry = design[kind].find((item) => item.id === id && spaceOf(item) === from);
  if (!entry) throw new Error(`No ${kind.slice(0, -1)} ${id} in ${from || 'the shared space'}`);
  if (from === target) return { id, space: target };
  if (kind === 'pages' && design.pages.some((page) => page.id === id && spaceOf(page) === target)) throw new Error(`The space ${target || 'shared'} already has a page ${id}`);
  const source = join(UI, from, kind, id);
  const destination = join(UI, target, kind, id);
  if (await exists(destination)) throw new Error(`content/ui/${dirOf(target)}${kind}/${id} already exists`);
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
  // the folder of a page is a folder of its space: it starts again at the root of the new one
  if (target) entry.space = target;
  else delete entry.space;
  delete entry.folder;
  await writeDesign(design);
  const oldPath = `/${dirOf(from)}${kind}/${id}/`;
  const newPath = `/${dirOf(target)}${kind}/${id}/`;
  await followPaths(
    (path) => (path.startsWith(oldPath) ? newPath + path.slice(oldPath.length) : path),
    (ref) => (kind === 'pages' && ref === `${dirOf(from)}${id}` ? `${dirOf(target)}${id}` : ref),
  );
  return { id, space: target, texts, kept };
}
