// The Markdown documents of the design, through /__documents.
import type { DocumentPath, DocumentRow as DocumentRowAnswer, DocumentText, MoveDocumentInput, WriteDocumentInput } from '../../../tools/app/documents/use-cases.mjs';
import type { DocumentRepository, DocumentRow } from '../../app/documents/ports.js';
import type { HttpClient } from './http-client.js';

const DOCUMENTS_URL = '/__documents';

export class HttpDocumentRepository implements DocumentRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  list(root: string): Promise<DocumentRow[]> {
    return this.#http.readOr(`${DOCUMENTS_URL}?root=${encodeURIComponent(root)}`, []) as Promise<DocumentRowAnswer[]>;
  }

  async read(path: string): Promise<string> {
    return ((await this.#http.read(`${DOCUMENTS_URL}?path=${encodeURIComponent(path)}`)) as DocumentText).text;
  }

  save(path: string, text: string): Promise<void> {
    return this.#http.send('PUT', DOCUMENTS_URL, { path, text } satisfies WriteDocumentInput);
  }

  create(path: string, text: string): Promise<void> {
    return this.#http.send('PUT', DOCUMENTS_URL, { path, text, create: true } satisfies WriteDocumentInput);
  }

  move(from: string, to: string): Promise<void> {
    return this.#http.send('POST', DOCUMENTS_URL, { from, to } satisfies MoveDocumentInput);
  }

  remove(path: string): Promise<void> {
    return this.#http.sendUnchecked('DELETE', DOCUMENTS_URL, { path } satisfies DocumentPath);
  }
}
