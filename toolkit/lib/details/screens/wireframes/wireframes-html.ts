// The markup of the wireframes screen: its bar and its board (the inspector: wireframes-inspector-html.ts).
// The `!`: a tool has its key and its icon; a mark is on an element of the wireframe.
import { GRID, markPlace } from '../../../core/canvas-geometry.js';
import { numbered, renderElement, TYPES } from '../../../core/wireframe.js';
import type { Wireframe, WireframeElement } from '../../../core/wireframe.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { esc, icon } from '../../dom/ui.js';
import { actionsHtml, boardHtml, markHtml, selectionHtml } from '../canvas/canvas-html.js';
import type { BarState } from '../canvas/canvas-html.js';

/** The tool of each key. */
export const KEYS = { v: 'select', p: 'pen', b: 'box', h: 'heading', t: 'text', u: 'button', i: 'input', g: 'image', l: 'list', o: 'icon', r: 'line', n: 'note' } as const;
const TOOL_ICONS: Record<string, string> = { select: 'cursor', pen: 'edit', box: 'frame', heading: 'page', text: 'spec', button: 'plus', input: 'search', image: 'eye', list: 'layers', icon: 'dot', line: 'minus', note: 'comment' };
/** The types drawn as a box (a sketch comes from the pen). */
export const DRAWN = TYPES.filter((type) => type !== 'sketch');

const keyOf = (name: string) => Object.entries(KEYS).find(([, tool]) => tool === name)![0].toUpperCase();

export interface WireframeBar extends BarState {
  tool: string;
  recognise: boolean;
}

function toolsHtml(tool: string, recognise: boolean): string {
  const recogniseHtml = () => `<label class="tk-wireframes__recognise" title="${esc(tt('wireframes.recognise.hint'))}"><input type="checkbox" data-recognise${recognise ? ' checked' : ''}><span>${esc(tt('wireframes.recognise'))}</span></label>`;
  return ['select', 'pen', ...DRAWN].map((name) => `<button type="button" class="tk-wireframes__tool" data-tool="${name}" aria-pressed="${tool === name}" title="${esc(tt(`wireframes.tool.${name}`))} (${keyOf(name)})" aria-label="${esc(tt(`wireframes.tool.${name}`))}">${icon(TOOL_ICONS[name]!)}<span class="tk-wireframes__tool-label">${esc(tt(`wireframes.tool.${name}`))}</span></button>${name === 'pen' ? recogniseHtml() : ''}`).join('');
}

export function barHtml({ tool, recognise, ...state }: WireframeBar): string {
  return `
    <div class="tk-wireframes__tools" role="toolbar" aria-label="${esc(tt('wireframes.tools'))}">${toolsHtml(tool, recognise)}</div>
    ${actionsHtml('tk-wireframes', state)}`;
}

// the elements as the image shows them, each one with what takes the pointer
const elementHtml = (item: WireframeElement) => `<g class="tk-wireframes__element" data-id="${item.id}">${renderElement(item)}<rect class="tk-wireframes__hit" x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}"/></g>`;

function marksHtml(wireframe: Wireframe): string {
  const marks = new Map(numbered(wireframe).map(({ number, element }) => [element.id, number]));
  return [...marks].map(([id, number]) => {
    const item = wireframe.elements.find((candidate) => candidate.id === id)!;
    // a free note keeps its number at its corner
    const { x, y } = item.type === 'note' ? item : markPlace(wireframe.width, item.x + item.w, item.y);
    return markHtml('tk-wireframes', x, y, number);
  }).join('');
}

/** The artboard on its grid, the elements, the selection and its handles. */
export function canvasHtml(wireframe: Wireframe, selected: WireframeElement | null, tool: string, zoom: number): string {
  const { width, height } = wireframe;
  return boardHtml('tk-wireframes', wireframe, zoom, tool, `<defs><pattern id="tk-wf-grid" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse"><path d="M${GRID} 0H0V${GRID}" fill="none" stroke="#e7e9ee" stroke-width="${0.5 / zoom}"/></pattern></defs>
      <rect width="${width}" height="${height}" fill="#ffffff"/><rect width="${width}" height="${height}" fill="url(#tk-wf-grid)" data-board/>
      ${wireframe.elements.map(elementHtml).join('')}
      ${marksHtml(wireframe)}
      ${selected ? selectionHtml('tk-wireframes', selected, zoom) : ''}
      <rect class="tk-wireframes__draft" hidden stroke-width="${1.5 / zoom}"/>
      <polyline class="tk-wireframes__ink" hidden points="" stroke-width="2"/>`);
}
