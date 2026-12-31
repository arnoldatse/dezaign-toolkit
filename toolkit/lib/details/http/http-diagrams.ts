// The architecture diagrams through /__diagrams, and the shapes they are drawn with through /__shapes.
import type { DiagramId, DiagramRow as DiagramRowAnswer, ListedShape as ListedShapeAnswer, MoveDiagramInput } from '../../../tools/app/diagrams/use-cases.mjs';
import type { DiagramRepository, DiagramRow, ListedShape, NewDiagram, ShapeRepository } from '../../app/architecture/ports.js';
import type { Diagram, RawDiagram } from '../../core/diagram.js';
import type { HttpClient } from './http-client.js';

const DIAGRAMS_URL = '/__diagrams';
const SHAPES_URL = '/__shapes';

export class HttpDiagramRepository implements DiagramRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  listAtStart(): Promise<DiagramRow[]> {
    return this.#http.readOr(DIAGRAMS_URL, []) as Promise<DiagramRowAnswer[]>;
  }

  list(): Promise<DiagramRow[]> {
    return this.#http.readUnchecked(DIAGRAMS_URL) as Promise<DiagramRowAnswer[]>;
  }

  read(id: string): Promise<Diagram | null> {
    return this.#http.readUnlessRefused(`${DIAGRAMS_URL}?id=${encodeURIComponent(id)}`, null) as Promise<Diagram | null>;
  }

  save(drawing: Diagram): Promise<Diagram> {
    return this.#http.write('PUT', DIAGRAMS_URL, { diagram: drawing } satisfies { diagram: RawDiagram }) as Promise<Diagram>;
  }

  // field by field: the contract's fields are all optional, so only an object written here is checked
  create({ id, title, width, height, note, nodes, links }: NewDiagram): Promise<void> {
    return this.#http.send('PUT', DIAGRAMS_URL, { diagram: { id, title, width, height, note, nodes, links } } satisfies { diagram: RawDiagram });
  }

  move(from: string, to: string): Promise<void> {
    return this.#http.send('POST', DIAGRAMS_URL, { from, to } satisfies MoveDiagramInput);
  }

  remove(id: string): Promise<void> {
    return this.#http.sendUnchecked('DELETE', DIAGRAMS_URL, { id } satisfies DiagramId);
  }
}

export class HttpShapeRepository implements ShapeRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  list(): Promise<ListedShape[]> {
    return this.#http.readUnchecked(SHAPES_URL) as Promise<ListedShapeAnswer[]>;
  }
}
