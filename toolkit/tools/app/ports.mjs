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
 * `read` and `kind` follow symbolic links as `fs.stat` does (a link to a folder is a folder); `list` marks an entry as a folder
 * only for a real folder, never for a symbolic link, so that a walk never loops.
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

/**
 * The files of a folder tree that is not the design folder: the repository a command works on (`init`, `adopt`, `skills`), the folder
 * of the package that holds the toolkit (its `content/`, `.agents/`, `toolkit/`), a temporary clone, or the design folder itself when
 * a command also needs bytes. The root is the adapter's, the paths are the grammar of DesignFiles (relative, `/`, no empty segment,
 * no `.`, no `..`, no backslash; the root is '') and the answers are the same (a missing file is null, `list` of a missing folder or
 * of a file is [], `write` and `writeBytes` do not make the folder above, `removeFile` of a folder rejects, `kind` tells what is
 * there). Files may be binary: the `Bytes` methods do not touch the content, the text ones read and write UTF-8 (a byte order mark
 * stays in the text, nothing is converted).
 *
 * Known limits of the port (0.1.x behavior): `kind`, `read` and `readBytes` follow symbolic links as `fs.stat` does (a link to a
 * folder is a folder); `list` marks an entry as a folder only for a real folder and reports a link as a file (whether a link may
 * leave the root is the 0.2.0 symlink ticket); `writeBytes` does not keep the mode of the file it copies (0.1.x `fs.cp` did; no tracked file of the package is executable);
 * a file whose name holds a backslash cannot be reached, the path grammar refuses it.
 *
 * @typedef {object} ProjectFiles
 * @property {(path: string) => Promise<string | null>} read the text of a file, or null when there is no such file (a folder gives null)
 * @property {(path: string) => Promise<Uint8Array | null>} readBytes the bytes of a file, or null when there is no such file (a folder gives null)
 * @property {(path: string, text: string) => Promise<void>} write writes a text (its folder must exist, else it rejects)
 * @property {(path: string, bytes: Uint8Array) => Promise<void>} writeBytes writes the bytes of a file (its folder must exist, else it rejects)
 * @property {(path: string) => Promise<void>} makeFolder makes a folder and the folders above it (nothing when it exists; rejects over a file)
 * @property {(path: string) => Promise<{ name: string, folder: boolean }[]>} list what a folder holds (no recursion, no order), [] when it does not exist
 * @property {(path: string) => Promise<'file' | 'folder' | null>} kind what the path is, or null when nothing is there
 * @property {(path: string) => Promise<void>} removeFile removes a file (nothing when it does not exist; rejects when the path is a folder)
 * @property {(path: string) => Promise<void>} removeFolder removes a folder with everything in it (nothing when it does not exist; rejects when the path is a file: the caller asks `kind` first)
 * @property {(from: string, to: string) => Promise<void>} move renames a file or a folder inside this root (the source must exist, the folder of `to` must exist, `to` must not)
 * @property {(path: string) => string} locate the path as the platform writes it, absolute, for a program's working folder or a message to the user ('' is the root; no check that it exists)
 */

/**
 * The files of the package that holds the toolkit (a command reads the template, the skills and the agents it ships; the toolkit part
 * of a delivery also writes there when it pulls). The same grammar and answers as ProjectFiles; the root is the folder that holds `toolkit/`.
 *
 * @typedef {ProjectFiles} PackageFiles
 */

/**
 * Temporary folders, made empty in the place the system keeps for them, one per call. The use case that makes one removes it (or, as
 * 0.1.x did on a refusal, leaves it).
 *
 * @typedef {object} TempFolders
 * @property {(prefix: string) => Promise<{ files: ProjectFiles, remove: () => Promise<void> }>} make makes a folder whose name starts
 *   with `prefix`; `files` is rooted in it; `remove` removes it with everything in it (nothing when it is gone)
 */

/**
 * Runs a program and waits for it. The program is a name or a path and the arguments are an array: never a shell string, so nothing
 * is quoted, split or expanded (the adapter finds a program the way the platform does, for example npm on Windows, and never
 * through a shell that would read the characters of a title or a body: `& | " % ^`).
 *
 * Streams: without `show` the program's standard input is empty and already closed (it can never wait for an answer); with `show`
 * the terminal is inherited (the user sees and answers). `stdout` and `stderr` are bounded by the adapter: a program that writes
 * more ends with `status` null and an `error` saying the output overflowed (the text read so far is kept). There is NO timeout, on
 * purpose (0.1.x had none: a program that asks for credentials is the user's to answer or to stop).
 *
 * `run` resolves whether the program ran or not: `status` is its exit code, or null when it did not start (no such program, not
 * executable) or was killed, and then `error` tells why ("spawn gh ENOENT"); `stdout` and `stderr` are UTF-8 texts, '' when there is
 * nothing. With `show` the program's own output goes straight to the user's console and `stdout` and `stderr` are ''. It rejects only
 * for a failure of the adapter itself, never for a program that failed.
 *
 * @typedef {object} ProcessRunner
 * @property {(command: string, args: string[], options?: { cwd?: string, show?: boolean }) => Promise<{ status: number | null, stdout: string, stderr: string, error?: string }>} run
 *   `cwd` is an absolute folder (the current one when left out)
 */

/**
 * The questions of a command. `interactive` tells whether anybody can answer (a terminal): a command that must not ask when nobody
 * can, as `init` and `deliver` of 0.1.x, reads it first and never calls `ask` then.
 *
 * @typedef {object} Prompt
 * @property {boolean} interactive
 * @property {(question: string) => Promise<string>} ask writes the question as given (no space nor newline added), waits for a line and
 *   resolves it without its newline; resolves '' when the input ends with no answer
 */

/**
 * Where a command says what it does, line by line, as it goes: the lines written before a failure are written all the same.
 *
 * @typedef {object} Output
 * @property {(text: string) => void} write writes the text and a newline (the text may hold newlines of its own)
 */

/**
 * When the files of the design were last changed (the check compares the times of the pictures and of the files they show, the list
 * of the documents shows the day of each one).
 *
 * @typedef {object} FileTimes
 * @property {(path: string) => Promise<number | null>} modifiedAt the time a file of the design (path relative to the design
 *   folder, same grammar and confinement as DesignFiles) was last changed, in milliseconds since 1970 (fractions kept), or null
 *   when there is no such file
 */

/**
 * The design's own server, on a free port chosen by the system, so that two designs can be shot at the same time.
 *
 * @typedef {object} PreviewServer
 * @property {() => Promise<{ url: string, stop: () => Promise<void> }>} start starts the server; `url` is its origin without a
 *   trailing slash ("http://localhost:51234"); `stop()` stops it (it resolves when it is stopped)
 */

/**
 * What a launched browser offers every feature: to be closed. A feature narrows it with what it asks of its pages (shoot/ports.mjs,
 * anchors/ports.mjs); the order of start, launch and close is in shared/preview.mjs.
 *
 * @typedef {object} BrowserSession
 * @property {() => Promise<void>} close closes the browser and its pages
 */

/**
 * The browser of the commands: playwright-core drives the executable in DESIGN_BROWSER, else the installed Chrome, else Edge, with
 * no download (the adapter's business). `launch` rejects with the `browser-missing` error (core/browser.mjs) when none is found.
 *
 * @template {BrowserSession} Session
 * @typedef {object} Browser
 * @property {() => Promise<Session>} launch
 */

export {};
