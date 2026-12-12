// The Markdown documents of the design: content/documents/ (features, plans, notes…) and content/architecture/docs/
// (architecture documents), in folders as deep as wanted. Read and written by the documents screens (through serve.mjs)
// and listed by npm run documents. A path is relative to content/: documents/mobile/onboarding.md.
//   listDocuments(root)          [{ path, title, folder, updated }] of documents/ or architecture/docs/
//   readDocument(path)           { path, text }
//   writeDocument(path, text, { create })   writes it (create: refuses an existing file)
//   moveDocument(from, to)       renames or moves it (refuses to overwrite)
//   deleteDocument(path)
//   readEmbeds(text)             the canvases the document shows (see lib/markdown.js, "Embeds")
//   relinkEmbeds(kind, from, to) a canvas moved or renamed: every document that shows it follows (the wireframe and
//                                diagram stores call it); a moved document's own links to its canvases follow too
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { CONTENT } from './paths.mjs';
import { fillFolder, keepFolder } from './folders-store.mjs';
import { dirname, join, relative, sep } from 'node:path';
import { EMBED_FILES, relativePath, renderMarkdown } from '../lib/markdown.js';

export const ROOTS = ['documents', 'architecture/docs'];
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function checkPath(path) {
  const clean = String(path ?? '').replace(/\\/g, '/');
  const root = ROOTS.find((name) => clean.startsWith(`${name}/`));
  const rest = root ? clean.slice(root.length + 1).split('/') : [];
  if (!root || !clean.endsWith('.md') || !rest.length || !rest.every((part) => SEGMENT.test(part) && !part.includes('..'))) {
    throw new Error(`Not a document path: ${path} (documents/<folders>/<name>.md or architecture/docs/<folders>/<name>.md)`);
  }
  return clean;
}

const titleOf = (text, path) => text.match(/^#\s+(.+?)\s*#*\s*$/m)?.[1] ?? path.split('/').pop().replace(/\.md$/, '');

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat();
}

export async function listDocuments(root) {
  if (!ROOTS.includes(root)) throw new Error(`Not a documents folder: ${root}`);
  const base = join(CONTENT, root);
  const files = (await walk(base)).filter((file) => file.endsWith('.md'));
  const out = await Promise.all(files.map(async (file) => {
    const path = `${root}/${relative(base, file).split(sep).join('/')}`;
    const [text, info] = await Promise.all([readFile(file, 'utf8'), stat(file)]);
    return { path, title: titleOf(text, path), folder: path.slice(root.length + 1).split('/').slice(0, -1).join('/'), updated: info.mtime.toISOString().slice(0, 10) };
  }));
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readDocument(path) {
  const clean = checkPath(path);
  return { path: clean, text: await readFile(join(CONTENT, clean), 'utf8') };
}

export async function writeDocument(path, text, { create = false } = {}) {
  const clean = checkPath(path);
  const file = join(CONTENT, clean);
  if (create && (await stat(file).catch(() => null))) throw new Error(`${clean} already exists`);
  const body = String(text ?? '');
  if (body.length > 2_000_000) throw new Error('A document is at most 2 MB');
  await mkdir(dirname(file), { recursive: true });
  await fillFolder(dirname(file));
  await writeFile(file, body.endsWith('\n') ? body : `${body}\n`, 'utf8');
  return { path: clean };
}

export async function moveDocument(from, to) {
  const [source, target] = [checkPath(from), checkPath(to)];
  if (await stat(join(CONTENT, target)).catch(() => null)) throw new Error(`${target} already exists`);
  await mkdir(dirname(join(CONTENT, target)), { recursive: true });
  await fillFolder(dirname(join(CONTENT, target)));
  await rename(join(CONTENT, source), join(CONTENT, target));
  await fixEmbedPaths(target);
  await keepFolder(dirname(join(CONTENT, source)), join(CONTENT, source.startsWith('documents/') ? 'documents' : 'architecture/docs'));
  return { path: target };
}

export async function deleteDocument(path) {
  const clean = checkPath(path);
  await rm(join(CONTENT, clean), { force: true });
  await keepFolder(dirname(join(CONTENT, clean)), join(CONTENT, clean.startsWith('documents/') ? 'documents' : 'architecture/docs'));
  return { path };
}

export const readEmbeds = (text) => renderMarkdown(text).embeds;

// ![alt](path "dezaign:kind/id?query") or [alt](path "dezaign:page/id?query"): the path is made again from the id
const EMBED_LINK = /(!?)\[([^\]]*)\]\(([^)\s]+)\s+"dezaign:(diagram|wireframe|page)\/([a-z0-9/-]+)(\?[^"\s]*)?"\)/g;
function relink(text, documentPath, rename = () => null) {
  const folder = dirname(documentPath);
  return text.replace(EMBED_LINK, (match, bang, alt, path, kind, id, query = '') => {
    const next = rename(kind, id) ?? id;
    return `${bang}[${alt}](${relativePath(folder, EMBED_FILES[kind](next))} "dezaign:${kind}/${next}${query}")`;
  });
}
async function rewrite(path, change) {
  const file = join(CONTENT, path);
  const text = await readFile(file, 'utf8');
  const next = change(text);
  if (next !== text) await writeFile(file, next, 'utf8');
}
// a document moved: its own links to its canvases start from its new folder
export async function fixEmbedPaths(path) {
  await rewrite(checkPath(path), (text) => relink(text, path));
}
// a page moved into another space, or its space renamed: rename(ref) gives its new reference (or the same one)
export async function relinkPages(rename) {
  for (const root of ROOTS) {
    for (const { path } of await listDocuments(root)) {
      await rewrite(path, (text) => relink(text, path, (kind, id) => (kind === 'page' && rename(id) !== id ? rename(id) : null)));
    }
  }
}
export async function relinkEmbeds(kind, from, to) {
  for (const root of ROOTS) {
    for (const { path } of await listDocuments(root)) {
      await rewrite(path, (text) => relink(text, path, (embedKind, id) => (embedKind === kind && id === from ? to : null)));
    }
  }
}

