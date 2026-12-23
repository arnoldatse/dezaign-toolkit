// The errors of checking the types of a design: each is an error of the report, so a design is never said sound unchecked.
import { DesignError } from '../../core/errors.mjs';

// `options.cause`: what the checker failed with, for who reads the error in the process; never shown
export const typeCheckerMissingError = (options?: ErrorOptions) => new DesignError('type-checker-missing', 'TypeScript is not installed: the types are not checked, run npm install', {}, options);

export const typeCheckerSilentError = (options?: ErrorOptions) => new DesignError('type-checker-silent', 'TypeScript did not answer: the types are not checked, run the check again', {}, options);
