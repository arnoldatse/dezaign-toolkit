// The ports of the app layer: what a use case needs from the outside, named by what it needs (ADR-0001 D6). Types only (JSDoc):
// the adapters are in toolkit/tools/details/, the in-memory fakes of the tests in tests/app/helpers/. A use case never reads the
// environment, the clock or the file system itself.

/**
 * The files of the design (design.json, comments.json, ui/, architecture/, documents/), by path relative to the design folder,
 * written with `/` and no leading slash ("ui/tokens/tokens.css"). It mirrors the file system on purpose: behavior is unchanged
 * from 0.1.x, so `write` does not create a missing folder (a write into a folder that does not exist fails, as it did), and a
 * missing file or folder is not an error for `read`, `list` and `kind`.
 *
 * @typedef {object} DesignFiles
 * @property {(path: string) => Promise<string | null>} read the text of a file (UTF-8), or null when there is no such file
 * @property {(path: string, text: string) => Promise<void>} write writes a file (its folder must exist, else it rejects)
 * @property {(path: string) => Promise<void>} makeFolder makes a folder and the folders above it (nothing when it exists)
 * @property {(path: string) => Promise<{ name: string, folder: boolean }[]>} list what a folder holds (no recursion), [] when it does not exist
 * @property {(path: string) => Promise<'file' | 'folder' | null>} kind what the path is, or null when nothing is there
 * @property {(path: string) => Promise<void>} remove removes a file or a folder with everything in it (nothing when it does not exist)
 * @property {(from: string, to: string) => Promise<void>} move renames a file or a folder (the folder of `to` must exist)
 */

/**
 * The toolkit's own files (the folder toolkit/: the base shapes of the diagrams, shapes/*.svg), read-only, by path relative to the
 * toolkit folder, written with `/` and no leading slash ("shapes/rect.svg"). A missing file or folder is not an error.
 *
 * @typedef {object} ToolkitFiles
 * @property {(path: string) => Promise<string | null>} read the text of a file (UTF-8), or null when there is no such file
 * @property {(path: string) => Promise<{ name: string, folder: boolean }[]>} list what a folder holds (no recursion), [] when it does not exist
 * @property {(path: string) => Promise<'file' | 'folder' | null>} kind what the path is, or null when nothing is there
 */

/**
 * The clock (core never reads it: the date comes in as an argument, ADR-0001 D6).
 *
 * @typedef {object} Clock
 * @property {() => string} today today's date in UTC, "YYYY-MM-DD"
 * @property {() => number} now the current time in milliseconds since 1970
 */

export {};
