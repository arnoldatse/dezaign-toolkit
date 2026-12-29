// The declarations of the design's stylesheets, through /__styles.
import type { DeclarationRequest } from '../../../tools/app/styles/use-cases.mjs';
import type { StyleDeclaration, StyleRepository } from '../../app/edit/ports.js';
import type { HttpClient } from './http-client.js';

const STYLES_URL = '/__styles';

export class HttpStyleRepository implements StyleRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  // the body holds the fields of the contract only, whatever else the object given has
  write({ file, selector, property, value }: StyleDeclaration): Promise<void> {
    return this.#http.send('PATCH', STYLES_URL, { file, selector, property, value } satisfies DeclarationRequest);
  }
}
