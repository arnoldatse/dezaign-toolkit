// The errors of the documents of the design (ADR-0001 D5): one factory per code; the code, the message and the params are those
// of 0.1.x (documents-store.mjs threw the message).
import { DesignError } from '../../core/errors.mjs';

export const documentExistsError = (path: string) => new DesignError('document-exists', `${path} already exists`, { path });
