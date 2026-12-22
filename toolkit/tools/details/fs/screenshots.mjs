// The Screenshots port (app/shoot/ports.mjs) on the design folder: the same path grammar and confinement as DesignFiles.
import { FsProjectFiles } from './project-files.mjs';

/** @implements {import('../../app/shoot/ports.mjs').Screenshots} */
export class FsScreenshots {
  /** @param {string} root the absolute design folder */
  constructor(root) {
    this.files = new FsProjectFiles(root);
  }

  async write(path, picture) {
    await this.files.writeBytes(path, picture);
  }
}
