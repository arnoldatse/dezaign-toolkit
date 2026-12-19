// The .gitkeep of the folders of the design (behavior of folders-store.mjs of 0.1.x): an empty folder keeps a .gitkeep so that
// git keeps it too, a folder something is written in loses it. Used by the folders, the documents, the wireframes and the diagrams.
import { pathIn } from './files.mjs';

/** Removes the .gitkeep of a folder something is written in. @param {import('../ports.mjs').DesignFiles} files */
export async function fillFolder(files, folder) {
  await files.removeFile(pathIn(folder, '.gitkeep'));
}

/**
 * A folder left empty keeps a .gitkeep (so that git keeps it); nothing at `root` or above it, nor when it is not a folder.
 * @param {import('../ports.mjs').DesignFiles} files
 */
export async function keepFolder(files, folder, root = null) {
  if (root && folder.length <= root.length) return;
  if ((await files.kind(folder)) !== 'folder') return;
  if (!(await files.list(folder)).length) await files.write(pathIn(folder, '.gitkeep'), '');
}
