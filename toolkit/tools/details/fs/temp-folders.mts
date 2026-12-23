// The TempFolders port (app/ports.mts): empty folders in the system's temporary folder.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsProjectFiles } from './project-files.mjs';
import { BUSY_CODES, retrying } from './retry.mjs';
import type { TempFolder, TempFolders } from '../../app/ports.mjs';

const HELD_CODES: readonly string[] = Object.freeze([...BUSY_CODES, 'ENOTEMPTY']);
// The waits total 5 seconds; the time of up to 51 tries comes on top. The `maxRetries` of `rm` is not used: it applies to
// each entry and again to each folder above, so that a held file deep in a clone would be waited for during hours.
const WAITS: readonly number[] = Object.freeze(Array.from({ length: 50 }, () => 100));

export class FsTempFolders implements TempFolders {
  async make(prefix: string): Promise<TempFolder> {
    const folder = await mkdtemp(join(tmpdir(), prefix));
    return { files: new FsProjectFiles(folder), remove: () => retrying(() => rm(folder, { recursive: true, force: true }), HELD_CODES, WAITS) };
  }
}
