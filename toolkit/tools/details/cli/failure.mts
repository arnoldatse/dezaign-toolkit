// How a command fails, as 0.1.x did: an error of the design rules is thrown on as a plain Error with its message (the crash
// text of the command; for a file that must be there and is not, the text of the system's error, without its `code`, `errno`,
// `syscall` and `path`); any other error as it is. An AggregateError (the work and its clean-up both failed,
// app/shared/cleanup.mts) is its first error: the work's; each further one is said on its own line of the standard error.
import { DesignError } from '../../core/errors.mjs';
import { errorText } from '../error-text.mjs';

/** The error of the work behind what a use case threw (a clean-up around a clean-up nests the AggregateErrors). */
export const workError = (error: unknown): unknown => (error instanceof AggregateError ? workError(error.errors[0]) : error);

/** Writes one line per error that came with the work's (a clean-up that failed too). */
export function writeFurtherErrors(error: unknown, write: (line: string) => void): void {
  if (!(error instanceof AggregateError)) return;
  const [first, ...further] = error.errors;
  writeFurtherErrors(first, write);
  // `as`: what a clean-up throws has a message
  for (const other of further) write(`clean-up also failed: ${(other as Error).message}`);
}

/** The error a command ends on. `content` is the absolute design folder. */
export async function failureOf(content: string, error: unknown): Promise<unknown> {
  const cause = workError(error);
  return cause instanceof DesignError ? new Error(await errorText(content, cause)) : cause;
}

/**
 * Runs `command` and ends it on the error of 0.1.x. `write` writes a line of the standard error.
 */
export async function runCommand<T>(content: string, command: () => Promise<T>, write: (line: string) => void = (line) => process.stderr.write(`${line}\n`)): Promise<T> {
  try {
    return await command();
  } catch (error) {
    writeFurtherErrors(error, write);
    throw await failureOf(content, error);
  }
}
