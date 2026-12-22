// Writing a file that exists by replacing it: the text goes to a temporary file beside it, which takes its name, so that a
// write that fails (a full disk, a killed process) leaves the old content whole. Where replacing would change more than the
// content, or the system refuses it, the file is written directly, as 0.1.x did.
import { randomUUID } from 'node:crypto';
import { access, chmod, constants, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { temporaryName } from '../../core/layout.mjs';
import { BUSY_CODES, codeOf, retrying } from './retry.mjs';

const WAITS: readonly number[] = Object.freeze([20, 40, 60, 80]);
// a file system that has no such operation: waiting would not help
const UNSUPPORTED_CODES: readonly string[] = Object.freeze(['EXDEV', 'ENOTSUP', 'ENOSYS', 'EINVAL', 'UNKNOWN']);

/** What the write does to the file system, replaced by the tests to make it fail. */
export interface ReplaceIo {
  rename: (from: string, to: string) => Promise<void>;
  writeDirect: (path: string, text: string) => Promise<void>;
}

const writeText = (path: string, text: string) => writeFile(path, text, 'utf8');
const SYSTEM: ReplaceIo = Object.freeze({ rename, writeDirect: writeText });

/**
 * The file to replace and its mode, or null when it must be written directly: missing, not a regular file, known under other
 * names too (hard links) or read-only. The direct write then gives the error of 0.1.x, if any.
 */
async function replaceable(path: string) {
  try {
    // a link stays a link: the file it leads to is replaced
    const real = await realpath(path);
    const info = await stat(real);
    if (!info.isFile() || info.nlink > 1) return null;
    await access(real, constants.W_OK);
    return { real, mode: info.mode };
  } catch {
    return null;
  }
}

/** Writes a text (UTF-8) over a file, or makes it (its folder must exist). */
export async function replaceFile(path: string, text: string, io: Partial<ReplaceIo> = {}): Promise<void> {
  const { rename: renameFile, writeDirect } = { ...SYSTEM, ...io };
  const target = await replaceable(path);
  if (!target) return writeDirect(path, text);
  const temporary = join(dirname(target.real), temporaryName(basename(target.real), randomUUID()));
  // a temporary file that cannot be removed does not undo a write
  const discard = () => rm(temporary, { force: true }).catch(() => {});
  try {
    await writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
    await chmod(temporary, target.mode);
    await retrying(() => renameFile(temporary, target.real), BUSY_CODES, WAITS);
  } catch (error) {
    // first: the direct write may need the room the temporary file takes
    await discard();
    if (![...BUSY_CODES, ...UNSUPPORTED_CODES].includes(codeOf(error))) throw error;
    await writeDirect(path, text);
  }
}
