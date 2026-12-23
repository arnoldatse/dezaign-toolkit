// Asserts that a use case rejects with a DesignError of this code, message and params (CR-03: exact literals; CR-10: the params
// are the future error keys, ADR-0001 D7). `action` is a function that returns the promise (or throws).
import assert from 'node:assert/strict';
import { DesignError } from '../../../dist/toolkit/tools/core/errors.mjs';

export async function refusedLater(action: () => unknown, code: string, message: string, params: Record<string, unknown> = {}): Promise<void> {
  await assert.rejects(async () => action(), (error) => {
    assert.equal(error instanceof DesignError, true);
    assert.deepEqual({ code: (error as DesignError).code, message: (error as DesignError).message, params: (error as DesignError).params }, { code, message, params });
    return true;
  });
}

/** Asserts the refusal of a file that is not JSON: code, message and params, so that nothing of the file's text is in them. */
export const refusedNotJson = (action: () => unknown, path: string) =>
  refusedLater(action, 'file-not-json', `${path} is not valid JSON: correct it, or restore it from git. Its text is not shown: it may hold private data, such as a password or a token.`, { path });
