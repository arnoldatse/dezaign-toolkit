// The ports of the delivery beyond the shared ones (toolkit/tools/app/ports.mjs: ProjectFiles, PackageFiles, TempFolders, ProcessRunner,
// Prompt, Output, Clock). The changes of the journal and the open comments the delivery asks about come from the use cases of their
// features (ReadChangesUseCase, ListCommentsUseCase), injected by the constructor. Types only (JSDoc).

/**
 * The fingerprint of a file, as the baselines (design/.delivery/<part>.json) hold it.
 *
 * @typedef {object} Fingerprint
 * @property {(input: string | Uint8Array) => string} sha1 the SHA-1 of the text (as UTF-8) or of the bytes, in lower-case hexadecimal
 */

/**
 * The check of the design that a delivery runs first (what `npm run check` says). It stays a port because 0.1.x ran the check as a
 * child process (`check.mjs`: its exit code and what it printed); an adapter may as well call CheckDesignUseCase and print its lines.
 *
 * @typedef {object} DesignChecker
 * @property {() => Promise<{ passed: boolean, output: string }>} run runs the check of the design; `output` is what it printed (the
 *   lines that start with `error` are the errors)
 */

/**
 * Where a repository written as a path in design.json "delivery" is on this machine.
 *
 * @typedef {object} RepositoryResolver
 * @property {(repository: string) => string} resolve the absolute path of a local repository given relative to the repository this
 *   design belongs to (an absolute path stays as it is); git takes URLs as they are, so only local paths come here
 */

export {};
