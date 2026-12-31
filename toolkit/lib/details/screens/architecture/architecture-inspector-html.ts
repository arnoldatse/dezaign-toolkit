// The inspector of the architecture screen: the element, the link, or the diagram.
import { COLORS } from '../../../core/diagram.js';
import type { Diagram, DiagramLink, DiagramNode, Shape } from '../../../core/diagram.js';
import type { ListedShape } from '../../../app/architecture/ports.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { button, esc } from '../../dom/ui.js';
import { elementButtonsHtml, imageHtml, numberHtml, panelHtml, placeHtml } from '../canvas/canvas-html.js';

const number = (attr: string, name: string, value: number, label: string) => numberHtml('tk-arch', attr, name, value, label);
const textarea = (name: string, value: string, label: string, placeholder = '', rows = 2, attr = 'field') => `<label class="tk-field"><span class="tk-field__label">${esc(label)}</span><textarea class="tk-input tk-arch__textarea" rows="${rows}" data-${attr}="${name}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}>${esc(value)}</textarea></label>`;
const select = (name: string, value: string, options: [key: string, text: string][], label: string) => `<label class="tk-field"><span class="tk-field__label">${esc(label)}</span><select class="tk-input tk-input--sm" data-field="${name}">${options.map(([key, text]) => `<option value="${esc(key)}"${key === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;

function colorsHtml(color: string): string {
  const swatches = Object.entries(COLORS).map(([name, [ink, fill]]) => `<button type="button" class="tk-arch__color" data-color="${name}" aria-pressed="${color === name}" title="${esc(tt(`arch.color.${name}`))}" aria-label="${esc(tt(`arch.color.${name}`))}" style="--tk-arch-ink:${ink};--tk-arch-fill:${fill}"></button>`).join('');
  return `<div class="tk-field"><span class="tk-field__label">${esc(tt('arch.color'))}</span><div class="tk-arch__colors" role="group" aria-label="${esc(tt('arch.color'))}">${swatches}</div></div>`;
}

export function nodeHtml(item: DiagramNode, shapes: ReadonlyMap<string, ListedShape>): string {
  const shape = shapes.get(item.shape);
  const palette = [...shapes].map(([id, { label, source }]): [string, string] => [id, `${label}${source === 'project' ? ` · ${tt('arch.project-shape')}` : ''}`]);
  return panelHtml('tk-arch', tt('arch.element'), `${esc(shape?.label ?? item.shape)} <span class="tk-mono tk-text-muted">${item.id}</span>`, `
        ${select('shape', item.shape, palette, tt('arch.shape'))}
        ${textarea('label', item.label, shape?.note ? tt('wireframes.note-text') : tt('arch.label'))}
        ${shape?.note ? '' : textarea('note', item.note, tt('arch.note'), tt('arch.note-placeholder'), 3)}
        ${colorsHtml(item.color)}
        <div class="tk-arch__grid">${number('field', 'x', item.x, 'X')}${number('field', 'y', item.y, 'Y')}${number('field', 'w', item.w, tt('frame.width'))}${number('field', 'h', item.h, tt('frame.height'))}</div>
        ${elementButtonsHtml('tk-arch', 'data-delete-selected')}`);
}

/** `from` and `to`: the elements the link joins. */
export function linkHtml(item: DiagramLink, from: DiagramNode, to: DiagramNode, shapes: ReadonlyMap<string, Shape>): string {
  const nameOf = (end: DiagramNode) => end.label || shapes.get(end.shape)?.label || end.id;
  return panelHtml('tk-arch', tt('arch.link'), `${esc(nameOf(from))} → ${esc(nameOf(to))}`, `
        ${textarea('label', item.label, tt('arch.label'), tt('arch.link-label-placeholder'), 1)}
        ${textarea('note', item.note, tt('arch.note'), tt('arch.note-placeholder'), 3)}
        ${select('style', item.style, [['solid', tt('arch.style.solid')], ['dashed', tt('arch.style.dashed')]], tt('arch.style'))}
        ${select('arrow', item.arrow, [['end', tt('arch.arrow.end')], ['both', tt('arch.arrow.both')], ['none', tt('arch.arrow.none')]], tt('arch.arrow'))}
        <div class="tk-arch__row">
          ${button({ label: tt('arch.reverse'), icon: 'rotate', variant: 'ghost', size: 'sm', attrs: 'data-reverse' })}
          ${button({ label: tt('arch.delete-link'), icon: 'trash', variant: 'ghost', size: 'sm', attrs: 'data-delete-selected' })}
        </div>`);
}

// how an agent reads the diagram, and how a document shows it
function useHtml(diagram: Diagram, dirty: boolean): string {
  const embed = `![${tt('arch.embed-alt')}: ${diagram.title}](architecture/diagrams/${diagram.id}.svg "dezaign:diagram/${diagram.id}")`;
  return `<div class="tk-arch__use">
          <p class="tk-eyebrow">${esc(tt('wireframes.use'))}</p>
          <p class="tk-text-secondary">${esc(tt('arch.use-hint'))}</p>
          <code class="tk-mono tk-arch__command">npm run diagrams -- ${esc(diagram.id)}</code>
          <p class="tk-text-secondary">${esc(tt('arch.embed-hint'))}</p>
          <code class="tk-mono tk-arch__command" data-embed>${esc(embed)}</code>
          ${button({ label: tt('arch.copy'), icon: 'copy', variant: 'ghost', size: 'sm', attrs: 'data-copy-embed' })}
          ${imageHtml('tk-arch', `/architecture/diagrams/${esc(diagram.id)}.svg`, dirty)}
        </div>`;
}

export function settingsHtml(diagram: Diagram, dirty: boolean): string {
  return panelHtml('tk-arch', tt('arch.settings'), esc(diagram.title), `
        <label class="tk-field"><span class="tk-field__label">${esc(tt('wireframes.title'))}</span><input class="tk-input tk-input--sm" data-dg="title" value="${esc(diagram.title)}"></label>
        <div class="tk-arch__grid">${number('dg', 'width', diagram.width, tt('frame.width'))}${number('dg', 'height', diagram.height, tt('frame.height'))}</div>
        ${textarea('note', diagram.note, tt('arch.diagram-note'), tt('arch.diagram-note-placeholder'), 4, 'dg')}
        ${useHtml(diagram, dirty)}
        ${placeHtml('tk-arch', diagram.id, tt('arch.delete'))}`);
}
