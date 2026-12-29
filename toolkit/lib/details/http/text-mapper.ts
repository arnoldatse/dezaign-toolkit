// What GET /__texts answers about a key: its forms, the languages, the texts and the files that use it.
import type { TextReading as TextReadingAnswer } from '../../../tools/app/texts/use-cases.mjs';
import type { TextReading } from '../../app/edit/ports.js';

export const toTextReading = ({ forms, languages, values, uses }: TextReadingAnswer): TextReading => ({ forms, languages, values, uses });
