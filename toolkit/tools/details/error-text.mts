// The text a route or a command gives for an error. It is the message of the error, except where the users of 0.1.x got the
// system's own text for a file that is not there (absolute path included): the use cases say `file-missing`, this gives that
// text back.
import { open, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DesignError } from '../core/errors.mjs';
import { mayReach } from './fs/links.mjs';
import type { FileMissingParams } from '../core/errors.mjs';

// what reading a folder failed with in 0.1.x
const FOLDER_TEXT = 'EISDIR: illegal operation on a directory, read';

/**
 * What reading the file would fail with (the text 0.1.x answered), else the error's own message. Nothing is read: the file is
 * only opened and closed, and what is not a regular file is not opened (a pipe waits for ever, a device has no end).
 */
async function systemText(path: string, error: Error): Promise<string> {
  const info = await stat(path).catch(() => null);
  if (info?.isDirectory()) return FOLDER_TEXT;
  if (info && !info.isFile()) return error.message;
  return open(path).then((handle) => handle.close().then(() => error.message), (failure: Error) => failure.message);
}

// the folder a port located the file in: `file` without the segments of `path`
const rootOf = (file: string, path: string) => path.split('/').reduce((folder) => dirname(folder), file);

/**
 * @param content the absolute design folder
 * @param error a missing file of a move says where it was going (`params.to`): 0.1.x failed on the rename then; one that
 *   is not below the design folder (a clone, the package) says its absolute path (`params.file`)
 */
export async function errorText(content: string, error: Error): Promise<string> {
  if (!(error instanceof DesignError) || error.code !== 'file-missing') return error.message;
  // `as`: what fileMissingError puts in the params
  const { path, to, file } = error.params as Partial<FileMissingParams> & { path: string };
  if (to !== undefined) return `ENOENT: no such file or directory, rename '${join(content, path)}' -> '${join(content, to)}'`;
  const target = file ?? join(content, path);
  // a path the file ports do not reach is not looked at (a failure of this check says nothing either: an error answer never fails)
  const reached = await mayReach(file === undefined ? content : rootOf(file, path), target).catch(() => false);
  return reached ? systemText(target, error) : error.message;
}
