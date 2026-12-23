// The ProjectFiles port (app/ports.mts) on the file system: the DesignFiles adapter plus bytes and `locate`, with the two stricter
// answers of that port (a folder removal refuses a file, a move refuses a taken target). It is also the PrivateFiles port of a
// delivery (app/deliver/ports.mts), so that a secret is written under the same confinement.
import { lstat, open, readFile, writeFile } from 'node:fs/promises';
import { FsDesignFiles, noSuchFile, nothingThere, pathNotAllowed } from './design-files.mjs';
import type { PrivateFiles } from '../../app/deliver/ports.mjs';
import type { ProjectFiles } from '../../app/ports.mjs';

// read and written by its owner; Windows keeps no such mode (the file has the rights of its folder)
const OWNER_ONLY = 0o600;

const refusal = (code: string, text: string) => Object.assign(new Error(`${code}: ${text}`), { code });

export class FsProjectFiles extends FsDesignFiles implements ProjectFiles, PrivateFiles {
  async readBytes(path: string): Promise<Uint8Array | null> {
    const target = await this.readablePath(path);
    const bytes = target === null ? null : await readFile(target).catch(noSuchFile);
    return bytes && new Uint8Array(bytes);
  }

  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    await writeFile(await this.writablePath(path), bytes);
  }

  // Written in place, never through a temporary file (replace-file.mts): a write that is killed would leave the secret under a
  // name that is not ignored. A link is refused, even one that stays in the folder: the secret would be in a file of another name,
  // which may be delivered. The mode is set before the text, also on a file that was there
  async writePrivate(path: string, text: string): Promise<void> {
    const target = await this.writablePath(path);
    if ((await lstat(target).catch(nothingThere(null)))?.isSymbolicLink()) throw pathNotAllowed(path);
    const file = await open(target, 'w', OWNER_ONLY);
    try {
      await file.chmod(OWNER_ONLY);
      await file.writeFile(text);
    } finally {
      await file.close();
    }
  }

  override async removeFolder(path: string): Promise<void> {
    const target = await this.entryPath(path);
    const info = await lstat(target).catch(nothingThere(null));
    if (info?.isFile()) throw refusal('ENOTDIR', `not a directory, rm '${target}'`);
    await super.removeFolder(path);
  }

  override async move(from: string, to: string): Promise<void> {
    const [source, target] = [await this.entryPath(from), await this.entryPath(to)];
    if (await lstat(target).catch(nothingThere(null))) throw refusal('EEXIST', `file already exists, rename '${source}' -> '${target}'`);
    await super.move(from, to);
  }

  locate(path: string): string {
    return this.absolute(path);
  }
}
