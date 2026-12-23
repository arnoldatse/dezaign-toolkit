// The errors of compiling a design's TypeScript (they are shown in the page, in the panel of the module served).
import { DesignError } from '../../core/errors.mjs';

// `options.cause`: what the compiler failed with, for who reads the error in the process; never shown
export const compilerMissingError = (options?: ErrorOptions) => new DesignError('compiler-missing', 'TypeScript is not installed: run npm install', {}, options);

export const compilerSilentError = (options?: ErrorOptions) => new DesignError('compiler-silent', 'TypeScript did not answer: load the page again', {}, options);

export const sourceTooLargeError = () => new DesignError('source-too-large', 'The source is longer than 5 000 000 characters: it is not compiled');
