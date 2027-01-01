// The markup the two canvases share: their list, the actions of their bar, the board and what is drawn over it, and the
// pieces of their inspector. `css` is the block of the screen's classes (tk-wireframes, tk-arch).
import { CORNERS, cornerPoint, GRID } from '../../../core/canvas-geometry.js';
import type { Box } from '../../../core/canvas-geometry.js';
import { zoomLabel } from '../../../core/view-zoom.js';
import { folderHeadHtml, folderTreeHtml } from '../../dom/folders.js';
import type { FolderTreeOptions } from '../../dom/folders.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { badge, button, esc, icon } from '../../dom/ui.js';

export interface ListRow {
  id: string;
  title: string;
  notes: number;
}

export interface SideList {
  css: string;
  area: string;
  /** the query parameter naming the open drawing */
  param: string;
  icon: string;
  title: string;
  newItem: string;
  none: string;
  rows: readonly ListRow[];
  folders: readonly string[];
  openId: string | undefined;
  /** where the closed folders are kept */
  preferences: FolderTreeOptions<ListRow>['preferences'];
}

export function sideHtml({ css, area, param, icon: iconName, title, newItem, none, rows, folders, openId, preferences }: SideList): string {
  const row = (item: ListRow) => `<li><a class="${css}__item" href="?${param}=${esc(item.id)}" data-open="${esc(item.id)}"${item.id === openId ? ' aria-current="true"' : ''}>${icon(iconName, 'sm')}<span class="${css}__item-name">${esc(item.title)}</span>${item.notes ? `<span class="${css}__count" title="${esc(tt('wireframes.notes-count', { n: item.notes }))}">${item.notes}</span>` : ''}</a></li>`;
  return `
    ${folderHeadHtml({ area, title, newItem })}
    ${rows.length || folders.length ? folderTreeHtml({ area, items: [...rows], folders: [...folders], idOf: (item) => item.id, listClass: `${css}__list`, newItem, row, preferences }) : `<p class="tk-text-muted ${css}__none">${esc(none)}</p>`}
    ${button({ label: newItem, icon: 'plus', variant: 'ghost', size: 'sm', attrs: 'data-new' })}`;
}

export interface BarState {
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  dirty: boolean;
}

export function actionsHtml(css: string, { canUndo, canRedo, zoom, dirty }: BarState): string {
  return `<div class="${css}__actions">
      ${button({ label: tt('wireframes.undo'), icon: 'undo', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-undo${canUndo ? '' : ' disabled'}` })}
      ${button({ label: tt('wireframes.redo'), icon: 'reopen', variant: 'ghost', size: 'sm', iconOnly: true, attrs: `data-redo${canRedo ? '' : ' disabled'}` })}
      ${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}
      <output class="tk-mono tk-text-secondary ${css}__zoom">${zoomLabel(zoom)}</output>
      ${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}
      ${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}
      ${dirty ? `<span class="tk-text-muted ${css}__state">${esc(tt('wireframes.unsaved'))}</span>` : ''}
      ${button({ label: tt('common.save'), icon: 'check', variant: 'primary', size: 'sm', shortcut: 'Ctrl S', attrs: `data-save${dirty ? '' : ' disabled'}` })}
    </div>`;
}

export function emptyHtml(css: string, { iconName, title, hint, newItem }: { iconName: string; title: string; hint: string; newItem: string }): string {
  return `<div class="tk-empty-state ${css}__empty"><span class="tk-empty-state__icon">${icon(iconName, 'lg')}</span><h2>${esc(title)}</h2><p class="tk-text-secondary">${esc(hint)}</p>${button({ label: newItem, icon: 'plus', variant: 'primary', attrs: 'data-new' })}</div>`;
}

/** The stage and its SVG, in board units, at the zoom; `inner` is what is drawn on it. */
export function boardHtml(css: string, { title, width, height }: { title: string; width: number; height: number }, zoom: number, tool: string, inner: string): string {
  return `<div class="${css}__stage" style="width:${Math.round(width * zoom)}px;height:${Math.round(height * zoom)}px">
    <svg class="${css}__board" data-tool="${tool}" viewBox="0 0 ${width} ${height}" width="${Math.round(width * zoom)}" height="${Math.round(height * zoom)}" role="img" aria-label="${esc(title)}">
      ${inner}
    </svg></div>`;
}

/** The frame of what is selected and its four handles, of the same size on screen at any zoom. */
export function selectionHtml(css: string, box: Box, zoom: number): string {
  const handles = CORNERS.map((corner) => {
    const { x, y } = cornerPoint(box, corner);
    return `<rect class="${css}__handle" data-handle="${corner}" x="${x - 5 / zoom}" y="${y - 5 / zoom}" width="${10 / zoom}" height="${10 / zoom}"/>`;
  }).join('');
  return `<rect class="${css}__selection" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" stroke-width="${2 / zoom}"/>${handles}`;
}

/** The number of a note on the board. */
export const markHtml = (css: string, x: number, y: number, number: number) => `<g class="${css}__mark"><circle cx="${x}" cy="${y}" r="10" fill="#6d4aff"/><text x="${x}" y="${y + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui, sans-serif">${number}</text></g>`;

/** A number field, named by data-`attr`. */
export const numberHtml = (css: string, attr: string, name: string, value: number, label: string) => `<label class="tk-field ${css}__number"><span class="tk-field__label">${esc(label)}</span><input class="tk-input tk-input--sm tk-mono" type="number" step="${GRID}" data-${attr}="${name}" value="${value}"></label>`;

/** The panel of the inspector; `heading` is HTML. */
export function panelHtml(css: string, eyebrow: string, heading: string, body: string): string {
  return `<section class="tk-panel" aria-label="${esc(eyebrow)}">
      <header class="tk-panel__header"><div class="tk-panel__titles"><p class="tk-eyebrow">${esc(eyebrow)}</p><h2 class="tk-panel__heading">${heading}</h2></div></header>
      <div class="tk-panel__body ${css}__form">${body}
      </div></section>`;
}

/** The buttons of an element: order, copy, delete (`deleteAttr`). */
export function elementButtonsHtml(css: string, deleteAttr: string): string {
  return `<div class="${css}__row">
          ${button({ label: tt('wireframes.front'), variant: 'ghost', size: 'sm', attrs: 'data-order="front"' })}
          ${button({ label: tt('wireframes.back'), variant: 'ghost', size: 'sm', attrs: 'data-order="back"' })}
          ${button({ label: tt('wireframes.duplicate'), icon: 'copy', variant: 'ghost', size: 'sm', attrs: 'data-duplicate' })}
          ${button({ label: tt('wireframes.delete-element'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: deleteAttr })}
        </div>`;
}

/** The link to the image of the drawing, and the warning while it is older than the drawing. */
export function imageHtml(css: string, href: string, dirty: boolean): string {
  return `<a class="${css}__image" href="${href}" target="_blank" rel="noopener">${icon('external', 'sm')}<span>${esc(tt('wireframes.open-image'))}</span></a>
          ${dirty ? badge(tt('wireframes.image-after-save'), 'warning') : ''}`;
}

/** The folder and name of the drawing, with Move and Delete. */
export function placeHtml(css: string, id: string, deleteLabel: string): string {
  return `<label class="tk-field"><span class="tk-field__label">${esc(tt('docs.place'))}</span><input class="tk-input tk-input--sm tk-mono" data-place value="${esc(id)}"><span class="tk-text-muted ${css}__hint">${esc(tt('docs.place-hint'))}</span></label>
        <div class="${css}__row">${button({ label: tt('docs.move'), icon: 'folder', variant: 'ghost', size: 'sm', attrs: 'data-move' })}${button({ label: deleteLabel, icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete' })}</div>`;
}
