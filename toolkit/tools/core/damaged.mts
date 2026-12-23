// Text damaged on its way here: what is not UTF-8 is decoded with U+FFFD in place of each wrong byte, and a screen or a program
// that was given such a text sends the character back. It is never stripped: a text is kept or refused as it is.
import { textDamagedError } from './errors.mjs';

/** Whether a text holds U+FFFD. */
export const isDamaged = (text: string) => text.includes('\uFFFD');

/**
 * An error when the text that replaces `current` is damaged and `current` is not: the screen was given the file before it was
 * saved as UTF-8. A file that already holds the character can still be edited, and a new value (no `current`) passes.
 * @param path the file that holds the value
 * @param current the value replaced (a whole file, or the one field edited), not checked; null or undefined when there is none
 */
export function checkNotDamaged(path: string, next: string, current: unknown) {
  if (current === null || current === undefined) return;
  if (isDamaged(next) && !isDamaged(String(current))) throw textDamagedError(path);
}
