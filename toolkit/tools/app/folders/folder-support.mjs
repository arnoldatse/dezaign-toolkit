// What the use cases of the folders, the documents, the wireframes and the diagrams share about the files of the design
// (behavior of folders-store.mjs of 0.1.x): an empty folder keeps a .gitkeep so that git keeps it too, a folder something is
// written in loses it; the walk of a folder; the read of a file that must be there. Paths are relative to the design folder,
// with `/` (the DesignFiles port).
export { readExisting } from '../shared/files.mjs';

/** The folder a path is in ('' for a path at the root of the design). */
export const parentOf = (path) => path.split('/').slice(0, -1).join('/');

/** A path inside a folder ('' is the root of the design). */
export const pathIn = (folder, name) => (folder ? `${folder}/${name}` : name);


/** Removes the .gitkeep of a folder something is written in. */
export async function fillFolder(files, folder) {
  await files.remove(pathIn(folder, '.gitkeep'));
}

/** A folder left empty keeps a .gitkeep (so that git keeps it); nothing at `root` or above it, nor when it is not a folder. */
export async function keepFolder(files, folder, root = null) {
  if (root && folder.length <= root.length) return;
  if ((await files.kind(folder)) !== 'folder') return;
  if (!(await files.list(folder)).length) await files.write(pathIn(folder, '.gitkeep'), '');
}

/** Every file below a folder (at any depth), as paths relative to the design; [] when the folder does not exist. */
export async function filesUnder(files, folder) {
  const out = [];
  for (const entry of await files.list(folder)) {
    const path = pathIn(folder, entry.name);
    if (entry.folder) out.push(...(await filesUnder(files, path)));
    else out.push(path);
  }
  return out;
}

/** Every folder below a folder, as paths relative to it, each one before the folders it holds, in alphabetical order. */
export async function foldersUnder(files, base, prefix = '') {
  const entries = (await files.list(prefix ? pathIn(base, prefix) : base)).filter((entry) => entry.folder).sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push(path, ...(await foldersUnder(files, base, path)));
  }
  return out;
}
