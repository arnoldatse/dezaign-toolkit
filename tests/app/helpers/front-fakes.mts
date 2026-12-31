// In-memory fakes of the ports of the front-end app (CR-16: no more than each port promises; the contract suites run on them).
import type { CommentDraft, CommentRepository } from '../../../dist/toolkit/lib/app/comments/ports.js';
import type { DescribedSpace, DesignSource, Navigation } from '../../../dist/toolkit/lib/app/design/ports.js';
import type { CanvasCatalog, DocumentRepository, EmbedChoice } from '../../../dist/toolkit/lib/app/documents/ports.js';
import type { StyleDeclaration, StyleRepository, TextReading, TextRepository, TextWrite } from '../../../dist/toolkit/lib/app/edit/ports.js';
import type { FolderRepository } from '../../../dist/toolkit/lib/app/folders/ports.js';
import type { Preferences, TabMemory, ToolbarPlace } from '../../../dist/toolkit/lib/app/preferences/ports.js';
import { RefusedError, UnreachableError } from '../../../dist/toolkit/lib/app/shared/errors.js';
import type { Notice, Notifier } from '../../../dist/toolkit/lib/app/shared/ports.js';
import type { EntryMove, MovedEntry, SpaceRepository } from '../../../dist/toolkit/lib/app/spaces/ports.js';
import type { NewTheme, ThemeRepository, TokenValue } from '../../../dist/toolkit/lib/app/themes/ports.js';
import type { DesignConfig } from '../../../dist/toolkit/lib/core/design-config.js';
import type { CommentStatus, ReviewComment } from '../../../dist/toolkit/lib/core/review-comment.js';
import type { View } from '../../../dist/toolkit/lib/core/view-zoom.js';

/** How a fake server answers: it does, it says no, it cannot be reached, or what it says cannot be read. */
export type Server = 'up' | 'refusing' | 'down' | 'unreadable';

function unreachable(): never {
  throw new UnreachableError('fetch failed', { cause: new TypeError('fetch failed') });
}

/** An accepted answer that is not JSON. */
function readable(server: Server) {
  if (server === 'unreadable') throw new SyntaxError('Unexpected token');
}

function answer(server: Server) {
  if (server === 'down') unreachable();
  if (server === 'refusing') throw new RefusedError('No.');
  readable(server);
}

const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const movedPath = (path: string, from: string, to: string) => (inside(path, from) ? to + path.slice(from.length) : path);

const refuse = (message: string): never => {
  throw new RefusedError(message);
};

export class FakeDesignSource implements DesignSource {
  server: Server = 'up';
  /** what was asked, in order */
  readonly reads: string[] = [];
  config: DesignConfig = { name: 'Shop', languages: ['en', 'fr'], defaultLanguage: 'en', viewports: {}, pages: [], components: [] };
  comments: ReviewComment[] = [];
  spaces: DescribedSpace[] = [];
  sheets: Record<string, string> = {};

  async readConfig() {
    this.reads.push('/design.json');
    if (this.server === 'down') unreachable();
    readable(this.server);
    return this.config;
  }

  async readComments() {
    this.reads.push('/__comments');
    readable(this.server);
    return this.server === 'up' ? this.comments : [];
  }

  async readSpaces() {
    this.reads.push('/__spaces');
    readable(this.server);
    return this.server === 'up' ? this.spaces : [];
  }

  async readTokenSheet(space: string) {
    this.reads.push(`sheet ${space}`);
    return this.server === 'up' || this.server === 'unreadable' ? this.sheets[space] ?? '' : '';
  }
}

export class FakeNavigation implements Navigation {
  readonly went: string[] = [];

  replace(href: string) {
    this.went.push(href);
  }
}

export class FakeNotifier implements Notifier {
  readonly notices: Notice[] = [];

  say(notice: Notice) {
    this.notices.push(notice);
  }
}

function broken(): never {
  throw new SyntaxError('Unexpected token');
}

export class FakePreferences implements Preferences {
  readonly values = new Map<string, unknown>();
  /** what is kept as JSON cannot be read */
  unreadable = false;

  #get<Value>(key: string, fallback: Value): Value {
    return this.values.has(key) ? structuredClone(this.values.get(key) as Value) : fallback;
  }

  #set(key: string, value: unknown) {
    this.values.set(key, structuredClone(value));
  }

  designLanguage() { return this.#get<string | null>('lang', null); }
  setDesignLanguage(language: string) { this.#set('lang', language); }
  previewTheme() { return this.#get<string | null>('theme', null); }
  setPreviewTheme(theme: string) { this.#set('theme', theme); }
  clearPreviewTheme() { this.values.delete('theme'); }
  toolkitLanguage() { return this.#get<string | null>('toolkit-lang', null); }
  setToolkitLanguage(language: string) { this.#set('toolkit-lang', language); }
  toolkitAppearance() { return this.#get<string | null>('appearance', null); }
  setToolkitAppearance(appearance: string) { this.#set('appearance', appearance); }
  toolbarPosition() { return this.#get<string | null>('position', null); }
  setToolbarPosition(position: string) { this.#set('position', position); }
  toolbarPlace() { return this.unreadable ? broken() : this.#get<ToolbarPlace | null>('place', null); }
  setToolbarPlace(place: ToolbarPlace) { this.#set('place', place); }
  clearToolbarPlace() { this.values.delete('place'); }
  toolbarCollapsed() { return this.#get('collapsed', false); }
  setToolbarCollapsed(collapsed: boolean) { this.#set('collapsed', collapsed); }
  toolbarKeys() { return this.#get('keys', true); }
  setToolbarKeys(on: boolean) { this.#set('keys', on); }
  toolbarIntroSeen() { return this.#get('intro', false); }
  markToolbarIntroSeen() { this.#set('intro', true); }
  hiddenParts() { return this.unreadable ? [] : this.#get<string[]>('hidden', []); }
  setHiddenParts(parts: readonly string[]) { this.#set('hidden', parts); }
  closedSpaces() { return this.unreadable ? new Set<string>() : this.#get('spaces', new Set<string>()); }
  setClosedSpaces(spaces: ReadonlySet<string>) { this.#set('spaces', spaces); }
  closedFolders(area: string) { return this.unreadable ? new Set<string>() : this.#get(`folders.${area}`, new Set<string>()); }
  setClosedFolders(area: string, folders: ReadonlySet<string>) { this.#set(`folders.${area}`, folders); }
  wireframeRecognise() { return this.#get('recognise', true); }
  setWireframeRecognise(on: boolean) { this.#set('recognise', on); }
}

export class FakeTabMemory implements TabMemory {
  readonly values = new Map<string, unknown>();
  /** what is kept as JSON cannot be read */
  unreadable = false;

  #get<Value>(key: string): Value | null {
    return this.values.has(key) ? structuredClone(this.values.get(key) as Value) : null;
  }

  #set(key: string, value: unknown) {
    this.values.set(key, structuredClone(value));
  }

  mode() { return this.#get<string>('mode'); }
  setMode(mode: string) { this.#set('mode', mode); }
  boardView() { return this.unreadable ? broken() : this.#get<View>('board'); }
  setBoardView(view: View) { this.#set('board', view); }
  boardSpace() { return this.#get<string>('board-space'); }
  setBoardSpace(space: string) { this.#set('board-space', space); }
  spaceNote() { return this.#get<string>('note'); }
  setSpaceNote(note: string) { this.#set('note', note); }
  clearSpaceNote() { this.values.delete('note'); }
  editGroups() { return this.unreadable ? broken() : this.#get<Set<string>>('groups'); }
  setEditGroups(groups: ReadonlySet<string>) { this.#set('groups', groups); }
}

const withParents = (folder: string) => folder.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'));

export class FakeFolderRepository implements FolderRepository {
  server: Server = 'up';
  /** each write as it was asked */
  readonly writes: unknown[][] = [];
  // by "area|space"
  readonly #folders = new Map<string, Set<string>>();
  readonly #items = new Map<string, Set<string>>();
  // the folder of a page or a component, whose id does not hold it: by "area|space|id"
  readonly #placed = new Map<string, string>();

  addItem(area: string, space: string, id: string) {
    this.#of(this.#items, area, space).add(id);
  }

  #of(map: Map<string, Set<string>>, area: string, space: string) {
    const key = `${area}|${space}`;
    const found = map.get(key) ?? new Set<string>();
    map.set(key, found);
    return found;
  }

  async list(area: string, space: string) {
    readable(this.server);
    return this.server === 'up' ? [...this.#of(this.#folders, area, space)] : [];
  }

  async create(area: string, space: string, path: string) {
    this.writes.push(['create', area, space, path]);
    answer(this.server);
    const folders = this.#of(this.#folders, area, space);
    if (folders.has(path)) refuse(`The folder exists: ${path}`);
    for (const folder of withParents(path)) folders.add(folder);
    return path;
  }

  async rename(area: string, space: string, path: string, to: string) {
    this.writes.push(['rename', area, space, path, to]);
    answer(this.server);
    if (to === path) return;
    const folders = this.#of(this.#folders, area, space);
    if (inside(to, path) && to !== path) refuse(`A folder cannot go into itself: ${path}`);
    if (!folders.has(path)) refuse(`No folder: ${path}`);
    if (folders.has(to)) refuse(`The folder exists: ${to}`);
    const entry = area === 'pages' || area === 'components';
    if (entry) {
      for (const [key, folder] of this.#placed) if (key.startsWith(`${area}|${space}|`)) this.#placed.set(key, movedPath(folder, path, to));
    }
    for (const set of entry ? [folders] : [folders, this.#of(this.#items, area, space)]) {
      const next = [...set].map((id) => movedPath(id, path, to));
      set.clear();
      for (const id of next) set.add(id);
    }
    for (const folder of withParents(to)) folders.add(folder);
  }

  async remove(area: string, space: string, path: string) {
    this.writes.push(['remove', area, space, path]);
    answer(this.server);
    const folders = this.#of(this.#folders, area, space);
    if (!folders.has(path) && area !== 'pages' && area !== 'components') refuse(`No folder: ${path}`);
    const entry = area === 'pages' || area === 'components';
    const holds = (id: string) => (entry ? inside(this.#placed.get(`${area}|${space}|${id}`) ?? '', path) : id.startsWith(`${path}/`));
    if ([...this.#of(this.#items, area, space)].some(holds)) refuse(`The folder is not empty: ${path}`);
    for (const folder of [...folders]) if (folder === path || folder.startsWith(`${path}/`)) folders.delete(folder);
  }

  async moveItem(area: string, space: string, id: string, to: string) {
    this.writes.push(['move', area, space, id, to]);
    answer(this.server);
    const items = this.#of(this.#items, area, space);
    const name = id.split('/').pop() as string;
    // a page or a component keeps its id
    const entry = area === 'pages' || area === 'components';
    const moved = entry ? id : to ? `${to}/${name}` : name;
    if (!items.has(id)) {
      if (!entry && moved === id) return id;
      refuse(`No item: ${id}`);
    }
    items.delete(id);
    items.add(moved);
    if (entry) this.#placed.set(`${area}|${space}|${id}`, to);
    if (to) for (const folder of withParents(to)) this.#of(this.#folders, area, space).add(folder);
    return moved;
  }
}

export class FakeSpaceRepository implements SpaceRepository {
  server: Server = 'up';
  readonly writes: unknown[][] = [];
  readonly spaces = new Map<string, { title: string; spec: boolean }>();
  /** "kind/id" of each page or component -> its space ('' for the shared one) */
  readonly entries = new Map<string, string>();
  /** what the next move answers */
  moved: MovedEntry = { texts: 0, kept: [] };

  #known(id: string) {
    return this.spaces.get(id) ?? refuse(`No space: ${id}`);
  }

  async create(id: string, title: string) {
    this.writes.push(['create', id, title]);
    answer(this.server);
    if (this.spaces.has(id)) refuse(`The space exists: ${id}`);
    this.spaces.set(id, { title, spec: false });
  }

  async setTitle(id: string, title: string) {
    this.writes.push(['setTitle', id, title]);
    answer(this.server);
    this.#known(id).title = title;
  }

  async rename(id: string, to: string) {
    this.writes.push(['rename', id, to]);
    answer(this.server);
    if (to === id) return;
    if (inside(to, id) && to !== id) refuse(`A space cannot go into itself: ${id}`);
    this.#known(id);
    if (this.spaces.has(to)) refuse(`The space exists: ${to}`);
    for (const [name, space] of [...this.spaces].filter(([name]) => inside(name, id))) {
      this.spaces.delete(name);
      this.spaces.set(movedPath(name, id, to), space);
    }
    for (const [entry, from] of this.entries) this.entries.set(entry, movedPath(from, id, to));
  }

  async remove(id: string) {
    this.writes.push(['remove', id]);
    answer(this.server);
    const space = this.#known(id);
    if ([...this.spaces.keys()].some((name) => name.startsWith(`${id}/`))) refuse(`The space holds other spaces: ${id}`);
    if (space.spec || [...this.entries.values()].includes(id)) refuse(`The space is not empty: ${id}`);
    this.spaces.delete(id);
  }

  async createSpec(id: string) {
    this.writes.push(['createSpec', id]);
    answer(this.server);
    const space = this.#known(id);
    if (space.spec) refuse(`The space has its spec: ${id}`);
    space.spec = true;
  }

  async moveEntry(move: EntryMove) {
    this.writes.push(['moveEntry', move]);
    answer(this.server);
    if (this.entries.get(`${move.kind}/${move.id}`) !== move.from) refuse(`No entry: ${move.id}`);
    if (move.from === move.to) return {};
    if (move.to) this.#known(move.to);
    this.entries.set(`${move.kind}/${move.id}`, move.to);
    return this.moved;
  }
}

export class FakeCommentRepository implements CommentRepository {
  server: Server = 'up';
  #comments: ReviewComment[] = [];
  #last = 0;

  async list() {
    readable(this.server);
    return this.server === 'up' ? structuredClone(this.#comments) : [];
  }

  #known(id: string) {
    return this.#comments.find((comment) => comment.id === id) ?? refuse(`No comment: ${id}`);
  }

  async add(draft: CommentDraft) {
    answer(this.server);
    this.#last += 1;
    const comment: ReviewComment = { id: `C-${String(this.#last).padStart(3, '0')}`, status: 'open', ...structuredClone(draft), createdOn: '2026-12-23', history: [] };
    this.#comments.push(comment);
    return structuredClone(comment);
  }

  async editText(id: string, text: string) {
    answer(this.server);
    const comment = this.#known(id);
    if (comment.status !== 'open') refuse(`Not open: ${id}`);
    comment.body = text;
    return structuredClone(comment);
  }

  async setStatus(id: string, status: CommentStatus, note: string) {
    answer(this.server);
    const comment = this.#known(id);
    comment.status = status;
    comment.history.push({ on: '2026-12-23', by: 'owner', status, note });
    return structuredClone(comment);
  }

  async remove(id: string) {
    answer(this.server);
    this.#known(id);
    this.#comments = this.#comments.filter((comment) => comment.id !== id);
  }
}

export class FakeStyleRepository implements StyleRepository {
  server: Server = 'up';
  /** each write as it was asked */
  readonly writes: StyleDeclaration[] = [];
  /** "file|selector|property" -> value */
  readonly declarations = new Map<string, string>();

  async write(declaration: StyleDeclaration) {
    const { file, selector, property, value } = declaration;
    this.writes.push({ file, selector, property, value });
    // an accepted answer is not read
    if (this.server !== 'unreadable') answer(this.server);
    if (!file.endsWith('.css')) refuse(`Not a stylesheet: ${file}`);
    const id = `${file}|${selector}|${property}`;
    if (value) this.declarations.set(id, value);
    else this.declarations.delete(id);
  }
}

export class FakeTextRepository implements TextRepository {
  server: Server = 'up';
  /** each call as it was asked */
  readonly reads: [key: string, space: string][] = [];
  readonly writes: TextWrite[] = [];
  languages = ['en', 'fr'];
  /** key -> language -> text */
  readonly values: Record<string, Record<string, string>> = {};
  readonly uses: Record<string, string[]> = {};

  #checkKey(key: string) {
    if (!/^[\w-]+(\.[\w-]+)+$/.test(key)) refuse(`Not a text key: ${key}`);
  }

  async read(key: string, space: string): Promise<TextReading> {
    this.reads.push([key, space]);
    answer(this.server);
    this.#checkKey(key);
    const plural = ['zero', 'one', 'two', 'few', 'many', 'other'].map((form) => `${key}.${form}`).filter((name) => this.values[name]);
    const forms = this.values[key] ? [key] : plural;
    if (!forms.length) refuse(`Unknown text key: ${key}`);
    return {
      forms,
      languages: [...this.languages],
      values: Object.fromEntries(forms.map((form) => [form, Object.fromEntries(this.languages.map((lang) => [lang, this.values[form]?.[lang] ?? null]))])),
      uses: [...(this.uses[key] ?? [])],
    };
  }

  async write(text: TextWrite) {
    this.writes.push({ ...text });
    if (this.server !== 'unreadable') answer(this.server);
    if (!this.languages.includes(text.lang)) refuse(`Not a language of the design: ${text.lang}`);
    this.#checkKey(text.key);
    const known = this.values[text.key] ?? refuse(`A new key: ${text.key}`);
    known[text.lang] = text.value;
  }
}

export class FakeDocumentRepository implements DocumentRepository {
  server: Server = 'up';
  /** what was asked, in order */
  readonly asked: unknown[][] = [];
  /** the text of each document, by path, in the order they are listed */
  readonly texts = new Map<string, string>();

  async list(root: string) {
    this.asked.push(['list', root]);
    readable(this.server);
    if (this.server !== 'up') return [];
    return [...this.texts.keys()].filter((path) => path.startsWith(`${root}/`)).map((path) => {
      const parts = path.slice(root.length + 1).split('/');
      return { path, title: parts.pop()!.replace(/\.md$/, ''), folder: parts.join('/'), updated: '2026-12-23' };
    });
  }

  #known(path: string) {
    return this.texts.get(path) ?? refuse(`No document: ${path}`);
  }

  async read(path: string) {
    this.asked.push(['read', path]);
    answer(this.server);
    return this.#known(path);
  }

  // the answer of a write is not read
  #write() {
    if (this.server !== 'unreadable') answer(this.server);
  }

  async save(path: string, text: string) {
    this.asked.push(['save', path, text]);
    this.#write();
    this.texts.set(path, text);
  }

  async create(path: string, text: string) {
    this.asked.push(['create', path, text]);
    this.#write();
    if (this.texts.has(path)) refuse(`${path} already exists`);
    this.texts.set(path, text);
  }

  async move(from: string, to: string) {
    this.asked.push(['move', from, to]);
    this.#write();
    const text = this.#known(from);
    if (this.texts.has(to)) refuse(`${to} already exists`);
    this.texts.delete(from);
    this.texts.set(to, text);
  }

  async remove(path: string) {
    this.asked.push(['remove', path]);
    if (this.server === 'down') unreachable();
    if (this.server !== 'refusing') this.texts.delete(path);
  }
}

export class FakeCanvasCatalog implements CanvasCatalog {
  server: Server = 'up';
  choices: EmbedChoice[] = [];
  /** the kind whose list alone the server refuses */
  refusedKind: EmbedChoice['kind'] | null = null;

  async list() {
    if (this.server === 'down') unreachable();
    readable(this.server);
    return this.server === 'up' ? structuredClone(this.choices.filter((choice) => choice.kind !== this.refusedKind)) : [];
  }
}

export class FakeThemeRepository implements ThemeRepository {
  server: Server = 'up';
  /** each write as it was asked */
  readonly writes: unknown[][] = [];
  /** each sheet read, as "space|theme" */
  readonly reads: string[] = [];
  /** by "space|theme" */
  readonly sheets = new Map<string, string>();
  themes = new Set<string>();

  async readSheet(space: string, theme: string) {
    this.reads.push(`${space}|${theme}`);
    return this.server === 'up' || this.server === 'unreadable' ? this.sheets.get(`${space}|${theme}`) ?? '' : '';
  }

  // the answer of a write is not read
  #write() {
    if (this.server !== 'unreadable') answer(this.server);
  }

  #known(id: string) {
    if (id !== 'base' && !this.themes.has(id)) refuse(`Unknown theme: ${id}`);
  }

  async setToken(token: TokenValue) {
    this.writes.push(['token', { ...token }]);
    this.#write();
    this.#known(token.theme);
    // only a space has an own value to remove
    if (!token.value && !token.space) refuse('Not an acceptable value: ');
    const key = `${token.space}|${token.theme}`;
    const lines = (this.sheets.get(key) ?? '').split('\n').filter((line) => line && !line.startsWith(`${token.name}:`));
    this.sheets.set(key, [...lines, ...(token.value ? [`${token.name}: ${token.value};`] : [])].join('\n'));
  }

  async create(theme: NewTheme) {
    this.writes.push(['create', { ...theme }]);
    this.#write();
    if (this.themes.has(theme.id)) refuse(`The theme ${theme.id} exists`);
    this.#known(theme.from);
    this.themes.add(theme.id);
    this.sheets.set(`|${theme.id}`, this.sheets.get(`|${theme.from}`) ?? '');
  }

  async setApplication(id: string) {
    this.writes.push(['application', id]);
    this.#write();
    this.#known(id);
  }
}
