// Pure rules of the two kinds of canvas of the design, wireframes and architecture diagrams: what an id is, what the list shows
// of each, how a shape file's problems are worded. No I/O (app/wireframes and app/diagrams read and write the files).
import { DesignError } from './errors.mjs';
import { LAYOUT } from './layout.mjs';
import { numbered as numberedWireframe } from '../../lib/core/wireframe.js';
import { numbered as numberedDiagram } from '../../lib/core/diagram.js';
import type { Diagram, Shape } from '../../lib/core/diagram.js';
import type { Wireframe } from '../../lib/core/wireframe.js';

const ITEM = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // an id of a wireframe or a diagram: folders allowed
const SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/; // a shape's id

// The assertions (`as`) here change nothing at run time: the pattern reads the value as a text, it does not prove it is one.
// An array of one text passes too, and is returned as it is, as in 0.1.x.
/** The wireframe id, or an error. */
export function checkWireframeId(id: unknown): string {
  if (!ITEM.test((id as string | undefined) ?? '')) throw new DesignError('wireframe-id', `Not a wireframe id: ${id}`, { id });
  return id as string;
}
/** The diagram id, or an error. */
export function checkDiagramId(id: unknown): string {
  if (!ITEM.test((id as string | undefined) ?? '')) throw new DesignError('diagram-id', `Not a diagram id: ${id}`, { id });
  return id as string;
}
/** Whether a shape file name (without .svg) is kebab-case. */
export const isShapeId = (id: string) => SHAPE.test(id);
/** The error text of a shape file that is not kebab-case, from where it is. */
export const shapeNameError = (source: string, file: string) => `${source === 'project' ? LAYOUT.shapes : `toolkit/${LAYOUT.baseShapes}`}/${file}: the name must be kebab-case`;
/** The error text of a shape file that cannot be read (the message already names the file). */
export const shapeReadError = (source: string, message: string) => `${source === 'project' ? LAYOUT.shapes : `toolkit/${LAYOUT.baseShapes}`}/${message}`;

/** The id of a canvas from its file path relative to its folder (with /), without the .json. */
export const idOfFile = (file: string) => file.slice(0, -5);

/** What the list of wireframes shows of one. */
export interface WireframeRow {
  id: string;
  title: string;
  /** the id of the design page it is for */
  page: string | null;
  width: number;
  height: number;
  /** how many elements it has */
  elements: number;
  /** how many notes it has, the one on the whole screen included */
  notes: number;
  /** YYYY-MM-DD */
  updated: string;
}

/** The row of a wireframe. */
export function wireframeRow(wireframe: Wireframe): WireframeRow {
  return {
    id: wireframe.id,
    title: wireframe.title,
    page: wireframe.page,
    width: wireframe.width,
    height: wireframe.height,
    elements: wireframe.elements.length,
    notes: numberedWireframe(wireframe).length + (wireframe.note ? 1 : 0),
    updated: wireframe.updated,
  };
}
/** What the list of diagrams shows of one. */
export interface DiagramRow {
  id: string;
  title: string;
  nodes: number;
  links: number;
  /** how many notes it has, the one on the whole diagram included */
  notes: number;
  /** YYYY-MM-DD */
  updated: string;
}

/** The row of a diagram (shapes: Map id -> shape). */
export function diagramRow(diagram: Diagram, shapes: ReadonlyMap<string, Shape>): DiagramRow {
  return { id: diagram.id, title: diagram.title, nodes: diagram.nodes.length, links: diagram.links.length, notes: numberedDiagram(diagram, shapes).length + (diagram.note ? 1 : 0), updated: diagram.updated };
}
