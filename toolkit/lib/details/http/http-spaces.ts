// The spaces of the UI design, through /__spaces.
import type { MoveEntryInput, MovedEntry as MovedEntryAnswer, RenameSpaceInput, SpaceChangeInput, SpaceId } from '../../../tools/app/spaces/use-cases.mjs';
import type { EntryMove, MovedEntry, SpaceRepository } from '../../app/spaces/ports.js';
import type { HttpClient } from './http-client.js';
import { toMovedEntry } from './space-mapper.js';

export const SPACES_URL = '/__spaces';

/** The body of a write, by action, as the contract names its fields. */
type SpaceRequest =
  | (SpaceChangeInput & { action: 'create' | 'update' })
  | (RenameSpaceInput & { action: 'rename' })
  | (SpaceId & { action: 'delete' | 'spec' })
  | (MoveEntryInput & { action: 'move' });

export class HttpSpaceRepository implements SpaceRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  async create(id: string, title: string): Promise<void> {
    await this.#post({ action: 'create', id, title });
  }

  async setTitle(id: string, title: string): Promise<void> {
    await this.#post({ action: 'update', id, title });
  }

  async rename(id: string, to: string): Promise<void> {
    await this.#post({ action: 'rename', id, to });
  }

  async remove(id: string): Promise<void> {
    await this.#post({ action: 'delete', id });
  }

  async createSpec(id: string): Promise<void> {
    await this.#post({ action: 'spec', id });
  }

  async moveEntry({ kind, id, from, to }: EntryMove): Promise<MovedEntry> {
    return toMovedEntry((await this.#post({ action: 'move', kind, id, from, to })) as MovedEntryAnswer);
  }

  // `write` also where the answer is not used: an accepted answer that cannot be read rejects
  #post(body: SpaceRequest): Promise<unknown> {
    return this.#http.write('POST', SPACES_URL, body);
  }
}
