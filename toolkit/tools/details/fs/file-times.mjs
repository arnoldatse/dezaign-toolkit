// The FileTimes port (app/ports.mjs) on the file system: when a file of the design was last changed.
import { stat } from 'node:fs/promises';
import { FsDesignFiles, nothingThere } from './design-files.mjs';

/** @implements {import('../../app/ports.mjs').FileTimes} */
export class FsFileTimes {
  /** @param {string} root the absolute design folder */
  constructor(root) {
    this.files = new FsDesignFiles(root);
  }

  async modifiedAt(path) {
    const info = await stat(this.files.absolute(path)).catch(nothingThere(null));
    return info?.isFile() ? info.mtimeMs : null;
  }
}
