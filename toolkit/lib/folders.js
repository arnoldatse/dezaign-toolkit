// Folders in the toolkit's lists, managed for themselves: create one (empty, at the root or inside another), rename or move it,
// delete an empty one, add an item in it, drag an item (or a folder) onto a folder to move it there. The same in every
// part: wireframes, diagrams, documents, architecture documents, pages and components (tools/folders-store.mjs, /__folders).
// An item's id (a wireframe, a diagram) or path (a document) holds its folders ("mobile/onboarding/sign-in"); a page or a
// component has a "folder" in design.json.
//   folderOf(id)  nameOf(id)
//   listFolders(area, space)                  ['client-front-end', 'mobile', 'mobile/onboarding'] (space: pages and components only)
//   folderTreeHtml({ area, items, folders, folderOf, idOf, row, listClass, newItem })   the tree (row(item) gives each <li>)
//   folderHeadHtml({ area, title, newItem })  the list's title with its New folder (and New item) buttons
//   startFolders(container, { area, space, onNew, onChanged, beforeMove })   the clicks and the drag and drop, once per container
//   askTitleAndFolder({ heading, action, folders, folder })   { title, folder, slug } or null (a dialog with both fields)
//   cleanId(value)
import { tt } from '/lib/toolkit-i18n.js';
import { confirmDialog, esc, icon, promptDialog, toast } from '/lib/ui.js';

export const folderOf = (id) => id.split('/').slice(0, -1).join('/');
export const nameOf = (id) => id.split('/').pop();
const slugOf = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const listFolders = (area, space = '') => fetch(`/__folders?area=${encodeURIComponent(area)}&space=${encodeURIComponent(space)}`).then((response) => (response.ok ? response.json() : []), () => []);
async function folderRequest(body) {
  const response = await fetch('/__folders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

// the folders closed by the person, kept in this browser per part
const closedKey = (area) => `design.folders-closed.${area}`;
const closedOf = (area) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(closedKey(area)) ?? '[]'));
  } catch {
    return new Set();
  }
};

const toolButton = (label, iconName, attrs) => `<button type="button" class="tk-folder__tool" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${icon(iconName, 'sm')}</button>`;

export function folderHeadHtml({ area, title, newItem = '' }) {
  return `<div class="tk-folders__head"><p class="tk-eyebrow">${esc(title)}</p><span class="tk-folders__head-tools">
    ${toolButton(tt('folders.new'), 'folder', `data-folder-create data-folder-area="${esc(area)}"`)}
    ${newItem ? toolButton(newItem, 'plus', 'data-folder-new-item=""') : ''}</span></div>`;
}

// The tree: the folders first (each one open or closed as the person left it), then the items of the level; every
// folder, and the root, takes what is dropped on it
export function folderTreeHtml({ area, items, folders = [], folderOf: folderOfItem, idOf, row, listClass, folderClass = '', newItem = '' }) {
  const itemFolder = folderOfItem ?? ((item) => folderOf(idOf(item)));
  const all = new Set();
  for (const path of [...folders, ...items.map(itemFolder)].filter(Boolean)) path.split('/').forEach((x, index, parts) => all.add(parts.slice(0, index + 1).join('/')));
  const closed = closedOf(area);
  const draggable = (item) => row(item).replace(/^\s*<li/, `<li draggable="true" data-folder-item="${esc(idOf(item))}"`);
  const countIn = (path) => items.filter((item) => itemFolder(item) === path || itemFolder(item).startsWith(`${path}/`)).length;
  const level = (prefix) => {
    const subfolders = [...all].filter((path) => folderOf(path) === prefix).sort();
    const own = items.filter((item) => itemFolder(item) === prefix);
    const folderHtml = subfolders.map((path) => `<details class="tk-folder ${folderClass}" data-folder="${esc(path)}"${closed.has(path) ? '' : ' open'}>
      <summary class="tk-folder__head" data-drop="${esc(path)}" draggable="true" data-folder-drag="${esc(path)}">${icon('chevron-right', 'sm')}${icon('folder', 'sm')}<span class="tk-folder__name">${esc(nameOf(path))}</span><span class="tk-folder__count">${countIn(path)}</span>
        <span class="tk-folder__tools">${newItem ? toolButton(newItem, 'plus', `data-folder-new-item="${esc(path)}"`) : ''}${toolButton(tt('folders.new-inside'), 'folder', `data-folder-create="${esc(path)}"`)}${toolButton(tt('folders.rename'), 'edit', `data-folder-rename="${esc(path)}"`)}${toolButton(tt('folders.delete'), 'trash', `data-folder-delete="${esc(path)}"`)}</span></summary>
      <div class="tk-folder__body">${level(path)}${countIn(path) || [...all].some((other) => other.startsWith(`${path}/`)) ? '' : `<p class="tk-folder__empty" data-drop="${esc(path)}">${esc(tt('folders.empty'))}</p>`}</div></details>`).join('');
    return `${folderHtml}${own.length ? `<ul class="${listClass}${prefix ? ' tk-folder__list' : ''}">${own.map(draggable).join('')}</ul>` : ''}`;
  };
  return `<div class="tk-folders" data-drop="" data-folder-area="${esc(area)}">${level('')}</div>`;
}

// The clicks and the drag and drop of a container that holds folderHeadHtml and folderTreeHtml (its content may be
// redrawn: the listeners stay on the container).
//   onNew(folder)                 add an item in that folder ('' for the root)
//   onChanged({ from, to })       redraw (from/to: the item or folder that moved, to follow the item open)
//   beforeMove(id)                before an item moves (save the open one)
export function startFolders(container, { area, space = '', onNew, onChanged = () => {}, beforeMove = async () => {} }) {
  // the folders of pages and components are those of their space (lib/spaces.js)
  const folderRequestIn = (body) => folderRequest({ ...body, space });
  const closedArea = space ? `${area}:${space}` : area;
  const fail = (error) => toast(tt('folders.failed', { error: error.message }), { tone: 'danger' });
  container.addEventListener('toggle', (event) => {
    const details = event.target.closest?.('[data-folder]');
    if (!details || !container.contains(details)) return;
    const closed = closedOf(closedArea);
    if (details.open) closed.delete(details.dataset.folder);
    else closed.add(details.dataset.folder);
    localStorage.setItem(closedKey(closedArea), JSON.stringify([...closed]));
  }, true);

  container.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-folder-create], [data-folder-new-item], [data-folder-rename], [data-folder-delete]');
    if (!target || !container.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      if (target.matches('[data-folder-new-item]')) return onNew?.(target.dataset.folderNewItem);
      if (target.matches('[data-folder-create]')) {
        const parent = target.dataset.folderCreate ?? '';
        const name = await promptDialog({ heading: parent ? tt('folders.new-in', { folder: parent }) : tt('folders.new'), label: tt('folders.name'), action: tt('folders.create'), hint: tt('folders.name-hint') });
        const slug = name?.split('/').map(slugOf).filter(Boolean).join('/');
        if (!slug) return;
        const { folder } = await folderRequestIn({ area, action: 'create', path: parent ? `${parent}/${slug}` : slug });
        toast(tt('folders.created', { folder }));
        return onChanged({});
      }
      if (target.matches('[data-folder-rename]')) {
        const from = target.dataset.folderRename;
        const typed = await promptDialog({ heading: tt('folders.rename'), label: tt('folders.path'), value: from, action: tt('folders.rename-action'), hint: tt('folders.path-hint') });
        const to = typed?.split('/').map(slugOf).filter(Boolean).join('/');
        if (!to || to === from) return;
        await folderRequestIn({ area, action: 'rename', path: from, to });
        return onChanged({ from, to, folder: true });
      }
      if (target.matches('[data-folder-delete]')) {
        const path = target.dataset.folderDelete;
        if (!(await confirmDialog({ heading: tt('folders.delete.heading'), body: `<p>${esc(tt('folders.delete.body', { folder: path }))}</p>`, action: tt('folders.delete'), tone: 'danger' }))) return;
        await folderRequestIn({ area, action: 'delete', path });
        return onChanged({});
      }
    } catch (error) {
      fail(error);
    }
  });

  // drag an item, or a folder, onto a folder (or the root, around the folders)
  let dragged = null;
  container.addEventListener('dragstart', (event) => {
    const item = event.target.closest?.('[data-folder-item]');
    const folder = event.target.closest?.('[data-folder-drag]');
    // an item's folder is the one it is drawn in (a page's or a component's id does not hold it)
    dragged = item ? { item: item.dataset.folderItem, from: item.closest('[data-folder]')?.dataset.folder ?? '' } : folder ? { folder: folder.dataset.folderDrag } : null;
    if (!dragged) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged.item ?? dragged.folder);
    container.classList.add('tk-folders--dragging');
  });
  const dropOf = (event) => {
    const zone = event.target.closest?.('[data-drop]');
    return zone && container.contains(zone) ? zone : null;
  };
  const clear = () => container.querySelectorAll('.tk-folder--drop').forEach((zone) => zone.classList.remove('tk-folder--drop'));
  container.addEventListener('dragover', (event) => {
    const zone = dragged && dropOf(event);
    if (!zone) return;
    event.preventDefault();
    clear();
    (zone.closest('[data-folder]') ?? zone).classList.add('tk-folder--drop');
  });
  container.addEventListener('dragleave', (event) => !container.contains(event.relatedTarget) && clear());
  container.addEventListener('dragend', () => {
    clear();
    container.classList.remove('tk-folders--dragging');
    dragged = null;
  });
  container.addEventListener('drop', async (event) => {
    const zone = dragged && dropOf(event);
    if (!zone) return;
    event.preventDefault();
    const into = zone.dataset.drop;
    const moving = dragged;
    clear();
    try {
      if (moving.item) {
        if (moving.from === into) return;
        await beforeMove(moving.item);
        const { id } = await folderRequestIn({ area, action: 'move', id: moving.item, to: into });
        toast(tt('folders.moved', { folder: into || tt('folders.root') }), { tone: 'info' });
        return onChanged({ from: moving.item, to: id });
      }
      const to = `${into ? `${into}/` : ''}${nameOf(moving.folder)}`;
      if (to === moving.folder || to.startsWith(`${moving.folder}/`)) return;
      await folderRequestIn({ area, action: 'rename', path: moving.folder, to });
      return onChanged({ from: moving.folder, to, folder: true });
    } catch (error) {
      fail(error);
    }
  });
}

// The usual way to name a new item: its title, and the folder it goes in (existing ones offered, a new one typed)
export async function askTitleAndFolder({ heading, action, folders = [], folder = '' }) {
  let title = '';
  let chosen = folder;
  const body = `<label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-title'))}</span><input class="tk-input" data-ask-title></label>
    <label class="tk-field"><span class="tk-field__label">${esc(tt('docs.new-folder'))}</span><input class="tk-input tk-mono" data-ask-folder list="tk-ask-folders" value="${esc(folder)}" placeholder="${esc(tt('docs.new-folder-placeholder'))}"><datalist id="tk-ask-folders">${[...new Set(folders)].filter(Boolean).sort().map((item) => `<option value="${esc(item)}">`).join('')}</datalist></label>`;
  const track = (event) => {
    if (event.target.matches?.('[data-ask-title]')) title = event.target.value.trim();
    if (event.target.matches?.('[data-ask-folder]')) chosen = event.target.value.trim();
  };
  document.addEventListener('input', track, true);
  const sure = await confirmDialog({ heading, body, action, tone: 'default' });
  document.removeEventListener('input', track, true);
  if (!sure || !title) return null;
  const cleanFolder = chosen.split('/').map(slugOf).filter(Boolean).join('/');
  return { title, folder: cleanFolder, slug: slugOf(title) || 'item' };
}

// The id typed in a "Folder and name" field, cleaned (kebab-case segments); null when it is not a valid id
export function cleanId(value) {
  const parts = String(value).trim().replace(/^\/+|\/+$/g, '').split('/').map(slugOf);
  return parts.length && parts.every(Boolean) ? parts.join('/') : null;
}
