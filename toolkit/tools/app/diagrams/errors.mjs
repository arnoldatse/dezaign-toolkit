// The errors of the architecture diagrams (ADR-0001 D5): one factory per code; the code, the message and the params are those
// of 0.1.x (diagrams-store.mjs threw the message).
import { DesignError } from '../../core/errors.mjs';

export const diagramExistsError = (id) => new DesignError('diagram-exists', `${id} already exists`, { id });
