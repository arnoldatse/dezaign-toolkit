// The error of the design rules: a code, its parameters and the message shown today (behavior of 0.1.x, plan DT-19 D7).
export class DesignError extends Error {
  readonly code: string;
  readonly params: Record<string, unknown>;

  /**
   * @param code a stable kebab-case code
   * @param message the exact text shown to the user
   */
  constructor(code: string, message: string, params: Record<string, unknown> = {}, options?: ErrorOptions) {
    super(message, options);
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

/**
 * The error of a file whose text is written back or copied into a written file and that is not UTF-8: writing that text would
 * damage it. `options.cause`: what the decoding failed with.
 */
export const fileNotUtf8Error = (path: string, options?: ErrorOptions) => new DesignError('file-not-utf8', `${path} is not UTF-8 text: save it as UTF-8 first`, { path }, options);

/**
 * The error of a JSON file that cannot be parsed. The file may hold private data, a password or a token: neither its text nor the parser's
 * message, which quotes it, is ever shown; the parser's error is only the cause.
 */
export const fileNotJsonError = (path: string, cause: SyntaxError) => new DesignError('file-not-json', `${path} is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.`, { path }, { cause });

/** The error of a damaged text (core/damaged.mts) that would replace a saved one that is not. */
export const textDamagedError = (path: string) => new DesignError('text-damaged', `The new text for ${path} holds damaged characters (U+FFFD) and the saved one does not: reload the page, then make your changes again`, { path });

/** The error of a TypeScript source longer than the server compiles (core/scripts.mts `MAX_SOURCE_LENGTH`). */
export const sourceTooLargeError = () => new DesignError('source-too-large', 'The source is longer than 5 000 000 characters: it is not compiled');
