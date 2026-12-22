// The error of the design rules: a code, its parameters and the message shown today (behavior of 0.1.x, plan DT-19 D7).
export class DesignError extends Error {
  readonly code: string;
  readonly params: Record<string, unknown>;

  /**
   * @param code a stable kebab-case code
   * @param message the exact text shown to the user
   */
  constructor(code: string, message: string, params: Record<string, unknown> = {}) {
    super(message);
    this.name = 'DesignError';
    this.code = code;
    this.params = params;
  }
}

/** The params of a `file-missing` error: the file, and where it is (see fileMissingError). */
export type FileMissingParams = { path: string; to?: string; file?: string };

/**
 * The error of a file that must be there and is not (0.1.x let the file system error out with an absolute path).
 * @param path the file that is not there
 * @param extra `to`: where the file was being moved, when the error is that of a move;
 *   `file`: the absolute path of the file, when it is not below the design folder
 */
export const fileMissingError = (path: string, extra: Omit<FileMissingParams, 'path'> = {}) => new DesignError('file-missing', `No such file: ${path}`, { path, ...extra });
