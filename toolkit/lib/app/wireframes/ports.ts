// The wireframes of the design: the list's rows, what makes one, and where they are kept.
import type { Wireframe } from '../../core/wireframe.js';
import type { CanvasRepository } from '../shared/canvas/ports.js';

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

/** An empty wireframe, as it is written to make it. */
export interface NewWireframe {
  id: string;
  title: string;
  page: string | null;
  width: number;
  height: number;
  note: string;
  elements: [];
}

export type WireframeRepository = CanvasRepository<Wireframe, WireframeRow, NewWireframe>;
