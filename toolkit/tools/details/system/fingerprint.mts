// The Fingerprint port (app/deliver/ports.mts): SHA-1, as the baselines of the delivery have held it since 0.1.x.
import { createHash } from 'node:crypto';
import type { Fingerprint } from '../../app/deliver/ports.mjs';

export const sha1Fingerprint: Fingerprint = Object.freeze({ sha1: (input: string | Uint8Array) => createHash('sha1').update(input).digest('hex') });
