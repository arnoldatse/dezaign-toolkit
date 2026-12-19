// The ports of the app layer: what a use case needs from the outside, named by what it needs (ADR-0001 D6). Types only (JSDoc):
// the adapters are in toolkit/tools/details/, the in-memory fakes of the tests in tests/app/helpers/. A use case never reads the
// environment, the clock or the file system itself.

/**
 * The files of the design (design.json, comments.json, ui/, architecture/, documents/), by path relative to the design folder.
 *
 * A path is written with `/`, has no leading slash, no empty segment, no `.`, no `..` and no backslash ("ui/tokens/tokens.css");
 * the root of the design is ''. An adapter refuses a path that is not of that form (ADR-0001 D6: every path is confined to the
 * design folder; the confinement is lexical, as in 0.1.x). The port mirrors the file system on purpose, because behavior is
 * unchanged from 0.1.x: `write` does not create a missing folder (a write into a folder that does not exist rejects), and a
 * missing file or folder is not an error for `read`, `list`, `kind`, `removeFile` and `removeFolder`, and `read` of a folder
 * gives null like a missing file (0.1.x either fell back to a default or failed with the raw file system text, which a port cannot
 * carry), and `list` of a file gives [] like a missing folder (0.1.x: readdir(...).catch(() => [])). What the file system refuses stays refused: `makeFolder` over a file, `write` over a folder,
 * `removeFile` of a folder and `move` of something that is not there all reject. `list` gives no order: a caller that needs one sorts.
 *
 * @typedef {object} DesignFiles
 * @property {(path: string) => Promise<string | null>} read the text of a file (UTF-8), or null when there is no such file
 * @property {(path: string, text: string) => Promise<void>} write writes a file (its folder must exist, else it rejects)
 * @property {(path: string) => Promise<void>} makeFolder makes a folder and the folders above it (nothing when it exists)
 * @property {(path: string) => Promise<{ name: string, folder: boolean }[]>} list what a folder holds (no recursion, no order), [] when it does not exist
 * @property {(path: string) => Promise<'file' | 'folder' | null>} kind what the path is, or null when nothing is there
 * @property {(path: string) => Promise<void>} removeFile removes a file (nothing when it does not exist; rejects when the path is a folder)
 * @property {(path: string) => Promise<void>} removeFolder removes a folder with everything in it (nothing when it does not exist)
 * @property {(from: string, to: string) => Promise<void>} move renames a file or a folder (the folder of `to` must exist, the source must exist)
 */

/**
 * The files of the toolkit itself that a use case reads (today the base shapes, shapes/*.svg), by path relative to the toolkit
 * folder, read-only. Same path grammar, same confinement and same answers as the reading part of DesignFiles.
 *
 * @typedef {Pick<DesignFiles, 'read' | 'list' | 'kind'>} ToolkitFiles
 */

/**
 * The clock (core never reads it: the date comes in as an argument, ADR-0001 D6).
 *
 * @typedef {object} Clock
 * @property {() => string} today today's date in UTC, "YYYY-MM-DD"
 * @property {() => number} now the current time in milliseconds since 1970
 */

export {};
