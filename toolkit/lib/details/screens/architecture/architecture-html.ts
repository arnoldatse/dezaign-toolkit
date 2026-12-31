// The markup of the architecture screen: its bar and its board (the inspector: architecture-inspector-html.ts).
// The `!`: the links of a diagram join its nodes (normalize drops the others).
import { GRID, markPlace } from '../../../core/canvas-geometry.js';
import { DEFS, layers, markerPlace, numbered, renderLink, renderNode, STYLE } from '../../../core/diagram.js';
import type { Diagram, DiagramLink, DiagramNode, Shape } from '../../../core/diagram.js';
import type { DiagramSelection } from '../../../app/architecture/view-model.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { esc, icon } from '../../dom/ui.js';
import { actionsHtml, boardHtml, markHtml, selectionHtml } from '../canvas/canvas-html.js';
import type { BarState } from '../canvas/canvas-html.js';

/** A shape drawn small for the palette. */
const shapeIcon = (shape: Shape) => `<svg class="tk-arch__shape-icon" viewBox="${shape.viewBox}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g class="dz-default">${shape.inner}</g></svg>`;

function toolsHtml(tool: string, shapes: ReadonlyMap<string, Shape>): string {
  const palette = [...shapes.values()].map((shape) => `<button type="button" class="tk-arch__tool tk-arch__tool--shape" data-tool="shape:${shape.id}" aria-pressed="${tool === `shape:${shape.id}`}" title="${esc(shape.title)}" aria-label="${esc(shape.title)}">${shapeIcon(shape)}</button>`).join('');
  return `
      <button type="button" class="tk-arch__tool" data-tool="select" aria-pressed="${tool === 'select'}" title="${esc(tt('wireframes.tool.select'))} (V)" aria-label="${esc(tt('wireframes.tool.select'))}">${icon('cursor')}</button>
      <button type="button" class="tk-arch__tool" data-tool="link" aria-pressed="${tool === 'link'}" title="${esc(tt('arch.tool.link'))} (K)" aria-label="${esc(tt('arch.tool.link'))}">${icon('link')}</button>
      <span class="tk-divider"></span>
      ${palette}`;
}

export function barHtml({ tool, shapes, ...state }: BarState & { tool: string; shapes: ReadonlyMap<string, Shape> }): string {
  return `
    <div class="tk-arch__tools" role="toolbar" aria-label="${esc(tt('wireframes.tools'))}">${toolsHtml(tool, shapes)}
    </div>
    ${actionsHtml('tk-arch', state)}`;
}

const nodeHtml = (entry: DiagramNode, shapes: ReadonlyMap<string, Shape>) => `<g class="tk-arch__node" data-node="${entry.id}">${renderNode(entry, shapes.get(entry.shape))}<rect class="tk-arch__hit" x="${entry.x}" y="${entry.y}" width="${entry.w}" height="${entry.h}"/></g>`;

// a wide line along the link takes the pointer
function linkHtml(entry: DiagramLink, byId: ReadonlyMap<string, DiagramNode>, selected: boolean, zoom: number): string {
  const from = byId.get(entry.from)!;
  const to = byId.get(entry.to)!;
  return `<g class="tk-arch__link${selected ? ' tk-arch__link--selected' : ''}" data-link="${entry.id}">${renderLink(entry, byId)}<line class="tk-arch__link-hit" x1="${from.x + from.w / 2}" y1="${from.y + from.h / 2}" x2="${to.x + to.w / 2}" y2="${to.y + to.h / 2}" stroke-width="${14 / zoom}"/></g>`;
}

function marksHtml(diagram: Diagram, shapes: ReadonlyMap<string, Shape>, byId: ReadonlyMap<string, DiagramNode>): string {
  return numbered(diagram, shapes).map((entry) => {
    const place = markerPlace(entry, byId);
    const { x, y } = markPlace(diagram.width, place.x, place.y);
    return markHtml('tk-arch', x, y, entry.number);
  }).join('');
}

export interface BoardState {
  shapes: ReadonlyMap<string, Shape>;
  selection: DiagramSelection | null;
  /** the selected node, for which the handles and the frame are drawn */
  node: DiagramNode | null;
  tool: string;
  zoom: number;
}

/** The grid, the zones, the links, the other elements, the notes' numbers, the selection. */
export function canvasHtml(diagram: Diagram, { shapes, selection, node, tool, zoom }: BoardState): string {
  const { width, height } = diagram;
  const byId = new Map(diagram.nodes.map((item) => [item.id, item]));
  const { zones, others } = layers(diagram, shapes);
  return boardHtml('tk-arch', diagram, zoom, tool.startsWith('shape:') ? 'shape' : tool, `${STYLE}${DEFS}
      <defs><pattern id="tk-dg-grid" width="${GRID * 2}" height="${GRID * 2}" patternUnits="userSpaceOnUse"><path d="M${GRID * 2} 0H0V${GRID * 2}" fill="none" stroke="#eceef2" stroke-width="${0.6 / zoom}"/></pattern></defs>
      <rect width="${width}" height="${height}" fill="#ffffff"/><rect width="${width}" height="${height}" fill="url(#tk-dg-grid)"/>
      ${zones.map((entry) => nodeHtml(entry, shapes)).join('')}
      ${diagram.links.map((entry) => linkHtml(entry, byId, selection?.kind === 'link' && selection.id === entry.id, zoom)).join('')}
      ${others.map((entry) => nodeHtml(entry, shapes)).join('')}
      ${marksHtml(diagram, shapes, byId)}
      ${node ? selectionHtml('tk-arch', node, zoom) : ''}
      <rect class="tk-arch__draft" hidden stroke-width="${1.5 / zoom}"/>
      <line class="tk-arch__ink" hidden stroke-width="${2 / zoom}"/>`);
}
