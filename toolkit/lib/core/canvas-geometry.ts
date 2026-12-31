// The geometry of the two canvases (the wireframes and the architecture diagrams): their grid, and what a gesture of the
// pointer does to a box on the board. In board units.

import type { Size } from './view-zoom.js';

export interface Position {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The corners a box is resized by, in the order their handles are drawn. */
export const CORNERS = Object.freeze(['nw', 'ne', 'sw', 'se'] as const);
export type Corner = (typeof CORNERS)[number];

/** The step everything snaps to. */
export const GRID = 8;
// a drag shorter than this both ways is a click: it gives the usual size
const CLICK = GRID * 2;

export const snap = (value: number): number => Math.round(value / GRID) * GRID;

/** Where the number of a note goes: at `x`, `y`, held inside the right and top sides of a board `width` wide. */
export const markPlace = (width: number, x: number, y: number): Position => ({ x: Math.min(width - 10, x), y: Math.max(10, y) });

/** The point of a corner of a box. */
export const cornerPoint = (box: Box, corner: Corner): Position => ({ x: corner.includes('w') ? box.x : box.x + box.w, y: corner.includes('n') ? box.y : box.y + box.h });

/**
 * Where a box dragged by `delta` goes: snapped, and held on the board. A box larger than the board goes past its left or top
 * side (a known defect, kept: DT-186).
 */
export function moveBox(origin: Box, delta: Position, board: Size): Position {
  return {
    x: Math.min(board.width - origin.w, Math.max(0, snap(origin.x + delta.x))),
    y: Math.min(board.height - origin.h, Math.max(0, snap(origin.y + delta.y))),
  };
}

/**
 * A box resized by the handle of a corner: the sides of that corner follow the pointer, snapped, held on the board and one
 * grid step at least from the sides that stay. The step wins over the board: a box shorter than it, against a side of the
 * board, goes past that side (a known defect, kept: DT-186).
 */
export function resizeBox(origin: Box, corner: Corner, delta: Position, board: Size): Box {
  const left = corner.includes('w') ? Math.min(origin.x + origin.w - GRID, Math.max(0, snap(origin.x + delta.x))) : origin.x;
  const top = corner.includes('n') ? Math.min(origin.y + origin.h - GRID, Math.max(0, snap(origin.y + delta.y))) : origin.y;
  const right = corner.includes('e') ? Math.max(origin.x + GRID, Math.min(board.width, snap(origin.x + origin.w + delta.x))) : origin.x + origin.w;
  const bottom = corner.includes('s') ? Math.max(origin.y + GRID, Math.min(board.height, snap(origin.y + origin.h + delta.y))) : origin.y + origin.h;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The box between `from` (already snapped) and `to`, snapped: what a drag spans, which may be empty. */
export function spannedBox(from: Position, to: Position): Box {
  const [x, y] = [snap(to.x), snap(to.y)];
  return { x: Math.min(from.x, x), y: Math.min(from.y, y), w: Math.abs(x - from.x), h: Math.abs(y - from.y) };
}

/**
 * The box drawn by a drag from `from` (already snapped) to `to`: `minimum` at least on each side; a drag too short on both sides
 * (a click) gives the `usual` size.
 */
export function drawnBox(from: Position, to: Position, { minimum, usual }: { minimum: number; usual: readonly [number, number] }): Box {
  const span = spannedBox(from, to);
  const small = span.w < CLICK && span.h < CLICK;
  const [w, h] = small ? usual : [Math.max(minimum, span.w), Math.max(minimum, span.h)];
  return { x: span.x, y: span.y, w, h };
}

/** The nodes a zone holds: those whose box is inside its box, the zone itself apart. */
export function heldBy<Node extends Box>(zone: Box, nodes: readonly Node[]): Node[] {
  return nodes.filter((node) => node !== zone && node.x >= zone.x && node.y >= zone.y && node.x + node.w <= zone.x + zone.w && node.y + node.h <= zone.y + zone.h);
}

/** Where an item goes in the drawing order: above all the others, or under them. */
export type Order = 'front' | 'back';

/** The items with `item` drawn above ('front') or under the others. */
export function reordered<Item extends { id: string }>(items: readonly Item[], item: Item, order: Order): Item[] {
  const others = items.filter((other) => other.id !== item.id);
  return order === 'front' ? [...others, item] : [item, ...others];
}

/** Where an arrow key puts a position: one unit in its direction, a grid step with `big`. */
export function nudged(position: Position, [x, y]: readonly [number, number], big: boolean): Position {
  const distance = big ? GRID : 1;
  return { x: position.x + x * distance, y: position.y + y * distance };
}

/** A copy of an item under another id, `offset` further both ways. */
export const offsetCopy = <Item extends Position & { id: string }>(item: Item, id: string, offset: number): Item => ({ ...item, id, x: item.x + offset, y: item.y + offset });
