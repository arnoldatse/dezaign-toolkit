// The wireframes of the design, through /__wireframes.
import type { MoveWireframeInput, WireframeId, WireframeRow as WireframeRowAnswer } from '../../../tools/app/wireframes/use-cases.mjs';
import type { NewWireframe, WireframeRepository, WireframeRow } from '../../app/wireframes/ports.js';
import type { RawWireframe, Wireframe } from '../../core/wireframe.js';
import type { HttpClient } from './http-client.js';

const WIREFRAMES_URL = '/__wireframes';

export class HttpWireframeRepository implements WireframeRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  listAtStart(): Promise<WireframeRow[]> {
    return this.#http.readOr(WIREFRAMES_URL, []) as Promise<WireframeRowAnswer[]>;
  }

  list(): Promise<WireframeRow[]> {
    return this.#http.readUnchecked(WIREFRAMES_URL) as Promise<WireframeRowAnswer[]>;
  }

  read(id: string): Promise<Wireframe | null> {
    return this.#http.readUnlessRefused(`${WIREFRAMES_URL}?id=${encodeURIComponent(id)}`, null) as Promise<Wireframe | null>;
  }

  save(drawing: Wireframe): Promise<Wireframe> {
    return this.#http.write('PUT', WIREFRAMES_URL, { wireframe: drawing } satisfies { wireframe: RawWireframe }) as Promise<Wireframe>;
  }

  // field by field: the contract's fields are all optional, so only an object written here is checked
  create({ id, title, page, width, height, note, elements }: NewWireframe): Promise<void> {
    return this.#http.send('PUT', WIREFRAMES_URL, { wireframe: { id, title, page, width, height, note, elements } } satisfies { wireframe: RawWireframe });
  }

  move(from: string, to: string): Promise<void> {
    return this.#http.send('POST', WIREFRAMES_URL, { from, to } satisfies MoveWireframeInput);
  }

  remove(id: string): Promise<void> {
    return this.#http.sendUnchecked('DELETE', WIREFRAMES_URL, { id } satisfies WireframeId);
  }
}
