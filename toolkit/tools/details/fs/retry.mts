// An action the system refuses for a moment, because another program (an editor, an antivirus) holds a file, is tried again.

export const BUSY_CODES: readonly string[] = Object.freeze(['EPERM', 'EBUSY', 'EACCES']);

export const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? '';

/**
 * Runs `action`, and again after each wait while it fails with one of `codes`; then once more, whose error is thrown.
 * @param waits the milliseconds before each new try: their sum bounds the time spent waiting
 */
export async function retrying(action: () => Promise<void>, codes: readonly string[], waits: readonly number[]): Promise<void> {
  for (const wait of waits) {
    try {
      return await action();
    } catch (error) {
      if (!codes.includes(codeOf(error))) throw error;
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return action();
}
