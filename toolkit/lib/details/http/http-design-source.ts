// The design as the toolkit's screens read it, from the local server.
import type { DescribedSpace as DescribedSpaceAnswer } from '../../../tools/app/spaces/use-cases.mjs';
import type { DescribedSpace, DesignSource } from '../../app/design/ports.js';
import type { DesignConfig } from '../../core/design-config.js';
import type { ReviewComment } from '../../core/review-comment.js';
import { dirOf } from '../../core/spaces.js';
import { toDescribedSpace } from './design-mapper.js';
import type { HttpClient } from './http-client.js';
import { listComments } from './http-comments.js';
import { SPACES_URL } from './http-spaces.js';

export class HttpDesignSource implements DesignSource {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  readConfig(): Promise<DesignConfig> {
    // parsed, not checked: design.json is served as written
    return this.#http.readUnchecked('/design.json') as Promise<DesignConfig>;
  }

  readComments(): Promise<ReviewComment[]> {
    return listComments(this.#http);
  }

  async readSpaces(): Promise<DescribedSpace[]> {
    const spaces = (await this.#http.readOr(SPACES_URL, [])) as DescribedSpaceAnswer[];
    return spaces.map(toDescribedSpace);
  }

  readTokenSheet(space: string): Promise<string> {
    return this.#http.readTextOr(`/${dirOf(space)}tokens/tokens.css`, '');
  }
}
