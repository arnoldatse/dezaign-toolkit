// The requests of the toolkit's screens to the local server. Each method says what it does of the three ways a request can
// fail: the server answers an error (refused), it cannot be reached (unreachable), what it answers cannot be read as JSON
// (unreadable). An answer is given as parsed, not checked: the adapter that asks gives it its type.
import { RefusedError, UnreachableError } from '../../app/shared/errors.js';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type WriteMethod = 'DELETE' | 'PATCH' | 'POST' | 'PUT';

export class HttpClient {
  readonly #fetch: Fetch;

  /** Give an arrow function around the native `fetch`, never `fetch` itself. */
  constructor(fetch: Fetch) {
    this.#fetch = fetch;
  }

  /** `fallback` when refused or unreachable; rejects when unreadable. */
  async readOr(url: string, fallback: unknown): Promise<unknown> {
    const response = await this.#answerOrNull(url);
    return response?.ok ? response.json() : fallback;
  }

  /** `fallback` when refused; rejects when unreachable or unreadable. */
  async readUnlessRefused(url: string, fallback: unknown): Promise<unknown> {
    const response = await this.#request(url);
    return response.ok ? response.json() : fallback;
  }

  /** The body whatever the status; rejects when unreachable or unreadable. */
  async readUnchecked(url: string): Promise<unknown> {
    return (await this.#request(url)).json();
  }

  /** The text, read again each time; `fallback` when refused or unreachable. */
  async readTextOr(url: string, fallback: string): Promise<string> {
    const response = await this.#answerOrNull(url, { cache: 'no-store' });
    return response?.ok ? response.text() : fallback;
  }

  /** Rejects when refused (RefusedError), unreachable (UnreachableError) or unreadable. */
  async read(url: string): Promise<unknown> {
    return (await this.#accepted(url)).json();
  }

  /** Gives the answer; rejects when refused, unreachable or unreadable. */
  async write(method: WriteMethod, url: string, body: object): Promise<unknown> {
    return (await this.#accepted(url, writing(method, body))).json();
  }

  /** The answer is not read; rejects when refused or unreachable. */
  async send(method: WriteMethod, url: string, body: object): Promise<void> {
    await this.#accepted(url, writing(method, body));
  }

  /** Neither the status nor the answer is read; rejects when unreachable. */
  async sendUnchecked(method: WriteMethod, url: string, body: object): Promise<void> {
    await this.#request(url, writing(method, body));
  }

  async #request(url: string, init?: RequestInit): Promise<Response> {
    // called on its own: the native fetch refuses to be called as a method
    const request = this.#fetch;
    try {
      return await (init ? request(url, init) : request(url));
    } catch (error) {
      // `as`: what fetch rejects with is an Error
      throw new UnreachableError((error as Error).message, { cause: error });
    }
  }

  // null when the server cannot be reached
  #answerOrNull(url: string, init?: RequestInit): Promise<Response | null> {
    return this.#request(url, init).catch(() => null);
  }

  async #accepted(url: string, init?: RequestInit): Promise<Response> {
    const response = await this.#request(url, init);
    if (!response.ok) throw new RefusedError(await response.text());
    return response;
  }
}

const writing = (method: WriteMethod, body: object): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
