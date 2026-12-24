// The folders of the lists, through /__folders.
import type { FolderInput, FolderResult, MovedItem, MoveItemInput, RenameFolderInput } from '../../../tools/app/folders/use-cases.mjs';
import type { FolderRepository } from '../../app/folders/ports.js';
import { toMadeFolder, toMovedId } from './folder-mapper.js';
import type { HttpClient } from './http-client.js';

const FOLDERS_URL = '/__folders';

/** The body of a write, by action, as the contract names its fields. */
type FolderRequest =
  | (FolderInput & { action: 'create' | 'delete' })
  | (RenameFolderInput & { action: 'rename' })
  | (MoveItemInput & { action: 'move' });

export class HttpFolderRepository implements FolderRepository {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  list(area: string, space: string): Promise<string[]> {
    return this.#http.readOr(`${FOLDERS_URL}?area=${encodeURIComponent(area)}&space=${encodeURIComponent(space)}`, []) as Promise<string[]>;
  }

  async create(area: string, space: string, path: string): Promise<string> {
    return toMadeFolder((await this.#post({ area, action: 'create', path, space })) as FolderResult);
  }

  // `write` also where the answer is not used: an accepted answer that cannot be read rejects
  async rename(area: string, space: string, path: string, to: string): Promise<void> {
    await this.#post({ area, action: 'rename', path, to, space });
  }

  async remove(area: string, space: string, path: string): Promise<void> {
    await this.#post({ area, action: 'delete', path, space });
  }

  async moveItem(area: string, space: string, id: string, to: string): Promise<string> {
    return toMovedId((await this.#post({ area, action: 'move', id, to, space })) as MovedItem);
  }

  #post(body: FolderRequest): Promise<unknown> {
    return this.#http.write('POST', FOLDERS_URL, body);
  }
}
