// The ProjectFiles port (app/ports.mjs) on the file system: the DesignFiles adapter plus bytes and `locate`, with the two stricter
// answers of that port (a folder removal refuses a file, a move refuses a taken target).
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { FsDesignFiles, noSuchFile, nothingThere } from './design-files.mjs';

const refusal = (code, text) => Object.assign(new Error(`${code}: ${text}`), { code });

/** @implements {import('../../app/ports.mjs').ProjectFiles} */
export class FsProjectFiles extends FsDesignFiles {
  async readBytes(path) {
    const bytes = await readFile(this.absolute(path)).catch(noSuchFile);
    return bytes && new Uint8Array(bytes);
  }

  async writeBytes(path, bytes) {
    await writeFile(this.absolute(path), bytes);
  }

  async removeFolder(path) {
    const target = this.absolute(path);
    const info = await lstat(target).catch(nothingThere(null));
    if (info?.isFile()) throw refusal('ENOTDIR', `not a directory, rm '${target}'`);
    await super.removeFolder(path);
  }

  async move(from, to) {
    const [source, target] = [this.absolute(from), this.absolute(to)];
    if (await lstat(target).catch(nothingThere(null))) throw refusal('EEXIST', `file already exists, rename '${source}' -> '${target}'`);
    await super.move(from, to);
  }

  locate(path) {
    return this.absolute(path);
  }
}
