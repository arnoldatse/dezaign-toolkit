// The text a route answers for an error. It is the message of the error, except where the clients of 0.1.x got the system's own
// text for a file that is not there (absolute path included): the use cases say `file-missing`, the route gives that text back.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DesignError } from '../../core/errors.mjs';

/** What reading the file fails with (the text 0.1.x answered), else the error's own message. */
const systemText = (path, error) => readFile(path).then(() => error.message, (failure) => failure.message);

/**
 * @param {string} content the absolute design folder
 * @param {Error} error a missing file of a move says where it was going (`params.to`): 0.1.x failed on the rename then
 */
export async function errorText(content, error) {
  if (!(error instanceof DesignError) || error.code !== 'file-missing') return error.message;
  const { path, to } = error.params;
  if (to !== undefined) return `ENOENT: no such file or directory, rename '${join(content, path)}' -> '${join(content, to)}'`;
  return systemText(join(content, path), error);
}
