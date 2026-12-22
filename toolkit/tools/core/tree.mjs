// Pure helpers shared by the rules that work on trees of paths and keys: whether a path is under a folder or a space, where a path
// goes when its folder is renamed, a dictionary with its keys in alphabetical order, the line ending of a text. No I/O.

/** Whether a path is the folder (or space) itself or under it. */
export const inside = (path, folder) => path === folder || path.startsWith(`${folder}/`);

/** The path once the folder `source` becomes `target` (a path outside `source` stays as it is). */
export const moved = (path, source, target) => (inside(path, source) ? target + path.slice(source.length) : path);

/** A dictionary with its keys in alphabetical order. */
export const sortedKeys = (value) => Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));

/** The line ending of a text: CRLF when it holds one, else LF (a file is written back with the line endings it had). */
export const newlineOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');
