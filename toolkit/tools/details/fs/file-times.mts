// The FileTimes port (app/ports.mts) on the file system: when a file of the design was last changed.
import { stat } from 'node:fs/promises';
import { FsDesignFiles, nothingThere } from './design-files.mjs';
import type { FileTimes } from '../../app/ports.mjs';

export class FsFileTimes implements FileTimes {
  readonly files: FsDesignFiles;

  /** @param root the absolute design folder */
  constructor(root: string) {
    this.files = new FsDesignFiles(root);
  }

  async modifiedAt(path: string): Promise<number | null> {
    const target = await this.files.readablePath(path);
    const info = target === null ? null : await stat(target).catch(nothingThere(null));
    return info?.isFile() ? info.mtimeMs : null;
  }
}
