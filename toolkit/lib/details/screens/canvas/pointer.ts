// The pointer on the board of a canvas, and the shapes drawn over it while a gesture goes on.
// The `!`: the board and its shapes are those of the markup just drawn (a gesture goes on only over a drawn board).
import type { Position } from '../../../core/canvas-geometry.js';

/** Where the pointer is, in board units: its place divided by the zoom. */
export function pointInBoard(board: string, event: PointerEvent, zoom: number): Position {
  const box = document.querySelector(board)!.getBoundingClientRect();
  return { x: (event.clientX - box.left) / zoom, y: (event.clientY - box.top) / zoom };
}

/** Takes a press of the first button on the board, whose moves stay ours even off it; false for any other press. */
export function takePress(event: PointerEvent, board: string): boolean {
  const pressed = (event.target as Element).closest(board);
  if (!pressed || event.button !== 0) return false;
  event.preventDefault();
  try {
    pressed.setPointerCapture(event.pointerId);
  } catch {
    // a pointer that cannot be captured still works while it stays over the page
  }
  return true;
}

/** Gives a shape of the board its attributes and sets it shown; today it stays hidden (an SVG element). */
export function showOverBoard(selector: string, attributes: Record<string, string | number>): void {
  // an SVG element has no `hidden` property: set as before
  const shape = document.querySelector(selector)! as object as SVGElement & { hidden: boolean };
  // setAttribute writes a number as its text
  Object.entries(attributes).forEach(([name, value]) => shape.setAttribute(name, value as string));
  shape.hidden = false;
}
