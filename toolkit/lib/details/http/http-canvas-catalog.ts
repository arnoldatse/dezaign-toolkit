// The canvases a document can show, through /__diagrams and /__wireframes.
import type { DiagramRow } from '../../../tools/app/diagrams/use-cases.mjs';
import type { WireframeRow } from '../../../tools/app/wireframes/use-cases.mjs';
import type { CanvasCatalog, EmbedChoice } from '../../app/documents/ports.js';
import { toDiagramChoice, toWireframeChoice } from './canvas-catalog-mapper.js';
import type { HttpClient } from './http-client.js';

export class HttpCanvasCatalog implements CanvasCatalog {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  // the two lists are asked together
  async list(): Promise<EmbedChoice[]> {
    const [diagrams, wireframes] = await Promise.all([
      this.#http.readUnlessRefused('/__diagrams', []) as Promise<DiagramRow[]>,
      this.#http.readUnlessRefused('/__wireframes', []) as Promise<WireframeRow[]>,
    ]);
    return [...diagrams.map(toDiagramChoice), ...wireframes.map(toWireframeChoice)];
  }
}
