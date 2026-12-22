// The error of the design rules: a code, its parameters and the message shown today (behavior of 0.1.x, plan DT-19 D7).
export class DesignError extends Error {
  /**
   * @param {string} code a stable kebab-case code
   * @param {string} message the exact text shown to the user
   * @param {Record<string, unknown>} [params]
   */
  constructor(code, message, params = {}) {
    super(message);
    this.name = 'DesignError';
    this.code = code;
    this.params = params;
  }
}

/**
 * The error of a file that must be there and is not (0.1.x let the file system error out with an absolute path).
 * @param {string} path the file that is not there
 * @param {{ to?: string, file?: string }} [extra] `to`: where the file was being moved, when the error is that of a move;
 *   `file`: the absolute path of the file, when it is not below the design folder
 */
export const fileMissingError = (path, extra = {}) => new DesignError('file-missing', `No such file: ${path}`, { path, ...extra });
