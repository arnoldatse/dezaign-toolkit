// The Fingerprint port (app/deliver/ports.mjs): SHA-1, as the baselines of the delivery have held it since 0.1.x.
import { createHash } from 'node:crypto';

/** @type {import('../../app/deliver/ports.mjs').Fingerprint} */
export const sha1Fingerprint = Object.freeze({ sha1: (input) => createHash('sha1').update(input).digest('hex') });
