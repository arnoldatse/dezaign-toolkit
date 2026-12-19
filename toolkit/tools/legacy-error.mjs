// Temporary (plan DT-19, strangler order): the stores keep throwing the plain Error of 0.1.x, whose crash text the characterization
// tests pin. The core throws DesignError; this turns it back at the store boundary. Deleted with the stores in unit 3b, when the
// commands and the routes catch DesignError themselves.
import { DesignError } from './core/errors.mjs';

/** Runs `action`; a DesignError it throws is rethrown as a plain Error with the same message. */
export function legacy(action) {
  try {
    return action();
  } catch (error) {
    throw error instanceof DesignError ? new Error(error.message) : error;
  }
}

/** The plain Error that stands for a DesignError (for a store that throws an error it just built). */
export const toLegacy = (error) => new Error(error.message);
