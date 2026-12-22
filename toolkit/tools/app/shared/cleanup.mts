// Work followed by the clean-up it needs (a temporary folder removed, a server stopped, a browser closed), without a failing clean-up
// hiding what the work failed with. A feature imports this, never another feature (CR-13).

/** What the work ended with, as a clean-up gets it. */
export interface Outcome {
  failed: boolean;
  error?: unknown;
}

/** A clean-up; what it gives is awaited. */
export type Cleanup = (outcome: Outcome) => unknown;

/**
 * Runs `work`, then every clean-up in order, each one even when the one before it failed (a clean-up gets `{ failed, error }`: what
 * the work ended with, and may leave things as they are when it failed). What is thrown:
 * - the work failed and every clean-up worked: the error of the work, as it is;
 * - the work worked and one clean-up failed: that error; several failed: an AggregateError of them;
 * - both failed: an AggregateError of the error of the work first, then the clean-ups', with the message of the first.
 */
export async function withCleanup<T>(work: () => Promise<T>, cleanups: Cleanup[]): Promise<T> {
  let result: T | undefined;
  let failed = false;
  let error: unknown;
  try {
    result = await work();
  } catch (thrown) {
    failed = true;
    error = thrown;
  }
  const cleanupErrors: unknown[] = [];
  for (const cleanup of cleanups) {
    try {
      await cleanup({ failed, error });
    } catch (thrown) {
      cleanupErrors.push(thrown);
    }
  }
  const all = failed ? [error, ...cleanupErrors] : cleanupErrors;
  // `as`: with no error the work has given its result
  if (!all.length) return result as T;
  if (all.length === 1) throw all[0];
  throw new AggregateError(all, String((all[0] as Partial<Error> | null | undefined)?.message ?? all[0]));
}
