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
import { CONTENT, ROOT, UI } from './serve.mjs';
import { journalErrors, readChanges, readDecisions } from './journal.mjs';
import { normalize } from '../lib/core/wireframe.js';
import { normalize as normalizeDiagram } from '../lib/core/diagram.js';
import { listShapes } from './diagrams-store.mjs';
import { ROOTS as DOCUMENT_ROOTS, listDocuments, readDocument, readEmbeds } from './documents-store.mjs';
import { RESERVED, chainOf, checkSpaceId, dirOf, parentOf, spaceOf } from '../lib/core/spaces.js';
import { EMBED_FILES } from '../lib/core/markdown.js';

const errors = [];
const warnings = [];
// The layout before content/ui/ (pages at the root of content/): npm run migrate moves it
if (!(await stat(UI).catch(() => null)) && (await stat(join(CONTENT, 'pages')).catch(() => null))) {
  console.log(`error: the design is in the old layout (${DESIGN_DIR}/pages/…): run npm run migrate (it moves the UI design into ${DESIGN_DIR}/ui/)`);
  process.exit(1);
}
const config = JSON.parse(await readFile(join(CONTENT, 'design.json'), 'utf8'));
// the shared space first, then every space; a folder of the design in a space is under content/ui/<space>/
const SPACES = [{ id: '' }, ...(config.spaces ?? []).filter((space) => typeof space?.id === 'string')];
const inSpaces = (folders) => SPACES.map((space) => ({ space: space.id, folders: folders.map((folder) => join(space.id, folder)) }));

await checkSpaces();
await checkFolders('pages', config.pages, (id) => ['index.html', 'page.md', 'screens.json']);
await checkFolders('components', config.components, (id) => [`${id}.js`, `${id}.css`, `${id}.md`, 'demo.html', 'screens.json']);
await checkRegistrations();
// spec.js and spec.css come from the toolkit (toolkit/spec/, served at /spec/)
for (const file of ['index.html', 'screens.json']) {
  if (!(await exists(join(UI, 'spec', file)))) errors.push(`spec/${file}: missing (the design specification page)`);
}
// a space's own spec is optional; when it has one, it is shot like the shared one
for (const space of SPACES.slice(1)) {
  if ((await exists(join(UI, space.id, 'spec'))) && !(await exists(join(UI, space.id, 'spec', 'screens.json')))) errors.push(`${space.id}/spec/screens.json: missing`);
}
await checkTexts();
await checkStyles();
await checkScreenshotsFreshness();
await checkChangeSections();
await checkDevelopmentSections();
await checkWireframes();
await checkDiagrams();
await checkDocuments();
checkFeatures();
checkFolderNames();
checkDelivery();
await checkThemes();
await checkJournal();

warnings.forEach((message) => console.log(`warning: ${message}`));
errors.forEach((message) => console.log(`error: ${message}`));
console.log(errors.length ? `\n${errors.length} error(s)` : '\nDesign check: OK');
process.exit(errors.length ? 1 : 0);

async function checkFolders(kind, entries, requiredFiles) {
  for (const space of SPACES) {
    const dir = dirOf(space.id);
    const declared = new Set(entries.filter((entry) => spaceOf(entry) === space.id).map((entry) => entry.id));
    const present = new Set(await subfolders(join(UI, space.id, kind)));
    for (const id of declared) {
      if (!present.has(id)) errors.push(`${dir}${kind}/${id}: declared in design.json, folder missing`);
      for (const file of requiredFiles(id)) {
        if (present.has(id) && !(await exists(join(UI, space.id, kind, id, file)))) errors.push(`${dir}${kind}/${id}/${file}: missing`);
      }
    }
    for (const id of present) if (!declared.has(id)) errors.push(`${dir}${kind}/${id}: folder not declared in design.json${space.id ? ` (with "space": "${space.id}")` : ''}`);
  }
  // a component's id is its element name (ds-<id>) in every page: one in the whole design; a page's id, one per space
  const seen = new Set();
  for (const entry of entries) {
    const key = kind === 'components' ? entry.id : `${spaceOf(entry)}/${entry.id}`;
    if (seen.has(key)) errors.push(`design.json: ${kind === 'components' ? `the component ${entry.id} is declared twice (an id is unique in the whole design)` : `the page ${entry.id} is declared twice in ${spaceOf(entry) || 'the shared space'}`}`);
    seen.add(key);
  }
  for (const entry of entries) {
    if (!['draft', 'review', 'validated'].includes(entry.status)) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: status must be draft, review or validated`);
    if (entry.status === 'validated' && !entry.validatedOn) errors.push(`${dirOf(spaceOf(entry))}${kind}/${entry.id}: validated without validatedOn`);
  }
}

// design.json "spaces": valid ids, each with the spaces above it, a title; every space a page or a component names is one;
// a folder of content/ui/ that holds pages or components is a declared space
async function checkSpaces() {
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
    if (space.platform !== undefined && !['web', 'mobile', 'desktop'].includes(space.platform)) errors.push(`design.json: the "platform" of the space ${space.id} is web, mobile or desktop`);
    if (!(await exists(join(UI, space.id)))) warnings.push(`${space.id}/: declared in design.json "spaces", folder missing`);
  }
  for (const space of config.spaces ?? []) {
    const parent = parentOf(space?.id ?? '');
    if (parent && !ids.has(parent)) errors.push(`design.json: the space ${space.id} needs the space ${parent} above it in "spaces"`);
  }
  for (const entry of [...config.pages, ...config.components]) {
    if (entry.space !== undefined && !ids.has(entry.space)) errors.push(`design.json: ${entry.id} is in the space ${entry.space}, not declared in "spaces"`);
  }
  for (const entry of await readdir(UI, { withFileTypes: true, recursive: true })) {
    if (!entry.isDirectory() || !['pages', 'components'].includes(entry.name)) continue;
    const parent = relative(UI, entry.parentPath).split(sep).join('/');
    if (!parent || parent.split('/').some((part) => RESERVED.has(part))) continue;
    if (!ids.has(parent)) errors.push(`${parent}/${entry.name}: in a folder that is not a space of design.json "spaces"`);
  }
}

async function checkRegistrations() {
  for (const space of SPACES) {
    const own = config.components.filter((component) => spaceOf(component) === space.id);
    if (!own.length) continue;
    const dir = dirOf(space.id);
    const scripts = await readFile(join(UI, space.id, 'components', 'index.js'), 'utf8').catch(() => '');
    const styles = await readFile(join(UI, space.id, 'components', 'components.css'), 'utf8').catch(() => '');
    for (const { id } of own) {
      if (!scripts.includes(`./${id}/${id}.js`)) errors.push(`${dir}components/index.js: ${id} not imported`);
      if (!styles.includes(`/${dir}components/${id}/${id}.css`)) errors.push(`${dir}components/components.css: ${id} not imported`);
    }
  }
}

// Every space that has texts has them in every language, with the same keys; a key used in a page or a component is
// defined in its chain (the shared texts and those of the spaces above it and its own)
async function checkTexts() {
  const levels = {};
  for (const space of SPACES) {
    const dir = dirOf(space.id);
    const dictionaries = {};
    for (const code of config.languages) {
      const text = await readFile(join(UI, space.id, 'i18n', `${code}.json`), 'utf8').catch(() => null);
      if (text === null) {
        if (!space.id) errors.push(`i18n/${code}.json: missing`);
        continue;
      }
      try {
        dictionaries[code] = JSON.parse(text);
      } catch {
        errors.push(`${dir}i18n/${code}.json: not valid JSON`);
        dictionaries[code] = {};
      }
    }
    const missing = config.languages.filter((code) => !dictionaries[code]);
    if (space.id && missing.length && missing.length < config.languages.length) errors.push(`${dir}i18n/: ${missing.map((code) => `${code}.json`).join(', ')} missing (a space with texts has them in every language)`);
    for (const code of config.languages) dictionaries[code] ??= {};
    const reference = dictionaries[config.defaultLanguage];
    for (const code of config.languages) {
      for (const key of Object.keys(reference)) if (!(key in dictionaries[code])) errors.push(`${dir}i18n/${code}.json: missing ${key}`);
      for (const key of Object.keys(dictionaries[code])) if (!(key in reference)) errors.push(`${dir}i18n/${code}.json: ${key} not in ${config.defaultLanguage}.json`);
    }
    levels[space.id] = reference;
  }
  const seen = (space) => Object.assign({}, ...chainOf(space).map((level) => levels[level] ?? {}));
  const used = await usedKeys();
  for (const [key, uses] of used) {
    for (const { file, space } of uses) {
      const reference = seen(space);
      const defined = key in reference || (`${key}.one` in reference && `${key}.other` in reference);
      if (!defined) errors.push(`${file}: text key ${key} not in the ${config.defaultLanguage}.json of ${space ? `its chain (${chainOf(space).map((level) => `${dirOf(level)}i18n`).join(', ')})` : 'i18n/'}`);
    }
  }
  for (const space of SPACES) {
    for (const key of Object.keys(levels[space.id] ?? {})) {
      const base = key.replace(/\.(zero|one|two|few|many|other)$/, '');
      const usedBelow = [key, base].some((name) => (used.get(name) ?? []).some((use) => chainOf(use.space).includes(space.id)));
      if (!usedBelow) warnings.push(`${dirOf(space.id)}i18n: ${key} is not used`);
    }
  }
}

async function usedKeys() {
  const keys = new Map();
  // keys given to components as attributes (label, hint, error, title, placeholder…) count as used too
  const patterns = [/data-i18n="([\w.-]+)"/g, /\s(?:label|hint|error|title|placeholder|eyebrow|subtitle|heading|message|action|value-key|back-label|count-label|region|text-key|aria-label-key|suffix-label|counter)="([\w-]+\.[\w.-]+)"/g, /label: '([\w.-]+)'/g, /data-i18n-attr="([^"]+)"/g];
  // the options of a segmented control: options="value|key|icon|shortcut; …"
  const optionKeys = /\soptions="([^"]+)"/g;
  // key -> where it is used: [{ file, space }]
  const use = (key, file, space) => keys.set(key, [...(keys.get(key) ?? []), { file: relative(CONTENT, file).split(sep).join('/'), space }]);
  for (const { space, folders } of inSpaces(['pages', 'components'])) {
    for (const file of await filesOf(folders, ['.html', '.js'])) {
      const text = (await readFile(file, 'utf8')).replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
      for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) {
          const values = pattern.source.includes('attr') ? match[1].split(';').map((pair) => pair.split(':')[1]?.trim()) : [match[1]];
          values.filter((value) => value && !value.includes('$')).forEach((value) => use(value, file, space));
        }
      }
      for (const match of text.matchAll(optionKeys)) {
        match[1].split(';').map((option) => option.split('|')[1]?.trim()).filter((key) => key && /^[\w-]+\.[\w.-]+$/.test(key)).forEach((key) => use(key, file, space));
      }
    }
  }
  return keys;
}

async function checkStyles() {
  for (const file of await filesOf(inSpaces(['pages', 'components', 'styles']).flatMap((item) => item.folders), ['.css'])) {
    const lines = (await readFile(file, 'utf8')).split('\n');
    lines.forEach((line, index) => {
      const where = `${relative(CONTENT, file)}:${index + 1}`;
      if (/#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/i.test(line)) errors.push(`${where}: raw color, use a token`);
      // a breakpoint is written in its @media or @container line (custom properties cannot be used there)
      if (!/@(media|container)\b/.test(line) && /(?<![\w-])(?!1px|2px)\d+(\.\d+)?(px|rem|em)\b/.test(line)) errors.push(`${where}: raw size, use a token`);
    });
  }
  for (const file of await filesOf(inSpaces(['pages', 'components']).flatMap((item) => item.folders), ['.html'])) {
    if (/\sstyle="/.test(await readFile(file, 'utf8'))) errors.push(`${relative(CONTENT, file)}: inline style, use a class`);
  }
  // a page or a component uses the components of its chain only (never those of a sibling space)
  const spaceOfComponent = new Map(config.components.map((component) => [component.id, spaceOf(component)]));
  for (const { space, folders } of inSpaces(['pages', 'components'])) {
    for (const file of await filesOf(folders, ['.html', '.js'])) {
      const text = (await readFile(file, 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
      for (const id of new Set([...text.matchAll(/<ds-([a-z0-9-]+)/g)].map((match) => match[1]))) {
        if (spaceOfComponent.has(id) && !chainOf(space).includes(spaceOfComponent.get(id))) errors.push(`${relative(CONTENT, file).split(sep).join("/")}: uses ds-${id}, a component of ${spaceOfComponent.get(id)}, not seen from ${space || 'the shared space'} (move it up to a space both see)`);
      }
    }
  }
  // A page uses the components, it does not rewrite their markup (a development session would copy the copy):
  // a class equal to a component id, or one of its elements (<id>__…), written in a page means the component's markup
  // was written by hand. Pages are source html, so every occurrence counts, except the element classes that the
  // component's "## Usage" section gives to pages (`.data-table__num` for a cell of the table a page writes).
  const ids = config.components.map(({ id }) => id);
  const allowed = await pageClassesOf(ids);
  for (const file of await filesOf(inSpaces(['pages']).flatMap((item) => item.folders), ['.html'])) {
    const text = await readFile(file, 'utf8');
    const classes = [...text.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
    const found = classes.filter((name) => ids.some((id) => name === id || (name.startsWith(`${id}__`) && !allowed.has(name))));
    if (found.length) warnings.push(`${relative(CONTENT, file)}: component markup written by hand (${[...new Set(found)].join(', ')}), use the ds- element`);
  }
}

// The element classes (<id>__…) that a component's "## Usage" section names: a page may write those
async function pageClassesOf(ids) {
  const allowed = new Set();
  for (const id of ids) {
    const space = spaceOf(config.components.find((component) => component.id === id));
    const doc = await readFile(join(UI, space, 'components', id, `${id}.md`), 'utf8').catch(() => '');
    const usage = doc.split(/^## /m).find((section) => section.startsWith('Usage')) ?? '';
    for (const match of usage.matchAll(new RegExp(`\\b${id}__[\\w-]+`, 'g'))) allowed.add(match[0]);
  }
  return allowed;
}

// A finished change has every section of changes/_TEMPLATE.md, so a development session finds what it needs
async function checkChangeSections() {
  const template = await readFile(join(UI, 'changes', '_TEMPLATE.md'), 'utf8').catch(() => '');
  const headings = [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1].trim());
  for (const change of await readChanges()) {
    if (change.status !== 'done') continue;
    const text = await readFile(join(UI, change.file), 'utf8');
    const missing = headings.filter((heading) => !new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm').test(text));
    if (missing.length) warnings.push(`${change.file}: sections missing (${missing.join(', ')})`);
  }
}

// design.json "delivery" (npm run deliver): where the design goes in the developers' repository
function checkDelivery() {
  const delivery = config.delivery;
  if (delivery === undefined) return;
  if (typeof delivery?.repository !== 'string' || !delivery.repository.trim()) errors.push('design.json: "delivery.repository" is the developers\' repository (a git URL or a local path)');
  for (const name of ['base', 'folder']) if (delivery?.[name] !== undefined && typeof delivery[name] !== 'string') errors.push(`design.json: "delivery.${name}" is a text`);
  for (const part of Object.keys(delivery?.paths ?? {})) if (!['ui', 'architecture', 'documents'].includes(part)) warnings.push(`design.json: "delivery.paths" has an unknown part ${part}`);
}

// design.json "features": which parts of the toolkit the project uses (each true or false; absent means used)
// design.json "folder" of a page or a component: how the toolkit groups them (mobile/onboarding); the files stay flat
function checkFolderNames() {
  for (const entry of [...config.pages, ...config.components]) {
    if (entry.folder !== undefined && (typeof entry.folder !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/.test(entry.folder))) {
      errors.push(`design.json: "folder" of ${entry.id} is kebab-case folders (mobile/onboarding)`);
    }
  }
  // "folders": the empty folders of the pages and of the components, kept until deleted ({ "pages": ["client-front-end"] });
  // the shared space's at the root of design.json, a space's in its entry of "spaces"
  for (const holder of [config, ...(config.spaces ?? [])]) {
    const where = holder === config ? 'design.json: "folders"' : `design.json: "folders" of the space ${holder.id}`;
    if (holder.folders === undefined) continue;
    if (typeof holder.folders !== 'object' || Array.isArray(holder.folders)) {
      errors.push(`${where} is { "pages": [...], "components": [...] }`);
      continue;
    }
    for (const [name, list] of Object.entries(holder.folders)) {
      if (!['pages', 'components'].includes(name)) errors.push(`${where}: ${name} is not a part with folders (pages, components)`);
      else if (!Array.isArray(list) || list.some((folder) => typeof folder !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/.test(folder))) errors.push(`${where}: ${name} is a list of kebab-case folders (mobile/onboarding)`);
    }
  }
}

function checkFeatures() {
  if (config.features === undefined) return;
  const parts = ['ui', 'wireframes', 'architecture', 'documents'];
  if (typeof config.features !== 'object' || Array.isArray(config.features)) return errors.push('design.json: "features" is an object such as { "architecture": false }');
  for (const [name, value] of Object.entries(config.features)) {
    if (!parts.includes(name)) warnings.push(`design.json: "features" has an unknown part ${name} (${parts.join(', ')})`);
    else if (typeof value !== 'boolean') errors.push(`design.json: "features.${name}" must be true or false`);
  }
}

// The architecture diagrams (content/architecture/diagrams/<id>.json): well formed, their shapes known, their image there;
// the project's shapes (content/architecture/shapes/*.svg) readable
async function checkDiagrams() {
  const shapeErrors = [];
  const shapes = await listShapes({ errors: shapeErrors });
  errors.push(...shapeErrors);
  const folder = join(CONTENT, 'architecture', 'diagrams');
  // every folder: an id holds its folders (mobile/onboarding)
  const files = (await readdir(folder, { recursive: true }).catch(() => [])).map((file) => file.split(sep).join('/'));
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    const id = file.slice(0, -5);
    let diagram;
    try {
      const raw = JSON.parse(await readFile(join(folder, file), 'utf8'));
      diagram = normalizeDiagram(raw, new Set(shapes.keys()), new Date().toISOString().slice(0, 10));
      const lost = (raw.links ?? []).length - diagram.links.length;
      if (lost) warnings.push(`architecture/diagrams/${file}: ${lost} link(s) to an element that does not exist (dropped at the next save)`);
    } catch (error) {
      errors.push(`architecture/diagrams/${file}: ${error.message}`);
      continue;
    }
    if (diagram.id !== id) errors.push(`architecture/diagrams/${file}: its id is ${diagram.id}, the file must be named ${diagram.id}.json`);
    const [json, svg] = await Promise.all([stat(join(folder, file)), stat(join(folder, `${id}.svg`)).catch(() => null)]);
    if (!svg) warnings.push(`architecture/diagrams/${id}.svg: missing (npm run diagrams -- svg makes it)`);
    else if (svg.mtimeMs + 1000 < json.mtimeMs) warnings.push(`architecture/diagrams/${id}.svg: older than its JSON (npm run diagrams -- svg makes it again)`);
  }
}

// The documents (content/documents/, content/architecture/docs/): every canvas they show exists
async function checkDocuments() {
  const exists = async (path) => Boolean(await stat(path).catch(() => null));
  for (const root of DOCUMENT_ROOTS) {
    for (const { path } of await listDocuments(root)) {
      for (const embed of readEmbeds((await readDocument(path)).text)) {
        const file = embed.kind === 'diagram' ? join(CONTENT, 'architecture', 'diagrams', `${embed.id}.json`) : embed.kind === 'wireframe' ? join(UI, 'wireframes', `${embed.id}.json`) : join(CONTENT, EMBED_FILES.page(embed.id));
        if (!(await exists(file))) warnings.push(`${path}: shows ${embed.kind} ${embed.id}, which does not exist (renamed, moved or deleted?)`);
      }
    }
  }
}

// The owner's wireframes (content/wireframes/<id>.json): each one well formed, named after its id, with its image (<id>.svg)
async function checkWireframes() {
  const folder = join(UI, 'wireframes');
  // every folder: an id holds its folders (mobile/onboarding)
  const files = (await readdir(folder, { recursive: true }).catch(() => [])).map((file) => file.split(sep).join('/'));
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    const id = file.slice(0, -5);
    let wireframe;
    try {
      wireframe = normalize(JSON.parse(await readFile(join(folder, file), 'utf8')), new Date().toISOString().slice(0, 10));
    } catch (error) {
      errors.push(`wireframes/${file}: ${error.message}`);
      continue;
    }
    if (wireframe.id !== id) errors.push(`wireframes/${file}: its id is ${wireframe.id}, the file must be named ${wireframe.id}.json`);
    const [json, svg] = await Promise.all([stat(join(folder, file)), stat(join(folder, `${id}.svg`)).catch(() => null)]);
    if (!svg) warnings.push(`wireframes/${id}.svg: missing (npm run wireframes -- svg makes it)`);
    else if (svg.mtimeMs + 1000 < json.mtimeMs) warnings.push(`wireframes/${id}.svg: older than its JSON (npm run wireframes -- svg makes it again)`);
  }
  for (const file of files.filter((name) => name.endsWith('.svg'))) {
    if (!files.includes(file.replace(/\.svg$/, '.json'))) warnings.push(`wireframes/${file}: no ${file.replace(/\.svg$/, '.json')} (the JSON is the source)`);
  }
}

// page.md and the component .md files explain the design to the development session, in its technology (design.json "target")
async function checkDevelopmentSections() {
  if (!config.target?.frontend) warnings.push('design.json: no "target" (how the application\'s front end is built; see references/structure.md)');
  const docs = [
    ...config.pages.map((page) => join(spaceOf(page), 'pages', page.id, 'page.md')),
    ...config.components.map((component) => join(spaceOf(component), 'components', component.id, `${component.id}.md`)),
  ];
  for (const doc of docs) {
    const text = await readFile(join(UI, doc), 'utf8').catch(() => null);
    if (text === null) continue;
    const missing = ['How the design builds it', 'Implementing it'].filter((heading) => !new RegExp(`^## ${heading}`, 'm').test(text));
    if (missing.length) warnings.push(`${doc.replaceAll('\\', '/')}: sections missing (${missing.join(', ')})`);
  }
}

// A theme (tokens/themes/<id>.css) only gives other values to the tokens of tokens/tokens.css, and is listed in design.json
async function checkThemes() {
  const base = new Set([...(await readFile(join(UI, 'tokens', 'tokens.css'), 'utf8')).matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]));
  const listed = new Set((config.themes ?? []).map((theme) => theme.id));
  for (const file of await filesOf([join('tokens', 'themes')], ['.css'])) {
    const id = file.split(/[\\/]/).pop().replace(/\.css$/, '');
    if (!listed.has(id)) errors.push(`tokens/themes/${id}.css: theme not listed in design.json "themes"`);
    const unknown = [...(await readFile(file, 'utf8')).matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]).filter((name) => !base.has(name));
    if (unknown.length) warnings.push(`tokens/themes/${id}.css: tokens not in tokens.css (${unknown.join(', ')})`);
  }
  for (const id of listed) if (!(await stat(join(UI, 'tokens', 'themes', `${id}.css`)).catch(() => null))) errors.push(`design.json: theme ${id} has no tokens/themes/${id}.css`);
  // a space's theme files give its own values in a listed theme, to tokens of its chain
  for (const space of SPACES.slice(1)) {
    const chain = new Set();
    for (const level of chainOf(space.id)) for (const match of (await readFile(join(UI, level, 'tokens', 'tokens.css'), 'utf8').catch(() => '')).matchAll(/^\s*(--[\w-]+)\s*:/gm)) chain.add(match[1]);
    for (const file of await filesOf([join(space.id, 'tokens', 'themes')], ['.css'])) {
      const id = file.split(/[\\/]/).pop().replace(/\.css$/, '');
      if (!listed.has(id)) errors.push(`${space.id}/tokens/themes/${id}.css: theme not listed in design.json "themes"`);
      const unknown = [...(await readFile(file, 'utf8')).matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]).filter((name) => !chain.has(name));
      if (unknown.length) warnings.push(`${space.id}/tokens/themes/${id}.css: tokens not in the tokens of its chain (${unknown.join(', ')})`);
    }
  }
  if (config.theme && config.theme !== 'base' && !listed.has(config.theme)) errors.push(`design.json: "theme" ${config.theme} is not a listed theme`);
}

async function checkScreenshotsFreshness() {
  // ui/screenshots/ is not committed: a fresh checkout has none, which is normal (one line, not one per page)
  if (!(await stat(join(UI, 'screenshots', 'pages')).catch(() => null)) && !(await stat(join(UI, 'screenshots', 'components')).catch(() => null))) {
    warnings.push(`no ${DESIGN_DIR}/ui/screenshots/ yet (not committed): npm run shoot -- <target> before looking at a design`);
    return;
  }
  for (const [kind, entries] of [['pages', config.pages], ['components', config.components]]) {
    for (const entry of entries) {
      const { id } = entry;
      const where = `${dirOf(spaceOf(entry))}${kind}/${id}`;
      const shots = await filesOf([join('screenshots', spaceOf(entry), kind, id)], ['.png'], UI);
      if (!shots.length) {
        warnings.push(`${where}: no screenshot yet (npm run shoot)`);
        continue;
      }
      const newestSource = Math.max(...(await mtimes(await filesOf([join(spaceOf(entry), kind, id)], ['.html', '.css', '.js', '.json']))));
      if (Math.min(...(await mtimes(shots))) < newestSource) warnings.push(`${where}: screenshots older than the design (npm run shoot)`);
    }
  }
}

async function checkJournal() {
  const changes = await readChanges();
  const decisions = await readDecisions();
  errors.push(...journalErrors(changes, decisions));
  changes
    .filter((change) => change.status === 'done' && change.backlog !== 'synced')
    .forEach((change) => warnings.push(`${change.file}: done but not in the backlog yet (npm run status)`));
  const toMemory = decisions.filter((decision) => !decision.memory?.startsWith('synced') && decision.memory !== 'not used').length;
  if (toMemory) warnings.push(`DECISIONS.md: ${toMemory} decision(s) not in the shared memory yet (npm run status)`);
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
