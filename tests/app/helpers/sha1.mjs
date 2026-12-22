// The Fingerprint port of the delivery, for the tests: the real SHA-1 of the text (UTF-8) or of the bytes, as the baselines of 0.1.x hold.
import { createHash } from 'node:crypto';

export const sha1 = (input) => createHash('sha1').update(input).digest('hex');
