// The architecture diagrams: the list's rows, the shapes, where they are kept, and the documents listed below them.
import type { Diagram, Shape } from '../../core/diagram.js';
import type { CanvasAddress, CanvasQuestions, CanvasRepository } from '../shared/canvas/ports.js';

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

/** An empty diagram, as it is written to make it. */
export interface NewDiagram {
  id: string;
  title: string;
  width: number;
  height: number;
  note: string;
  nodes: [];
  links: [];
}

export type DiagramRepository = CanvasRepository<Diagram, DiagramRow, NewDiagram>;

/** A shape of the palette, the toolkit's own or the project's. */
export type ListedShape = Shape & { source: 'toolkit' | 'project' };

export interface ShapeRepository {
  /** what the server answers, whatever its status; rejects when it cannot be reached */
  list(): Promise<ListedShape[]>;
}

export interface DiagramQuestions extends CanvasQuestions {
  /** the open document has changes not saved: leave it all the same? */
  confirmLeaveDocument(): Promise<boolean>;
}

export interface DiagramAddress extends CanvasAddress {
  /** Names the diagram `id`, or none; names no document any more. */
  show(id: string | null): void;
  /** Names no diagram, and leaves the rest of the address. */
  hide(): void;
}

/**
 * The documents of the architecture, which take the board's place while one is open. Before their panel is started,
 * `isOpen` and `dirty` give false and `close` does nothing.
 */
export interface ArchitectureDocuments {
  isOpen(): boolean;
  dirty(): boolean;
  close(): void;
}
