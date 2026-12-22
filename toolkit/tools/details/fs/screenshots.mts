// The Screenshots port (app/shoot/ports.mts) on the design folder: the same path grammar and confinement as DesignFiles.
import { FsProjectFiles } from './project-files.mjs';
import type { Screenshots } from '../../app/shoot/ports.mjs';

export class FsScreenshots implements Screenshots {
  readonly files: FsProjectFiles;

  /** @param root the absolute design folder */
  constructor(root: string) {
    this.files = new FsProjectFiles(root);
  }

  async write(path: string, picture: Uint8Array): Promise<void> {
    await this.files.writeBytes(path, picture);
  }
}
