// What the use cases of every feature share about reading the files of the design (DesignFiles port, paths relative to the design).
import { fileMissingError } from '../../core/errors.mjs';

/** The text of a file that must be there, or the file-missing error (0.1.x let the file system error escape). */
export async function readExisting(files, path) {
  const text = await files.read(path);
  if (text === null) throw fileMissingError(path);
  return text;
}
