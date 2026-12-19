// Pure rules of the two kinds of canvas of the design, wireframes and architecture diagrams: what an id is, what the list shows
// of each, how a shape file's problems are worded. No I/O (wireframes-store.mjs and diagrams-store.mjs read and write the files).
import { DesignError } from './errors.mjs';
import { LAYOUT } from './layout.mjs';
import { numbered as numberedWireframe } from '../../lib/core/wireframe.js';
import { numbered as numberedDiagram } from '../../lib/core/diagram.js';

const ITEM = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/; // an id of a wireframe or a diagram: folders allowed
const SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/; // a shape's id

/** The wireframe id, or an error. */
export function checkWireframeId(id) {
  if (!ITEM.test(id ?? '')) throw new DesignError('wireframe-id', `Not a wireframe id: ${id}`, { id });
  return id;
}
/** The diagram id, or an error. */
export function checkDiagramId(id) {
  if (!ITEM.test(id ?? '')) throw new DesignError('diagram-id', `Not a diagram id: ${id}`, { id });
  return id;
}
/** Whether a shape file name (without .svg) is kebab-case. */
export const isShapeId = (id) => SHAPE.test(id);
/** The error text of a shape file that is not kebab-case, from where it is. */
export const shapeNameError = (source, file) => `${source === 'project' ? LAYOUT.shapes : `toolkit/${LAYOUT.baseShapes}`}/${file}: the name must be kebab-case`;
/** The error text of a shape file that cannot be read (the message already names the file). */
export const shapeReadError = (source, message) => `${source === 'project' ? LAYOUT.shapes : `toolkit/${LAYOUT.baseShapes}`}/${message}`;

/** The id of a canvas from its file path relative to its folder (with /), without the .json. */
export const idOfFile = (file) => file.slice(0, -5);

/** What the list of wireframes shows of one. */
export function wireframeRow(wireframe) {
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
/** What the list of diagrams shows of one (shapes: Map id -> shape). */
export function diagramRow(diagram, shapes) {
  return { id: diagram.id, title: diagram.title, nodes: diagram.nodes.length, links: diagram.links.length, notes: numberedDiagram(diagram, shapes).length + (diagram.note ? 1 : 0), updated: diagram.updated };
}
