// The TempFolders port (app/ports.mjs): empty folders in the system's temporary folder.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsProjectFiles } from './project-files.mjs';

/** @implements {import('../../app/ports.mjs').TempFolders} */
export class FsTempFolders {
  async make(prefix) {
    const folder = await mkdtemp(join(tmpdir(), prefix));
    return { files: new FsProjectFiles(folder), remove: () => rm(folder, { recursive: true, force: true }) };
  }
}
