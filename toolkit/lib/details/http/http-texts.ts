// The texts of the design, through /__texts.
import type { SetTextInput, TextReading as TextReadingAnswer } from '../../../tools/app/texts/use-cases.mjs';
import type { TextReading, TextRepository, TextWrite } from '../../app/edit/ports.js';
import type { HttpClient } from './http-client.js';
import { toTextReading } from './text-mapper.js';

const TEXTS_URL = '/__texts';

export class HttpTextRepository implements TextRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  async read(key: string, space: string): Promise<TextReading> {
    return toTextReading((await this.#http.read(`${TEXTS_URL}?key=${encodeURIComponent(key)}&space=${encodeURIComponent(space)}`)) as TextReadingAnswer);
  }

  // the body holds the fields of the contract only, whatever else the object given has
  write({ lang, key, value, space }: TextWrite): Promise<void> {
    return this.#http.send('PATCH', TEXTS_URL, { lang, key, value, space } satisfies SetTextInput);
  }
}
