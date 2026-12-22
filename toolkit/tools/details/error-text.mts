// The text a route or a command gives for an error. It is the message of the error, except where the users of 0.1.x got the
// system's own text for a file that is not there (absolute path included): the use cases say `file-missing`, this gives that
// text back.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DesignError } from '../core/errors.mjs';
import type { FileMissingParams } from '../core/errors.mjs';

/** What reading the file fails with (the text 0.1.x answered), else the error's own message. */
const systemText = (path: string, error: Error) => readFile(path).then(() => error.message, (failure: Error) => failure.message);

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
  return systemText(file ?? join(content, path), error);
}
