// The TempFolders port (app/ports.mts): empty folders in the system's temporary folder.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsProjectFiles } from './project-files.mjs';
import type { TempFolder, TempFolders } from '../../app/ports.mjs';

export class FsTempFolders implements TempFolders {
  async make(prefix: string): Promise<TempFolder> {
    const folder = await mkdtemp(join(tmpdir(), prefix));
    return { files: new FsProjectFiles(folder), remove: () => rm(folder, { recursive: true, force: true }) };
  }
}
