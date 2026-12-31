// Architecture diagrams (content/architecture/diagrams/<id>.json): boxes, clouds, databases, servers, users, zones…
// linked by arrows, for the architect and for any agent to read. One module for the browser (the diagram editor) and Node
// (the store, the check, the shoot, npm run diagrams): no DOM here.
//   parseShape(id, svgText)        a shape from its SVG file (toolkit/shapes/<id>.svg, content/architecture/shapes/<id>.svg)
//   normalize(input, shapeIds, today)  a clean diagram (or throws with the reason): what is saved
//   renderSvg(diagram, shapes)     the diagram as an SVG image, its notes numbered and listed under it (<id>.svg)
//   describe(diagram, shapes)      the diagram in words: each element (what it is, where it sits), each link (A → B: label)
//
// A diagram is the interface Diagram below: its elements (DiagramNode) and its links (DiagramLink).
//
// A shape file is a plain SVG: a viewBox, its outline in stroke="currentColor" (the element's color), its body in
// class="fill" and a second tone in class="soft"; data-label (its name in the palette), data-text="inside | below | top"
// (where the label goes), data-fit="stretch | contain" (stretched to the element's box, or kept in proportion), data-zone
// (drawn under the others, holds them), data-note (a sticky note). Strokes keep their width however the shape is stretched.

import { markPlace, snap } from './canvas-geometry.js';
import type { Position } from './canvas-geometry.js';
import { cut } from './cut.js';
import { checkShapeContent, withoutComments } from './shape-content.js';

export interface Diagram {
  id: string;
  title: string;
  note: string;
  width: number;
  height: number;
  nodes: DiagramNode[];
  links: DiagramLink[];
  /** YYYY-MM-DD */
  updated: string;
}

export interface DiagramNode {
  id: string;
  /** the id of a shape file */
  shape: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  note: string;
  color: Color;
}

export interface DiagramLink {
  id: string;
  /** node ids */
  from: string;
  to: string;
  label: string;
  note: string;
  style: 'solid' | 'dashed';
  arrow: 'end' | 'both' | 'none';
}

export interface Shape {
  id: string;
  /** its name in the palette */
  label: string;
  title: string;
  viewBox: string;
  /** where the label of an element goes */
  text: 'inside' | 'below' | 'top';
  fit: 'stretch' | 'contain';
  /** drawn under the others, holds them */
  zone: boolean;
  /** a sticky note */
  note: boolean;
  /** the SVG inside its <svg> element */
  inner: string;
}

/** The size of a diagram as it is made. */
export const NEW_DIAGRAM_SIZE: Readonly<{ width: number; height: number }> = Object.freeze({ width: 1280, height: 800 });
// the label under a shape takes this much more height
const LABEL_BELOW = 32;

/** The size of an element drawn by a click: the viewBox of its shape, on the grid, with room for a label under it. */
export function sizeOfShape({ viewBox, text }: Pick<Shape, 'viewBox' | 'text'>): [number, number] {
  // parseShape checked that the viewBox has four parts, not that they are numbers nor that no space surrounds them
  const [, , width, height] = viewBox.split(/[\s,]+/).map(Number) as [number, number, number, number];
  return [snap(width), snap(height + (text === 'below' ? LABEL_BELOW : 0))];
}

export type Color = keyof typeof COLORS;
export type { Position };
/** A node or a link. */
export type NotedItem = { kind: 'node'; item: DiagramNode } | { kind: 'link'; item: DiagramLink };
/** A note of the legend and what it is on. */
export type DiagramNote = NotedItem & { number: number };

/** A diagram as it arrives: nothing in it is checked yet, normalize checks or coerces each value. */
export interface RawDiagram {
  id?: unknown;
  title?: unknown;
  note?: unknown;
  width?: unknown;
  height?: unknown;
  /** normalize checks that these are arrays, not what they hold */
  nodes?: RawNode[];
  links?: RawLink[];
  updated?: unknown;
}
/** An element as it arrives: nothing in it is checked yet. */
export interface RawNode {
  id?: unknown;
  shape?: unknown;
  x?: unknown;
  y?: unknown;
  w?: unknown;
  h?: unknown;
  label?: unknown;
  note?: unknown;
  color?: unknown;
}
/** A link as it arrives: nothing in it is checked yet. */
export interface RawLink {
  id?: unknown;
  from?: unknown;
  to?: unknown;
  label?: unknown;
  note?: unknown;
  style?: unknown;
  arrow?: unknown;
}

export const COLORS = {
  default: ['#2b2f36', '#ffffff', '#eef0f3'],
  blue: ['#1d4ed8', '#eff4ff', '#dbe6ff'],
  green: ['#15803d', '#ecfdf3', '#d3f5e0'],
  orange: ['#c2410c', '#fff4ec', '#ffe2cf'],
  red: ['#b91c1c', '#fef1f1', '#fdd9d9'],
  purple: ['#6d28d9', '#f5f0ff', '#e6dbff'],
  gray: ['#6b7280', '#f6f7f9', '#e5e7eb'],
} satisfies Record<string, [ink: string, fill: string, soft: string]>;
const isColor = (value: unknown): value is Color => typeof value === 'string' && Object.hasOwn(COLORS, value);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/; // a shape's id
const DIAGRAM_ID = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // folders allowed: backend/payments
const clamp = (value: unknown, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value) || 0)));
const clean = (value: unknown, max: number) => cut(String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ''), max);
const xml = (value: unknown) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

// The first <title> of a text, found by two searches: one pattern over both ends is quadratic on `<title>` repeated.
const TITLE_START = /<title>/gi;
const TITLE_END = /<\/title>/gi;
function titleIn(text: string) {
  TITLE_START.lastIndex = 0;
  const start = TITLE_START.exec(text);
  if (!start) return null;
  TITLE_END.lastIndex = TITLE_START.lastIndex;
  const end = TITLE_END.exec(text);
  return end && { start: start.index, end: TITLE_END.lastIndex, said: text.slice(start.index + start[0].length, end.index) };
}

export function parseShape(id: string, svgText: string): Shape {
  // the start of the tag, then its end: one pattern for both is quadratic on `<svg` repeated
  const open = /<svg\b/i.exec(svgText);
  const openEnd = open ? svgText.indexOf('>', open.index) : -1;
  if (!open || openEnd < 0) throw new Error(`${id}.svg: no <svg> element`);
  const written = svgText.slice(open.index + open[0].length, openEnd);
  const attribute = (name: string) => written.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1];
  const viewBox = attribute('viewBox');
  if (!viewBox || viewBox.trim().split(/[\s,]+/).length !== 4) throw new Error(`${id}.svg: a viewBox is needed ("0 0 160 80")`);
  const drawn = svgText.slice(openEnd + 1, svgText.lastIndexOf('</svg>'));
  const own = titleIn(drawn);
  // what is checked is what is kept
  const inner = withoutComments(own ? drawn.slice(0, own.start) + drawn.slice(own.end) : drawn).trim();
  checkShapeContent(id, inner);
  return {
    id,
    label: attribute('data-label') ?? id,
    title: titleIn(svgText)?.said.trim() ?? id,
    viewBox,
    // the assertions change nothing: any other text, or none, is not in the list and gives 'inside'
    text: ['inside', 'below', 'top'].includes(attribute('data-text') as Shape['text']) ? attribute('data-text') as Shape['text'] : 'inside',
    fit: attribute('data-fit') === 'contain' ? 'contain' : 'stretch',
    zone: attribute('data-zone') === 'true',
    note: attribute('data-note') === 'true',
    inner,
  };
}

// The assertions (`as`) on the raw values change nothing at run time: they say what the code assumes, as 0.1.x did.
// `today` (YYYY-MM-DD) is the date given to a diagram whose own `updated` is missing or not a date: the caller knows the clock, this
// module does not (ADR-0001 D6).
export function normalize(input: RawDiagram | null | undefined, shapeIds: ReadonlySet<string> | null = null, today: string): Diagram {
  if (!input || typeof input !== 'object') throw new Error('A diagram is a JSON object');
  const id = String(input.id ?? '');
  if (!DIAGRAM_ID.test(id)) throw new Error(`The id must be kebab-case (letters, digits, dashes), with folders if wanted (backend/payments): ${id}`);
  const width = clamp(input.width, 320, 8000);
  const height = clamp(input.height, 240, 8000);
  const ids = new Set<string>();
  const nodes: DiagramNode[] = (Array.isArray(input.nodes) ? input.nodes : []).slice(0, 600).map((node, index) => {
    const shape = String(node?.shape ?? '');
    if (!ID.test(shape) || (shapeIds && !shapeIds.has(shape))) throw new Error(`Unknown shape: ${shape}${shapeIds ? ` (one of ${[...shapeIds].join(', ')})` : ''}`);
    let nodeId = typeof node.id === 'string' && /^n\d+$/.test(node.id) && !ids.has(node.id) ? node.id : `n${index + 1}`;
    while (ids.has(nodeId)) nodeId = `n${Number(nodeId.slice(1)) + 1}`;
    ids.add(nodeId);
    const w = clamp(node.w, 8, width);
    const h = clamp(node.h, 8, height);
    return { id: nodeId, shape, x: clamp(node.x, 0, width - w), y: clamp(node.y, 0, height - h), w, h, label: clean(node.label, 300), note: clean(node.note, 2000), color: isColor(node.color) ? node.color : 'default' };
  });
  const linkIds = new Set<string>();
  const links: DiagramLink[] = (Array.isArray(input.links) ? input.links : []).slice(0, 1200).filter((link) => ids.has(link?.from as string) && ids.has(link?.to as string) && link.from !== link.to).map((link, index) => {
    let linkId = typeof link.id === 'string' && /^l\d+$/.test(link.id) && !linkIds.has(link.id) ? link.id : `l${index + 1}`;
    while (linkIds.has(linkId)) linkId = `l${Number(linkId.slice(1)) + 1}`;
    linkIds.add(linkId);
    // the filter above kept the links whose ends are node ids; a missing arrow is neither 'both' nor 'none'
    return { id: linkId, from: link.from as string, to: link.to as string, label: clean(link.label, 300), note: clean(link.note, 2000), style: link.style === 'dashed' ? 'dashed' : 'solid', arrow: ['both', 'none'].includes(link.arrow as string) ? link.arrow as DiagramLink['arrow'] : 'end' };
  });
  return { id, title: clean(input.title, 120) || id, note: clean(input.note, 4000), width, height, nodes, links, updated: typeof input.updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.updated) ? input.updated : today };
}

// -- geometry: a link goes from the edge of one box to the edge of the other, on the line between their centres
const centre = (node: DiagramNode): Position => ({ x: node.x + node.w / 2, y: node.y + node.h / 2 });
function edgePoint(node: DiagramNode, toward: Position): Position {
  const c = centre(node);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const scale = 1 / Math.max(Math.abs(dx) / (node.w / 2 + 4), Math.abs(dy) / (node.h / 2 + 4));
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}
export function linkPoints(link: DiagramLink, byId: ReadonlyMap<string, DiagramNode>): [Position, Position] {
  // `!`: the links of a diagram join its nodes (normalize drops the others)
  const from = byId.get(link.from)!;
  const to = byId.get(link.to)!;
  return [edgePoint(from, centre(to)), edgePoint(to, centre(from))];
}

// The zones (shapes marked data-zone) that hold a node: its box inside theirs
export function zonesOf(node: DiagramNode, diagram: Diagram, shapes: ReadonlyMap<string, Shape>): DiagramNode[] {
  return diagram.nodes.filter((zone) => zone !== node && shapes.get(zone.shape)?.zone && node.x >= zone.x && node.y >= zone.y && node.x + node.w <= zone.x + zone.w && node.y + node.h <= zone.y + zone.h);
}

export const readingOrder = (nodes: readonly DiagramNode[]): DiagramNode[] => [...nodes].sort((a, b) => (Math.abs(a.y - b.y) < 16 ? a.x - b.x : a.y - b.y));

// Notes numbered in reading order: the nodes with a note, the sticky notes, then the links with a note
export function numbered(diagram: Diagram, shapes: ReadonlyMap<string, Shape>): DiagramNote[] {
  const nodes = readingOrder(diagram.nodes).filter((node) => node.note || (shapes.get(node.shape)?.note && node.label));
  return [...nodes.map((node): NotedItem => ({ kind: 'node', item: node })), ...diagram.links.filter((link) => link.note).map((link): NotedItem => ({ kind: 'link', item: link }))].map((entry, index) => ({ ...entry, number: index + 1 }));
}

function wrap(text: string, width: number, size: number) {
  const perLine = Math.max(4, Math.floor(width / (size * 0.52)));
  const lines: string[] = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > perLine && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}
function textBlock(text: string, x: number, y: number, width: number, size: number, color: string, { weight = 400, anchor = 'middle', maxLines = 99, middle = false }: { weight?: number; anchor?: 'start' | 'middle'; maxLines?: number; middle?: boolean } = {}) {
  const lines = wrap(text, width, size).slice(0, maxLines);
  const lineHeight = Math.round(size * 1.3);
  const top = middle ? y - ((lines.length - 1) * lineHeight) / 2 - size * 0.35 + size : y + size;
  return `<text x="${x}" y="${top.toFixed(1)}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${lines.map((line, index) => `<tspan x="${x}" dy="${index ? lineHeight : 0}">${xml(line)}</tspan>`).join('')}</text>`;
}

export function renderNode(node: DiagramNode, shape: Shape | undefined): string {
  if (!shape) return `<rect x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" fill="#fff" stroke="#b91c1c" stroke-dasharray="4 3"/>${textBlock(`? ${node.shape}`, node.x + node.w / 2, node.y + node.h / 2, node.w - 8, 12, '#b91c1c', { middle: true })}`;
  const [ink] = COLORS[node.color] ?? COLORS.default;
  const below = shape.text === 'below';
  const labelSpace = below && node.label ? Math.min(node.h * 0.4, 34) : 0;
  const box = { x: node.x, y: node.y, w: node.w, h: node.h - labelSpace };
  // a saved .svg needs the xlink prefix declared; the other XML rules a shape can break are ticketed
  const xlink = shape.inner.includes('xlink:') ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : '';
  const art = `<svg${xlink} x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" viewBox="${shape.viewBox}" preserveAspectRatio="${shape.fit === 'contain' ? 'xMidYMid meet' : 'none'}" overflow="visible" color="${ink}" class="dz-shape" style="color:${ink}"><g class="dz-${node.color}">${shape.inner}</g></svg>`;
  const color = shape.note ? '#5c4a00' : ink;
  let label = '';
  if (node.label) {
    if (shape.text === 'below') label = textBlock(node.label, node.x + node.w / 2, node.y + node.h - labelSpace + 2, Math.max(node.w, 140), 13, color, { weight: 600, maxLines: 2 });
    else if (shape.text === 'top') label = textBlock(node.label, node.x + 12, node.y + 8, node.w - 24, 13, color, { weight: 600, anchor: 'start', maxLines: 1 });
    else label = textBlock(node.label, node.x + node.w / 2, node.y + node.h / 2, node.w - 16, 13, color, { weight: shape.note ? 400 : 600, middle: true, maxLines: Math.max(1, Math.floor((node.h - 8) / 17)) });
  }
  return `${art}${label}`;
}

export function renderLink(link: DiagramLink, byId: ReadonlyMap<string, DiagramNode>): string {
  const [a, b] = linkPoints(link, byId);
  const dash = link.style === 'dashed' ? ' stroke-dasharray="7 5"' : '';
  const markers = `${link.arrow !== 'none' ? ' marker-end="url(#dz-arrow)"' : ''}${link.arrow === 'both' ? ' marker-start="url(#dz-arrow-start)"' : ''}`;
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const label = link.label ? (() => {
    const lines = wrap(link.label, 160, 12);
    const width = Math.min(170, Math.max(...lines.map((line) => line.length)) * 6.6 + 12);
    const height = lines.length * 16 + 6;
    return `<rect x="${(middle.x - width / 2).toFixed(1)}" y="${(middle.y - height / 2).toFixed(1)}" width="${width.toFixed(1)}" height="${height}" rx="4" fill="#ffffff" fill-opacity="0.92"/>${textBlock(link.label, middle.x, middle.y, 160, 12, '#374151', { middle: true })}`;
  })() : '';
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#4b5563" stroke-width="1.75"${dash}${markers}/>${label}`;
}

export const DEFS = `<defs><marker id="dz-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#4b5563"/></marker><marker id="dz-arrow-start" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#4b5563"/></marker></defs>`;
export const STYLE = `<style>.dz-shape *{vector-effect:non-scaling-stroke}${Object.entries(COLORS).map(([name, [, fill, soft]]) => `.dz-${name} .fill{fill:${fill}}.dz-${name} .soft{fill:${soft}}`).join('')}</style>`;

// The order things are drawn in: zones first (they hold the others), then the links, then the nodes, so arrows end on top
// of zones and under boxes
export function layers(diagram: Diagram, shapes: ReadonlyMap<string, Shape>): { zones: DiagramNode[]; others: DiagramNode[] } {
  const zones = diagram.nodes.filter((node) => shapes.get(node.shape)?.zone);
  const others = diagram.nodes.filter((node) => !shapes.get(node.shape)?.zone);
  return { zones, others };
}

const marker = (number: number, cx: number, cy: number) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="#6d4aff"/><text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-family="${FONT}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">${number}</text>`;

export function markerPlace(entry: NotedItem, byId: ReadonlyMap<string, DiagramNode>): Position {
  if (entry.kind === 'node') return { x: entry.item.x + entry.item.w, y: entry.item.y };
  const [a, b] = linkPoints(entry.item, byId);
  return { x: (a.x + b.x) / 2 + 14, y: (a.y + b.y) / 2 - 14 };
}

export function renderSvg(diagram: Diagram, shapes: ReadonlyMap<string, Shape>): string {
  const { width, height } = diagram;
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const { zones, others } = layers(diagram, shapes);
  const notes = numbered(diagram, shapes);
  const pad = 24;
  const legendWidth = Math.max(width, 480);
  // `byId.get(…)!`: the links of a diagram join its nodes (normalize drops the others)
  const entries = [
    { text: `${diagram.title} · ${diagram.nodes.length} elements, ${diagram.links.length} links`, size: 15, weight: 700 },
    ...(diagram.note ? [{ text: diagram.note, size: 13 }] : []),
    ...notes.map(({ number, kind, item }) => ({ text: `${number}. ${kind === 'node' ? `[${item.shape}${item.label && !shapes.get(item.shape)?.note ? ` “${item.label}”` : ''}] ${shapes.get(item.shape)?.note ? item.label : item.note}` : `[link ${byId.get(item.from)!.label || item.from} → ${byId.get(item.to)!.label || item.to}] ${item.note}`}`, size: 13 })),
  ];
  let cursor = height + pad;
  const legend = entries.map((entry) => {
    const block = textBlock(entry.text, pad, cursor, legendWidth - pad * 2, entry.size, '#2b2f36', { weight: entry.weight ?? 400, anchor: 'start' });
    cursor += wrap(entry.text, legendWidth - pad * 2, entry.size).length * Math.round(entry.size * 1.3) + 10;
    return block;
  }).join('');
  const total = Math.ceil(cursor + pad);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${legendWidth}" height="${total}" viewBox="0 0 ${legendWidth} ${total}">
<title>${xml(`Diagram: ${diagram.title}`)}</title>
${STYLE}${DEFS}
<rect width="${legendWidth}" height="${total}" fill="#f6f7f9"/>
<rect width="${width}" height="${height}" fill="#ffffff" stroke="#d5d8de"/>
${zones.map((node) => `<g data-id="${node.id}">${renderNode(node, shapes.get(node.shape))}</g>`).join('')}
${diagram.links.map((link) => `<g data-id="${link.id}">${renderLink(link, byId)}</g>`).join('')}
${others.map((node) => `<g data-id="${node.id}">${renderNode(node, shapes.get(node.shape))}</g>`).join('')}
${notes.map((entry) => {
    const place = markerPlace(entry, byId);
    const inside = markPlace(width, place.x, place.y);
    return marker(entry.number, inside.x, inside.y);
  }).join('')}
<line x1="0" y1="${height + 8}" x2="${legendWidth}" y2="${height + 8}" stroke="#d5d8de"/>
${legend}
</svg>
`;
}

// The diagram in words, for an agent: every element top to bottom with its zone, then every link
export function describe(diagram: Diagram, shapes: ReadonlyMap<string, Shape>): string {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const name = (node: DiagramNode) => `${node.label ? `"${node.label}"` : node.id} (${shapes.get(node.shape)?.label ?? node.shape})`;
  const numbers = new Map(numbered(diagram, shapes).map(({ number, item }) => [item.id, number]));
  const lines = [`Diagram ${diagram.id}: "${diagram.title}"  ${diagram.nodes.length} element(s), ${diagram.links.length} link(s)  (${diagram.updated})`];
  if (diagram.note) lines.push(`The architect says: ${diagram.note}`);
  lines.push('', 'Elements, top to bottom:');
  for (const node of readingOrder(diagram.nodes)) {
    const inside = zonesOf(node, diagram, shapes).map((zone) => zone.label || zone.id);
    const number = numbers.has(node.id) ? `[${numbers.get(node.id)}] ` : '';
    lines.push(`  ${number}${node.id} ${name(node)}${inside.length ? `  in ${inside.join(' › ')}` : ''}${node.note ? `  NOTE: ${node.note}` : ''}`);
  }
  if (diagram.links.length) {
    // `byId.get(…)!`: the links of a diagram join its nodes (normalize drops the others)
    lines.push('', 'Links:');
    for (const link of diagram.links) {
      const arrow = link.arrow === 'both' ? '↔' : link.arrow === 'none' ? '—' : '→';
      const number = numbers.has(link.id) ? `[${numbers.get(link.id)}] ` : '';
      lines.push(`  ${number}${name(byId.get(link.from)!)} ${arrow} ${name(byId.get(link.to)!)}${link.label ? `: ${link.label}` : ''}${link.style === 'dashed' ? ' (dashed)' : ''}${link.note ? `  NOTE: ${link.note}` : ''}`);
    }
  }
  return lines.join('\n');
}
