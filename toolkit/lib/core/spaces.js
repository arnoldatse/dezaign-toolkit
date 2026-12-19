// The spaces of the UI design: parts of the design that inherit from the ones above them (client, client/web,
// client/mobile, admin/web…). The root of content/ui/ is the shared space (id ''): what it holds applies to every space.
// A space is a folder content/ui/<space>/ with the same folders as the root, all optional: pages/, components/, spec/,
// tokens/ (tokens.css, themes/<id>.css), styles/, i18n/<lang>.json. design.json lists them ("spaces": [{ id, title,
// platform, viewports }]) and gives each page and component its space ("space": "client/web"; absent: shared).
// What a page sees is its chain, from the shared space down to its own: the tokens and the styles of every level in that
// order (a lower level adds tokens or gives them another value), the texts merged (a key of a lower level wins), the
// components of every level (never those of a sibling space). Used by the toolkit's screens and by its tools (no DOM).
//   chainOf('client/web')          ['', 'client', 'client/web']
//   dirOf(space)                   'client/web/' ('' for the shared space): the prefix of its files under content/ui/ and of its URLs
//   spaceOf(entry)                 a page's or a component's space ('' when shared)
//   pagePath(entry)  componentPath(entry)  specPath(space)   their URLs (/client/web/pages/home/)
//   refOf(entry)                   'client/web/home': a page in an embed, a screenshot target
//   spaceOfPath(pathname)          the space of a URL ('' when shared; null when not a page, a component or a spec)
//   entryOfPath(config, pathname)  the page or component a URL shows, { kind, entry } or null
//   checkSpaceId(id)               the id cleaned, or an error
//   cleanSpaceId(id)               the id trimmed, without the slashes at its ends (not checked)

// the folders of the UI design, and the screens of the toolkit (a URL is looked up in toolkit/ first): never a space's name
export const RESERVED = new Set(['pages', 'components', 'spec', 'tokens', 'styles', 'i18n', 'wireframes', 'changes', 'screenshots', 'shared',
  'lib', 'list', 'tools', 'shapes', 'architecture', 'comments', 'documents', 'frame', 'preferences', 'themes']);
const SEGMENT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// the id as written, without spaces around it nor slashes at its ends (not checked: spaceIdProblem says what is wrong)
export const cleanSpaceId = (id) => String(id ?? '').trim().replace(/^\/+|\/+$/g, '');

// What is wrong with a space id, or null: { code: 'space-id' | 'space-name-reserved', message, reserved? }
export function spaceIdProblem(id) {
  const clean = cleanSpaceId(id);
  const parts = clean.split('/');
  if (!clean || !parts.every((part) => SEGMENT.test(part))) return { code: 'space-id', message: `A space is kebab-case names separated by / (client, client/web): ${id}` };
  const reserved = parts.find((part) => RESERVED.has(part));
  return reserved ? { code: 'space-name-reserved', message: `"${reserved}" is a folder of the design, not a space name`, reserved } : null;
}

export function checkSpaceId(id) {
  const problem = spaceIdProblem(id);
  if (problem) throw new Error(problem.message);
  return cleanSpaceId(id);
}

export const chainOf = (space = '') => ['', ...(space ? space.split('/').map((x, index, parts) => parts.slice(0, index + 1).join('/')) : [])];
export const dirOf = (space = '') => (space ? `${space}/` : '');
export const spaceOf = (entry) => entry?.space ?? '';
export const parentOf = (space) => space.split('/').slice(0, -1).join('/');
export const pagePath = (entry) => `/${dirOf(spaceOf(entry))}pages/${entry.id}/`;
export const componentPath = (entry) => `/${dirOf(spaceOf(entry))}components/${entry.id}/demo.html`;
export const specPath = (space = '') => `/${dirOf(space)}spec/`;
export const refOf = (entry) => `${dirOf(spaceOf(entry))}${entry.id}`;

export function spaceOfPath(pathname) {
  const match = String(pathname).match(/^\/(?:(.+?)\/)?(pages|components|spec)(\/|$)/);
  return match ? match[1] ?? '' : null;
}

export function entryOfPath(config, pathname) {
  const match = String(pathname).match(/^\/(?:(.+?)\/)?(pages|components)\/([\w-]+)\//);
  if (!match) return null;
  const [, space = '', kind, id] = match;
  const entry = (config[kind] ?? []).find((item) => item.id === id && spaceOf(item) === space);
  return entry ? { kind: kind === 'pages' ? 'page' : 'component', entry } : null;
}

// A page's reference in an embed or a screenshot target ('client/web/home'): its space and its id
export function splitRef(config, ref) {
  const parts = String(ref).split('/');
  const id = parts.pop();
  return { space: parts.join('/'), id, entry: (config.pages ?? []).find((page) => page.id === id && spaceOf(page) === parts.join('/')) ?? null };
}

// The spaces of the design, the shared one first, each with its title (the shared one: titleOfShared)
export function spacesOf(config, titleOfShared = 'Shared') {
  return [{ id: '', title: titleOfShared }, ...(config.spaces ?? []).slice().sort((a, b) => a.id.localeCompare(b.id))];
}
