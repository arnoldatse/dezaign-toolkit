// Work followed by the clean-up it needs (a temporary folder removed, a server stopped, a browser closed), without a failing clean-up
// hiding what the work failed with. A feature imports this, never another feature (CR-13).

/**
 * Runs `work`, then every clean-up in order, each one even when the one before it failed (a clean-up gets `{ failed, error }`: what
 * the work ended with, and may leave things as they are when it failed). What is thrown:
 * - the work failed and every clean-up worked: the error of the work, as it is;
 * - the work worked and one clean-up failed: that error; several failed: an AggregateError of them;
 * - both failed: an AggregateError of the error of the work first, then the clean-ups', with the message of the first.
 * @template T
 * @param {() => Promise<T>} work
 * @param {((outcome: { failed: boolean, error?: unknown }) => Promise<void> | void)[]} cleanups
 * @returns {Promise<T>}
 */
export async function withCleanup(work, cleanups) {
  let result;
  let failed = false;
  let error;
  try {
    result = await work();
  } catch (thrown) {
    failed = true;
    error = thrown;
  }
  const cleanupErrors = [];
  for (const cleanup of cleanups) {
    try {
      await cleanup({ failed, error });
    } catch (thrown) {
      cleanupErrors.push(thrown);
    }
  }
  const all = failed ? [error, ...cleanupErrors] : cleanupErrors;
  if (!all.length) return result;
  if (all.length === 1) throw all[0];
  throw new AggregateError(all, String(all[0]?.message ?? all[0]));
}
