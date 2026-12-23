// The ports of the delivery beyond the shared ones (toolkit/tools/app/ports.mts: ProjectFiles, PackageFiles, TempFolders, ProcessRunner,
// Prompt, Output, Clock). The changes of the journal and the open comments the delivery asks about come from the use cases of their
// features (ReadChangesUseCase, ListCommentsUseCase), injected by the constructor. Types only.

/** The fingerprint of a file, as the baselines (design/.delivery/<part>.json) hold it. */
export interface Fingerprint {
  /** the SHA-1 of the text (as UTF-8) or of the bytes, in lower-case hexadecimal */
  sha1: (input: string | Uint8Array) => string;
}

/** What the check of the design said; `output` is what it printed (the lines that start with `error` are the errors). */
export interface CheckOutcome {
  passed: boolean;
  output: string;
}

/**
 * The check of the design that a delivery runs first (what `npm run check` says). It stays a port because 0.1.x ran the check as a
 * child process (`check.mjs`: its exit code and what it printed); an adapter may as well call CheckDesignUseCase and print its lines.
 */
export interface DesignChecker {
  run: () => Promise<CheckOutcome>;
}

/** The files of the design folder that hold a secret (the credentials the person accepted to save), by the path grammar of DesignFiles. */
export interface PrivateFiles {
  /**
   * writes a text in a file only its owner can read, where the system allows it, also over a file others could read (its folder
   * must exist). A refusal of the system rejects with an error that has its `code`; a path that is not allowed rejects as in
   * DesignFiles, and so does a path that is a symbolic link, wherever it leads (the text is never in a file of another name)
   */
  writePrivate: (path: string, text: string) => Promise<void>;
}

/** Where a repository written as a path in design.json "delivery" is on this machine. */
export interface RepositoryResolver {
  /**
   * the absolute path of a local repository given relative to the repository this design belongs to (an absolute path stays as
   * it is); git takes URLs as they are, so only local paths come here
   */
  resolve: (repository: string) => string;
}
