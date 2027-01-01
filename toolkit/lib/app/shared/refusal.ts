// A write the server may refuse: the refusal is said, once, under the key the screen gives.
import { RefusedError } from './errors.js';
import type { Notifier } from './ports.js';

/**
 * What the write gives, in `value` (a write may give nothing), or null once its refusal is said. Another failure reaches
 * the caller: a server that cannot be reached is not said (DT-127, DT-134).
 */
export async function unlessRefused<Value>(write: () => Promise<Value>, notifier: Notifier, key: string): Promise<{ value: Value } | null> {
  try {
    return { value: await write() };
  } catch (error) {
    if (!(error instanceof RefusedError)) throw error;
    notifier.say({ key, params: { error: error.message }, tone: 'danger' });
    return null;
  }
}
