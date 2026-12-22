// The errors of the texts of the design (ADR-0001 D5): one factory per code; the code, the message and the params are those
// of 0.1.x (texts-store.mjs threw the message).
import { DesignError } from '../../core/errors.mjs';

export const textLanguageError = (lang: string) => new DesignError('text-language', `Not a language of the design: ${lang}`, { lang });
export const textNewKeyError = (key: string) => new DesignError('text-new-key', `Unknown text key: ${key} (an agent adds new keys)`, { key });
