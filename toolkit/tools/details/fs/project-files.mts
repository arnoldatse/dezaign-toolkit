// The ProjectFiles port (app/ports.mts) on the file system: the DesignFiles adapter plus bytes and `locate`, with the two stricter
// answers of that port (a folder removal refuses a file, a move refuses a taken target).
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { FsDesignFiles, noSuchFile, nothingThere } from './design-files.mjs';
import type { ProjectFiles } from '../../app/ports.mjs';

const refusal = (code: string, text: string) => Object.assign(new Error(`${code}: ${text}`), { code });

export class FsProjectFiles extends FsDesignFiles implements ProjectFiles {
  async readBytes(path: string): Promise<Uint8Array | null> {
    const bytes = await readFile(this.absolute(path)).catch(noSuchFile);
    return bytes && new Uint8Array(bytes);
  }

  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    await writeFile(this.absolute(path), bytes);
  }

  override async removeFolder(path: string): Promise<void> {
    const target = this.absolute(path);
    const info = await lstat(target).catch(nothingThere(null));
    if (info?.isFile()) throw refusal('ENOTDIR', `not a directory, rm '${target}'`);
    await super.removeFolder(path);
  }

  override async move(from: string, to: string): Promise<void> {
    const [source, target] = [this.absolute(from), this.absolute(to)];
    if (await lstat(target).catch(nothingThere(null))) throw refusal('EEXIST', `file already exists, rename '${source}' -> '${target}'`);
    await super.move(from, to);
  }

  locate(path: string): string {
    return this.absolute(path);
  }
}
