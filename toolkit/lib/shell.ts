// The frame of every screen of the toolkit (board, wireframes, frame, themes, comments, preferences): the same top bar with the same
// navigation in the same order, the sidebar with every page and component of the design (status, open comments, filter),
// the drawer below 1024 px, Ctrl/⌘ K to the filter, the appearance switch. Design: design/ (tool-shell, design-tree; DC-001).
// A screen writes <div class="tk-tool-shell" data-current="board" [data-sidebar]> with its .tk-tool-shell__bar,
// .tk-tool-shell__main and .tk-tool-shell__inspector (and its own .tk-tool-shell__sidebar, else data-sidebar gives the
// design tree); startShell() adds the rest.
// The `!`: an element or a data-* attribute read is the one of the markup written here or of the selector just matched; a list
// read at [0] is not empty (tested, or it holds the shared space); a space's button names a space of the tree; a drop target is
// found only while something is dragged.
import { tt, translateTooling } from '/lib/toolkit-i18n.js';
import { applyAppearance, appearance, esc, icon } from '/lib/ui.js';
import { folderTreeHtml, startFolders } from '/lib/folders.js';
import { componentPath, pagePath, parentOf, spaceOf, spacesOf, specPath } from '/lib/spaces.js';
import { confirmDialog, promptDialog, toast } from '/lib/ui.js';
import type { DesignConfig, DesignEntry, Space } from '/lib/core/design-config.js';
import type { Comment } from '../tools/core/comments.mjs';
import type { DescribedSpace, MovedEntry, MoveEntryInput, RenameSpaceInput, SpaceChangeInput, SpaceFiles, SpaceId } from '../tools/app/spaces/use-cases.mjs';

export type Part = keyof NonNullable<DesignConfig['features']>;

/** A space of the tree; the files of a space /__spaces does not know are missing. */
export type ShellSpace = Space & { files: Partial<SpaceFiles> };

export interface DesignItem {
  kind: 'page' | 'component';
  id: string;
  title: string;
  status: DesignEntry['status'];
  folder: string;
  space: string;
  path: string;
}

export interface SpecItem {
  space: string;
  title: string;
  path: string;
}

/** The body of a POST to /__spaces, by action. */
type SpaceRequest =
  | (SpaceChangeInput & { action: 'create' | 'update' })
  | (RenameSpaceInput & { action: 'rename' })
  | (SpaceId & { action: 'delete' | 'spec' })
  | (MoveEntryInput & { action: 'move' });

/** What /__spaces answers to an action. */
type SpaceAnswer<Action> = Action extends 'move' ? MovedEntry : Action extends 'update' ? Space : SpaceId;

// Each screen belongs to a part of the toolkit; a part not shown leaves the navigation (its screens still open from a link)
// the UI design first (board, frame, themes, spec), then the other drawings and writings, then the comments
const NAV: { id: string; href: string; icon: string; label: string; part: Part }[] = [
  { id: 'board', href: '/', icon: 'board', label: 'nav.board', part: 'ui' },
  { id: 'frame', href: '/frame/', icon: 'frame', label: 'nav.frame', part: 'ui' },
  { id: 'themes', href: '/themes/', icon: 'themes', label: 'nav.themes', part: 'ui' },
  { id: 'spec', href: '/spec/', icon: 'spec', label: 'nav.spec', part: 'ui' },
  { id: 'wireframes', href: '/wireframes/', icon: 'wireframe', label: 'nav.wireframes', part: 'wireframes' },
  { id: 'architecture', href: '/architecture/', icon: 'diagram', label: 'nav.architecture', part: 'architecture' },
  { id: 'documents', href: '/documents/', icon: 'document', label: 'nav.documents', part: 'documents' },
  { id: 'comments', href: '/comments/', icon: 'comment', label: 'nav.comments', part: 'ui' },
];

// parsed, not checked: design.json is served as written (npm run check says what is wrong in it)
export const config: DesignConfig = await fetch('/design.json').then((response) => response.json());

// The parts of the toolkit: design.json "features" turns one off for the whole project ({ "architecture": false }); each
// person hides more for their role in the preferences (kept in this browser). Hiding is about what the screens show, not
// about the files: an agent still reads and writes every part.
export const PARTS: Part[] = ['ui', 'wireframes', 'architecture', 'documents'];
export const enabledParts = () => PARTS.filter((part) => config.features?.[part] !== false);
// parsed, not checked: what this browser kept
export const hiddenParts = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem('design.hidden-parts') ?? '[]');
  } catch {
    return [];
  }
};
export const shownParts = () => {
  const shown = enabledParts().filter((part) => !hiddenParts().includes(part));
  return shown.length ? shown : enabledParts();
};
const visibleNav = () => NAV.filter((item) => shownParts().includes(item.part));
// the board is the home of the UI design: without it, the home is the first screen shown (before the board draws itself)
if (location.pathname === '/' && !shownParts().includes('ui') && visibleNav().length) location.replace(visibleNav()[0]!.href);
export const comments: Comment[] = await fetch('/__comments').then((response) => (response.ok ? response.json() : []), () => []);
export const openCount = (path: string) => comments.filter((comment) => comment.page === path && comment.status === 'open').length;
export const designLanguage = () => {
  const asked = new URLSearchParams(location.search).get('lang') ?? localStorage.getItem('design.lang');
  // as: null is not in the list, includes answers false; !: a value in the list is not null
  return config.languages.includes(asked as string) ? asked! : config.defaultLanguage;
};

// The spaces of the UI design (lib/spaces.js), the shared one first, each with the files it has (/__spaces)
const described: DescribedSpace[] = await fetch('/__spaces').then((response) => (response.ok ? response.json() : []), () => []);
export const spaces: ShellSpace[] = spacesOf(config, tt('spaces.shared')).map((space) => ({ ...space, files: described.find((item) => item.id === space.id)?.files ?? {} }));
export const spaceTitle = (id: string) => spaces.find((space) => space.id === id)?.title ?? id;
// Every page and component of the design, with its space and its path (the sidebar, the board, the frame use the same list)
export const items: DesignItem[] = [
  // !: a page of a valid design has a title (not checked here)
  ...config.pages.map((page): DesignItem => ({ kind: 'page', id: page.id, title: page.title!, status: page.status, folder: page.folder ?? '', space: spaceOf(page), path: pagePath(page) })),
  ...config.components.map((component): DesignItem => ({ kind: 'component', id: component.id, title: component.id, status: component.status, folder: component.folder ?? '', space: spaceOf(component), path: componentPath(component) })),
];
// the specs: the shared one, and each space's own
export const specs: SpecItem[] = spaces.filter((space) => !space.id || space.files.spec).map((space) => ({ space: space.id, title: space.id ? tt('spaces.spec-of', { space: space.title }) : tt('board.spec-card'), path: specPath(space.id) }));

export function startShell({ onFilter }: { onFilter?: (query: string) => unknown } = {}) {
  applyAppearance();
  const shell = document.querySelector<HTMLElement>('.tk-tool-shell')!;
  const current = shell.dataset.current;
  const ownSidebar = shell.querySelector('.tk-tool-shell__sidebar');
  const hasSidebar = 'sidebar' in shell.dataset || Boolean(ownSidebar);
  shell.classList.toggle('tk-tool-shell--sidebar', hasSidebar);
  shell.classList.toggle('tk-tool-shell--inspector', Boolean(shell.querySelector('.tk-tool-shell__inspector')));
  shell.dataset.drawer = 'closed';
  const open = comments.filter((comment) => comment.status === 'open').length;
  const nav = visibleNav();
  const links = nav.map((item) => `<a class="tk-tool-shell__link" href="${item.href}"${item.id === current ? ' aria-current="page"' : ''}>${icon(item.icon)}<span class="tk-tool-shell__link-label">${esc(tt(item.label))}</span>${item.id === 'comments' && open ? `<span class="tk-tool-shell__count" aria-label="${esc(tt('shell.open-comments', { n: open }))}">${open}</span>` : ''}</a>`).join('');
  shell.insertAdjacentHTML('afterbegin', `
    <header class="tk-tool-shell__top">
      ${hasSidebar ? `<button type="button" class="tk-tool-shell__icon-button tk-tool-shell__sidebar-toggle" data-shell-drawer aria-expanded="false" aria-label="${esc(tt('shell.sidebar'))}" title="${esc(tt('shell.sidebar'))}">${icon('sidebar')}</button>` : ''}
      <a class="tk-tool-shell__brand" href="${nav[0]?.href ?? '/'}">${icon('logo', 'lg')}<span class="tk-tool-shell__project">${esc(config.name)}</span></a>
      <nav class="tk-tool-shell__nav" aria-label="${esc(tt('nav.label'))}">${links}</nav>
      ${hasSidebar && !ownSidebar ? `<button type="button" class="tk-tool-shell__search" data-shell-search>${icon('search', 'sm')}<span class="tk-tool-shell__search-label">${esc(tt('shell.search'))}</span><kbd class="tk-kbd">Ctrl K</kbd></button>` : '<span class="tk-tool-shell__spacer"></span>'}
      <div class="tk-tool-shell__end">
        <button type="button" class="tk-tool-shell__icon-button" data-shell-appearance aria-label="${esc(tt('shell.appearance'))}" title="${esc(tt('shell.appearance'))}">${icon(appearance() === 'light' ? 'moon' : 'sun')}</button>
        <a class="tk-tool-shell__icon-button" href="/preferences/"${current === 'preferences' ? ' aria-current="page"' : ''} aria-label="${esc(tt('nav.preferences'))}" title="${esc(tt('nav.preferences'))}">${icon('settings')}</a>
      </div>
    </header>`);
  if (ownSidebar) ownSidebar.insertAdjacentHTML('afterend', '<div class="tk-tool-shell__scrim" data-shell-drawer></div>');
  if (hasSidebar && !ownSidebar) {
    const main = shell.querySelector('.tk-tool-shell__main')!;
    main.insertAdjacentHTML('beforebegin', `<aside class="tk-tool-shell__sidebar" aria-label="${esc(tt('shell.sidebar'))}">${treeHtml(shell.dataset.page)}</aside><div class="tk-tool-shell__scrim" data-shell-drawer></div>`);
    const input = shell.querySelector<HTMLInputElement>('.tk-design-tree__input')!;
    input.addEventListener('input', () => {
      const query = input.value.trim().toLowerCase();
      let shown = 0;
      shell.querySelectorAll<HTMLElement>('.tk-design-tree__list li').forEach((row) => {
        row.hidden = !row.dataset.name!.includes(query);
        shown += row.hidden ? 0 : 1;
      });
      shell.querySelector<HTMLElement>('.tk-design-tree__none')!.hidden = shown > 0;
      shell.querySelectorAll<HTMLElement>('.tk-design-tree__folder').forEach((group) => (group.hidden = !group.querySelector('li:not([hidden])')));
      // while filtering, the sections and the spaces with nothing left are hidden
      shell.querySelectorAll<HTMLElement>('.tk-design-tree__section, .tk-space:not(.tk-space--shared)').forEach((group) => (group.hidden = Boolean(query) && !group.querySelector('li:not([hidden])')));
      onFilter?.(query);
    });
  }
  // the folders of the design tree change design.json: the screen is drawn again from it
  shell.querySelectorAll<HTMLElement>('[data-tree-area]').forEach((section) => startFolders(section, { area: section.dataset.treeArea!, space: section.dataset.treeSpace, onChanged: () => location.reload() }));
  startSpaces(shell.querySelector<HTMLElement>('.tk-design-tree'));
  shell.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-shell-drawer]')) {
      const opened = shell.dataset.drawer !== 'open';
      shell.dataset.drawer = opened ? 'open' : 'closed';
      shell.querySelector('.tk-tool-shell__sidebar-toggle')?.setAttribute('aria-expanded', String(opened));
    }
    if ((event.target as Element).closest('[data-shell-search]')) shell.querySelector<HTMLElement>('.tk-design-tree__input')?.focus();
    const switcher = (event.target as Element).closest('[data-shell-appearance]');
    if (switcher) {
      const light = document.documentElement.dataset.tkAppearance === 'light';
      localStorage.setItem('design.toolkit-appearance', light ? 'dark' : 'light');
      applyAppearance();
      switcher.innerHTML = icon(light ? 'sun' : 'moon');
    }
  });
  addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      const input = shell.querySelector<HTMLElement>('.tk-design-tree__input');
      if (!input) return;
      event.preventDefault();
      input.focus();
    }
  });
  translateTooling(shell);
}

// The sidebar: the spaces of the design (the shared one first, each space under the one above it), each with its pages and
// components in their folders (status dot, name, open comments) and its spec; a click opens the page with the design's language
function treeHtml(currentPath: string | undefined) {
  const lang = designLanguage();
  const row = (item: DesignItem) => {
    const open = openCount(item.path);
    return `<li data-name="${esc(item.title.toLowerCase())}"><a class="tk-design-tree__item" href="${item.path}?lang=${lang}"${item.path === currentPath ? ' aria-current="page"' : ''}>
      <span class="tk-design-tree__status tk-design-tree__status--${esc(item.status)}" title="${esc(tt(`status.${item.status}`))}"></span>${icon(item.kind === 'page' ? 'page' : 'component', 'sm')}
      <span class="tk-design-tree__name">${esc(item.title)}</span>${open ? `<span class="tk-design-tree__count" aria-label="${esc(tt('shell.open-comments', { n: open }))}">${open}</span>` : ''}</a></li>`;
  };
  // a space's pages or components in their folders (design.json "folder"; the empty ones in "folders"): New folder, rename,
  // delete, drag a page or a component (or a folder) onto a folder; the files stay flat (lib/folders.ts)
  const section = (kind: DesignItem['kind'], label: string, space: ShellSpace) => {
    const list = items.filter((item) => item.kind === kind && item.space === space.id);
    const area: 'pages' | 'components' = `${kind}s`;
    const holder = space.id ? (config.spaces ?? []).find((item) => item.id === space.id) : config;
    const body = folderTreeHtml({ area: `${area}${space.id ? `:${space.id}` : ''}`, items: list, folders: holder?.folders?.[area] ?? [], folderOf: (item) => item.folder, idOf: (item) => item.id, row, listClass: 'tk-design-tree__list', folderClass: 'tk-design-tree__folder' });
    return `<details class="tk-design-tree__section" data-tree-area="${area}" data-tree-space="${esc(space.id)}" open><summary class="tk-design-tree__heading">${icon('chevron-right', 'sm')}<span>${esc(tt(label))}</span><span class="tk-design-tree__total">${list.length}</span><button type="button" class="tk-folder__tool tk-design-tree__new-folder" data-folder-create title="${esc(tt('folders.new'))}" aria-label="${esc(tt('folders.new'))}">${icon('folder', 'sm')}</button></summary>${body}</details>`;
  };
  const closed = closedSpaces();
  const tool = (label: string, name: string, attrs: string) => `<button type="button" class="tk-folder__tool" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${icon(name, 'sm')}</button>`;
  const spaceNode = (space: ShellSpace): string => {
    const children = spaces.filter((item) => item.id && parentOf(item.id) === space.id);
    const total = items.filter((item) => !space.id || item.space === space.id || item.space.startsWith(`${space.id}/`)).length;
    const spec = space.id && !space.files.spec
      ? `<button type="button" class="tk-design-tree__item tk-design-tree__spec tk-design-tree__spec--new" data-space-spec="${esc(space.id)}">${icon('plus', 'sm')}<span class="tk-design-tree__name">${esc(tt('spaces.spec-create'))}</span></button>`
      : `<a class="tk-design-tree__item tk-design-tree__spec" href="${specPath(space.id)}?lang=${lang}"${specPath(space.id) === currentPath ? ' aria-current="page"' : ''}>${icon('spec', 'sm')}<span class="tk-design-tree__name">${esc(tt('tree.spec'))}</span></a>`;
    const tools = [
      tool(tt('spaces.new-inside'), 'plus', `data-space-create="${esc(space.id)}"`),
      space.id && tool(tt('spaces.rename'), 'edit', `data-space-rename="${esc(space.id)}"`),
      space.id && tool(tt('spaces.delete'), 'trash', `data-space-delete="${esc(space.id)}"`),
    ].filter(Boolean).join('');
    return `<details class="tk-space${space.id ? '' : ' tk-space--shared'}" data-space="${esc(space.id)}"${closed.has(space.id) ? '' : ' open'}>
      <summary class="tk-space__head" data-space-drop="${esc(space.id)}">${icon('chevron-right', 'sm')}${icon(space.id ? 'layers' : 'globe', 'sm')}<span class="tk-space__name" title="${esc(space.id || tt('spaces.shared-hint'))}">${esc(space.title)}</span>${space.platform ? `<span class="tk-space__platform">${esc(space.platform)}</span>` : ''}<span class="tk-space__count">${total}</span><span class="tk-space__tools">${tools}</span></summary>
      <div class="tk-space__body">${section('page', 'tree.pages', space)}${section('component', 'tree.components', space)}${spec}${children.map(spaceNode).join('')}</div>
    </details>`;
  };
  return `<nav class="tk-design-tree" aria-label="${esc(tt('tree.label'))}">
    <div class="tk-design-tree__filter tk-search"><span class="tk-search__icon">${icon('search', 'sm')}</span><input class="tk-input tk-input--sm tk-design-tree__input" type="search" placeholder="${esc(tt('tree.filter'))}" aria-label="${esc(tt('tree.filter'))}"></div>
    ${spaceNode(spaces[0]!)}
    <p class="tk-design-tree__none tk-text-muted" hidden>${esc(tt('tree.none'))}</p>
    <button type="button" class="tk-design-tree__item tk-design-tree__new-space" data-space-create="">${icon('plus', 'sm')}<span class="tk-design-tree__name">${esc(tt('spaces.new'))}</span></button>
  </nav>`;
}

// parsed, not checked: what this browser kept
const closedSpaces = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem('design.spaces-closed') ?? '[]'));
  } catch {
    return new Set();
  }
};
const slugOf = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function spaceRequest<Body extends SpaceRequest>(body: Body): Promise<SpaceAnswer<Body['action']>> {
  const response = await fetch('/__spaces', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

// The spaces of the tree: New space (at the root or inside one), rename or move one (its full path), delete an empty one,
// make its spec; drag a page or a component onto another space (its name, or anywhere in it) to move it there
function startSpaces(tree: HTMLElement | null) {
  if (!tree) return;
  // what the last move said, shown once the screen is drawn again
  const note = sessionStorage.getItem('design.space-note');
  if (note) {
    sessionStorage.removeItem('design.space-note');
    toast(note, { tone: 'info' });
  }
  const fail = (error: Error) => toast(tt('spaces.failed', { error: error.message }), { tone: 'danger' });
  tree.addEventListener('toggle', (event) => {
    const node = (event.target as Element).closest?.<HTMLDetailsElement>('[data-space]');
    if (!node || event.target !== node) return;
    const closed = closedSpaces();
    if (node.open) closed.delete(node.dataset.space!);
    else closed.add(node.dataset.space!);
    localStorage.setItem('design.spaces-closed', JSON.stringify([...closed]));
  }, true);
  tree.addEventListener('click', async (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-space-create], [data-space-rename], [data-space-delete], [data-space-spec]');
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      if (target.matches('[data-space-create]')) {
        const parent = target.dataset.spaceCreate;
        const name = await promptDialog({ heading: parent ? tt('spaces.new-in', { space: spaceTitle(parent) }) : tt('spaces.new'), body: `<p class="tk-text-secondary">${esc(tt('spaces.new-body'))}</p>`, label: tt('spaces.name'), action: tt('folders.create'), hint: tt('spaces.name-hint') });
        const slug = name && slugOf(name.split('/').pop()!);
        if (!slug) return;
        await spaceRequest({ action: 'create', id: parent ? `${parent}/${slug}` : slug, title: name.split('/').pop()!.trim() });
      } else if (target.matches('[data-space-rename]')) {
        const id = target.dataset.spaceRename!;
        const space = spaces.find((item) => item.id === id)!;
        const title = await promptDialog({ heading: tt('spaces.rename'), label: tt('spaces.title'), value: space.title, action: tt('folders.rename-action') });
        if (!title) return;
        const path = await promptDialog({ heading: tt('spaces.rename'), body: `<p class="tk-text-secondary">${esc(tt('spaces.path-body'))}</p>`, label: tt('spaces.path'), value: id, action: tt('folders.rename-action'), hint: tt('spaces.name-hint') });
        const to = path?.split('/').map(slugOf).filter(Boolean).join('/');
        if (!to) return;
        if (title !== space.title) await spaceRequest({ action: 'update', id, title });
        if (to !== id) await spaceRequest({ action: 'rename', id, to });
      } else if (target.matches('[data-space-delete]')) {
        const id = target.dataset.spaceDelete!;
        if (!(await confirmDialog({ heading: tt('spaces.delete.heading'), body: `<p>${esc(tt('spaces.delete.body', { space: spaceTitle(id) }))}</p>`, action: tt('spaces.delete'), tone: 'danger' }))) return;
        await spaceRequest({ action: 'delete', id });
      } else if (target.matches('[data-space-spec]')) {
        await spaceRequest({ action: 'spec', id: target.dataset.spaceSpec! });
      }
      location.reload();
    } catch (error) {
      fail(error as Error);
    }
  });
  // a page or a component dragged from one space onto another
  let dragged: { kind: string; id: string; from: string } | null = null;
  tree.addEventListener('dragstart', (event) => {
    const item = (event.target as Element).closest?.<HTMLElement>('[data-folder-item]');
    const section = item?.closest<HTMLElement>('[data-tree-area]');
    dragged = section ? { kind: section.dataset.treeArea!, id: item!.dataset.folderItem!, from: section.dataset.treeSpace! } : null;
  });
  const targetOf = (event: Event) => {
    const zone = (event.target as Element).closest?.<HTMLElement>('[data-space-drop], [data-tree-space]');
    const to = zone?.dataset.spaceDrop ?? zone?.dataset.treeSpace;
    return dragged && to !== undefined && to !== dragged.from ? { zone: zone!.closest('[data-space]')!.querySelector(':scope > summary')!, to } : null;
  };
  const clear = () => tree.querySelectorAll('.tk-space__head--drop').forEach((head) => head.classList.remove('tk-space__head--drop'));
  tree.addEventListener('dragover', (event) => {
    const found = targetOf(event);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    clear();
    found.zone.classList.add('tk-space__head--drop');
  });
  tree.addEventListener('dragend', () => {
    clear();
    dragged = null;
  });
  tree.addEventListener('drop', async (event) => {
    const found = targetOf(event);
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    clear();
    try {
      const moved = await spaceRequest({ action: 'move', kind: dragged!.kind, id: dragged!.id, from: dragged!.from, to: found.to });
      sessionStorage.setItem('design.space-note', tt(moved.kept?.length ? 'spaces.kept' : 'spaces.moved', { space: spaceTitle(found.to), n: moved.kept?.length || moved.texts }));
      location.reload();
    } catch (error) {
      fail(error as Error);
    }
  });
}
