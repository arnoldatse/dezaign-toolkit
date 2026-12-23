// The ports of the app layer: what a use case needs from the outside, named by what it needs (ADR-0001 D6). Types only:
// the adapters are in toolkit/tools/details/, the in-memory fakes of the tests in tests/app/helpers/. A use case never reads the
// environment, the clock or the file system itself.
// The inputs of the use cases come from the command line and from the server: their types are not checked there, the rules of
// core check them.

/** An entry of a folder listing. */
export interface ListedEntry {
  name: string;
  folder: boolean;
}

/** What a path is, or null when nothing is there. */
export type PathKind = 'file' | 'folder' | null;

/**
 * The files of the design (design.json, comments.json, ui/, architecture/, documents/), by path relative to the design folder.
 *
 * A path is written with `/`, has no leading slash, no empty segment, no `.`, no `..` and no backslash ("ui/tokens/tokens.css");
 * the root of the design is ''. A path is at most 4096 characters. An adapter refuses a path that is not of that form (ADR-0001
 * D6: every path is confined to the design folder, symbolic links followed). A link that leads outside the folder, or nowhere,
 * and a path in git's own folder, named directly or reached through a link, are nothing there: `read` gives null, `kind` null
 * and `list` []; `write` and `makeFolder` reject ("Path not allowed: <path>"). `removeFile`, `removeFolder` and `move` act on a
 * link itself and reject only when the folder it is in is such a place (so `removeFolder('.git')` itself is not refused).
 * A private file, or one in a private folder (core isPrivateName), is such a place too for a path that does not name it: it is
 * reached only by its own name, never through a link of another name.
 * `write` over an existing file leaves its old content whole when it fails, as far as the system allows. The port mirrors the
 * file system on purpose, because behavior is
 * unchanged from 0.1.x: `write` does not create a missing folder (a write into a folder that does not exist rejects), and a
 * missing file or folder is not an error for `read`, `list`, `kind`, `removeFile` and `removeFolder`, and `read` of a folder
 * gives null like a missing file (0.1.x either fell back to a default or failed with the raw file system text, which a port cannot
 * carry), and `list` of a file gives [] like a missing folder (0.1.x: readdir(...).catch(() => [])). What the file system refuses stays refused: `makeFolder` over a file, `write` over a folder,
 * `removeFile` of a folder and `move` of something that is not there all reject. `list` gives no order: a caller that needs one sorts.
 * `read` and `kind` follow the symbolic links that stay inside the folder as `fs.stat` does (a link to a folder is a folder);
 * `list` marks an entry as a folder only for a real folder, never for a symbolic link, so that a walk never loops. An entry
 * listed as a file may therefore be nothing there for `read` and `kind` (a broken link, or one that leads outside) or a folder
 * for `kind` (and nothing for `read`).
 */
export interface DesignFiles {
  /** the text of a file (UTF-8), or null when there is no such file */
  read: (path: string) => Promise<string | null>;
  /**
   * the text of a file that is written back or copied into a written file, or that must be read exactly (a script compiled, a
   * file the check decodes as the server does, CR-80): as `read`, but rejects (file-not-utf8) bytes that
   * are not valid UTF-8, or that hold a NUL character (UTF-16 without a byte order mark): writing that text would damage it
   */
  readToEdit: (path: string) => Promise<string | null>;
  /** writes a file (its folder must exist, else it rejects) */
  write: (path: string, text: string) => Promise<void>;
  /** makes a folder and the folders above it (nothing when it exists) */
  makeFolder: (path: string) => Promise<void>;
  /** what a folder holds (no recursion, no order), [] when it does not exist */
  list: (path: string) => Promise<ListedEntry[]>;
  /** what the path is, or null when nothing is there */
  kind: (path: string) => Promise<PathKind>;
  /** removes a file (nothing when it does not exist; rejects when the path is a folder) */
  removeFile: (path: string) => Promise<void>;
  /** removes a folder with everything in it (nothing when it does not exist) */
  removeFolder: (path: string) => Promise<void>;
  /** renames a file or a folder (the folder of `to` must exist, the source must exist) */
  move: (from: string, to: string) => Promise<void>;
}

/** What a use case that reads or writes the design is given. */
export interface FilesPorts {
  files: DesignFiles;
}

/**
 * The files of the toolkit itself that a use case reads (the base shapes, shapes/*.svg, and the lib/ a design imports, for the type check), by path relative to the toolkit
 * folder, read-only. Same path grammar, same confinement and same answers as the reading part of DesignFiles.
 */
export type ToolkitFiles = Pick<DesignFiles, 'read' | 'list' | 'kind'>;

/** The clock (core never reads it: the date comes in as an argument, ADR-0001 D6). */
export interface Clock {
  /** today's date in UTC, "YYYY-MM-DD" */
  today: () => string;
  /** the current time in milliseconds since 1970 */
  now: () => number;
}

/** What a use case that also dates what it writes is given. */
export interface ClockPorts extends FilesPorts {
  clock: Clock;
}

/**
 * The files of a folder tree that is not the design folder: the repository a command works on (`init`, `adopt`, `skills`), the folder
 * of the package that holds the toolkit (its `content/`, `.agents/`, `toolkit/`), a temporary clone, or the design folder itself when
 * a command also needs bytes. The root is the adapter's, the paths are the grammar of DesignFiles (relative, `/`, no empty segment,
 * no `.`, no `..`, no backslash; the root is '') and the answers are the same (a missing file is null, `list` of a missing folder or
 * of a file is [], `write` and `writeBytes` do not make the folder above, `removeFile` of a folder rejects, `kind` tells what is
 * there). Files may be binary: the `Bytes` methods do not touch the content, the text ones read and write UTF-8 (a byte order mark
 * stays in the text, nothing is converted; only `readToEdit` refuses a file that is not UTF-8).
 *
 * Symbolic links: those of DesignFiles (`readBytes` and `writeBytes` as `read` and `write`), except for the repository `init`,
 * `adopt` and `skills` set up, which is the user's own: its links are followed wherever they lead, and git's folder is reached
 * there like any other.
 *
 * Known limits of the port: `writeBytes` does not keep the mode of the file it copies (0.1.x `fs.cp` did; no tracked file of the
 * package is executable);
 * a file whose name holds a backslash cannot be reached, the path grammar refuses it.
 */
export interface ProjectFiles {
  /** the text of a file, or null when there is no such file (a folder gives null) */
  read: (path: string) => Promise<string | null>;
  /** the text of a file that is written back or copied into a written file: as `DesignFiles.readToEdit` (UTF-8 only) */
  readToEdit: (path: string) => Promise<string | null>;
  /** the bytes of a file, or null when there is no such file (a folder gives null) */
  readBytes: (path: string) => Promise<Uint8Array | null>;
  /** writes a text (its folder must exist, else it rejects) */
  write: (path: string, text: string) => Promise<void>;
  /** writes the bytes of a file (its folder must exist, else it rejects) */
  writeBytes: (path: string, bytes: Uint8Array) => Promise<void>;
  /** makes a folder and the folders above it (nothing when it exists; rejects over a file) */
  makeFolder: (path: string) => Promise<void>;
  /** what a folder holds (no recursion, no order), [] when it does not exist */
  list: (path: string) => Promise<ListedEntry[]>;
  /** what the path is, or null when nothing is there */
  kind: (path: string) => Promise<PathKind>;
  /** removes a file (nothing when it does not exist; rejects when the path is a folder) */
  removeFile: (path: string) => Promise<void>;
  /** removes a folder with everything in it (nothing when it does not exist; rejects when the path is a file: the caller asks `kind` first) */
  removeFolder: (path: string) => Promise<void>;
  /** renames a file or a folder inside this root (the source must exist, the folder of `to` must exist, `to` must not) */
  move: (from: string, to: string) => Promise<void>;
  /** the path as the platform writes it, absolute, for a program's working folder or a message to the user ('' is the root; no check that it exists) */
  locate: (path: string) => string;
}

/**
 * The files of the package that holds the toolkit (a command reads the template, the skills and the agents it ships; the toolkit part
 * of a delivery also writes there when it pulls). The same grammar and answers as ProjectFiles; the root is the folder that holds `toolkit/`.
 */
export type PackageFiles = ProjectFiles;

/** A temporary folder: `files` is rooted in it; `remove` removes it with everything in it (nothing when it is gone). */
export interface TempFolder {
  files: ProjectFiles;
  remove: () => Promise<void>;
}

/**
 * Temporary folders, made empty in the place the system keeps for them, one per call. The use case that makes one removes it.
 */
export interface TempFolders {
  /** makes a folder whose name starts with `prefix` */
  make: (prefix: string) => Promise<TempFolder>;
}

export interface RunOptions {
  /** an absolute folder (the current one when left out) */
  cwd?: string;
  show?: boolean;
  /** variables added to the environment of this run only (they replace those of the same name); no other run sees them */
  env?: Readonly<Record<string, string>>;
}

/** What a program that was run gave. */
export interface ProcessResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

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
 */
export interface ProcessRunner {
  run: (command: string, args: string[], options?: RunOptions) => Promise<ProcessResult>;
}

/**
 * The questions of a command. `interactive` tells whether anybody can answer (a terminal): a command that must not ask when nobody
 * can, as `init` and `deliver` of 0.1.x, reads it first and never calls `ask` then.
 */
export interface Prompt {
  interactive: boolean;
  /** writes the question as given (no space nor newline added), waits for a line and resolves it without its newline; resolves '' when the input ends with no answer */
  ask: (question: string) => Promise<string>;
  /** as `ask`, for a secret: nothing of what is typed is shown */
  askSecret: (question: string) => Promise<string>;
}

/** Where a command says what it does, line by line, as it goes: the lines written before a failure are written all the same. */
export interface Output {
  /** writes the text and a newline (the text may hold newlines of its own) */
  write: (text: string) => void;
}

/**
 * When the files of the design were last changed (the check compares the times of the pictures and of the files they show, the list
 * of the documents shows the day of each one).
 */
export interface FileTimes {
  /**
   * the time a file of the design (path relative to the design folder, same grammar and confinement as DesignFiles) was last
   * changed, in milliseconds since 1970 (fractions kept), or null when there is no such file
   */
  modifiedAt: (path: string) => Promise<number | null>;
}

/** A started server: `url` is its origin without a trailing slash ("http://localhost:51234"); `stop()` resolves when it is stopped. */
export interface StartedServer {
  url: string;
  stop: () => Promise<void>;
}

/** The design's own server, on a free port chosen by the system, so that two designs can be shot at the same time. */
export interface PreviewServer {
  start: () => Promise<StartedServer>;
}

/**
 * What a launched browser offers every feature: to be closed. A feature narrows it with what it asks of its pages (shoot/ports.mts,
 * anchors/ports.mts); the order of start, launch and close is in shared/preview.mts.
 */
export interface BrowserSession {
  /** closes the browser and its pages */
  close: () => Promise<void>;
}

/**
 * The browser of the commands: playwright-core drives the executable in DESIGN_BROWSER, else the installed Chrome, else Edge, with
 * no download (the adapter's business). `launch` rejects with the `browser-missing` error (core/browser.mts) when none is found.
 */
export interface Browser<Session extends BrowserSession> {
  launch: () => Promise<Session>;
}
