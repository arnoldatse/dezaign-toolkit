// The inspector of the wireframes screen: the selected element, else the wireframe.
import { SIZES, TYPES } from '../../../core/wireframe.js';
import type { Wireframe, WireframeElement } from '../../../core/wireframe.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { esc } from '../../dom/ui.js';
import { elementButtonsHtml, imageHtml, numberHtml, panelHtml, placeHtml } from '../canvas/canvas-html.js';
import { DRAWN } from './wireframes-html.js';

const number = (attr: string, name: string, value: number, label: string) => numberHtml('tk-wireframes', attr, name, value, label);

function textHtml(element: WireframeElement): string {
  if (element.type === 'sketch') return `<p class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.sketch-hint'))}</p>`;
  return `<label class="tk-field"><span class="tk-field__label">${esc(tt(element.type === 'note' ? 'wireframes.note-text' : 'wireframes.text'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="${element.type === 'list' ? 4 : 2}" data-field="text">${esc(element.text)}</textarea>${element.type === 'list' ? `<span class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.list-hint'))}</span>` : ''}</label>`;
}

export function elementHtml(element: WireframeElement): string {
  const types = (element.type === 'sketch' ? TYPES : DRAWN).map((type) => `<option value="${type}"${type === element.type ? ' selected' : ''}>${esc(tt(`wireframes.tool.${type}`))}</option>`).join('');
  const note = element.type === 'note' ? '' : `<label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.note'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="3" data-field="note" placeholder="${esc(tt('wireframes.note-placeholder'))}">${esc(element.note)}</textarea></label>`;
  return panelHtml('tk-wireframes', tt('wireframes.element'), `${esc(tt(`wireframes.tool.${element.type}`))} <span class="tk-mono tk-text-muted">${element.id}</span>`, `
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.type'))}</span><select class="tk-input tk-input--sm" data-field="type">${types}</select></label>
        ${textHtml(element)}
        ${note}
        <div class="tk-wireframes__grid">${number('field', 'x', element.x, 'X')}${number('field', 'y', element.y, 'Y')}${number('field', 'w', element.w, tt('frame.width'))}${number('field', 'h', element.h, tt('frame.height'))}</div>
        ${elementButtonsHtml('tk-wireframes', 'data-delete-element')}`);
}

// the design page it is for, those of the design offered
function pageHtml(wireframe: Wireframe, pages: readonly { id: string; title?: string | undefined }[]): string {
  return `<label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.page'))}</span><input class="tk-input tk-input--sm tk-mono" data-wf="page" list="tk-wf-pages" value="${esc(wireframe.page ?? '')}" placeholder="${esc(tt('wireframes.page-placeholder'))}"><datalist id="tk-wf-pages">${pages.map((page) => `<option value="${esc(page.id)}">${esc(page.title)}</option>`).join('')}</datalist><span class="tk-text-muted tk-wireframes__hint">${esc(tt('wireframes.page-hint'))}</span></label>`;
}

function sizeHtml(wireframe: Wireframe): string {
  const preset = Object.entries(SIZES).find(([, size]) => size[0] === wireframe.width && size[1] === wireframe.height)?.[0] ?? 'custom';
  // `as`: 'custom' has no size
  const options = [...Object.keys(SIZES), 'custom'].map((name) => `<option value="${name}"${name === preset ? ' selected' : ''}>${esc(tt(`wireframes.size.${name}`))}${SIZES[name as keyof typeof SIZES] ? ` · ${SIZES[name as keyof typeof SIZES].join(' × ')}` : ''}</option>`).join('');
  return `<label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.size'))}</span><select class="tk-input tk-input--sm" data-wf="preset">${options}</select></label>
        <div class="tk-wireframes__grid">${number('wf', 'width', wireframe.width, tt('frame.width'))}${number('wf', 'height', wireframe.height, tt('frame.height'))}</div>`;
}

export function settingsHtml(wireframe: Wireframe, pages: readonly { id: string; title?: string | undefined }[], dirty: boolean): string {
  return panelHtml('tk-wireframes', tt('wireframes.settings'), esc(wireframe.title), `
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.title'))}</span><input class="tk-input tk-input--sm" data-wf="title" value="${esc(wireframe.title)}"></label>
        ${pageHtml(wireframe, pages)}
        ${sizeHtml(wireframe)}
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.screen-note'))}</span><textarea class="tk-input tk-wireframes__textarea" rows="4" data-wf="note" placeholder="${esc(tt('wireframes.screen-note-placeholder'))}">${esc(wireframe.note)}</textarea></label>
        <div class="tk-wireframes__use">
          <p class="tk-eyebrow">${esc(tt('wireframes.use'))}</p>
          <p class="tk-text-secondary">${esc(tt('wireframes.use-hint'))}</p>
          <code class="tk-mono tk-wireframes__command">npm run wireframes -- ${esc(wireframe.id)}</code>
          ${imageHtml('tk-wireframes', `/wireframes/${esc(wireframe.id)}.svg`, dirty)}
        </div>
        ${placeHtml('tk-wireframes', wireframe.id, tt('wireframes.delete'))}`);
}
