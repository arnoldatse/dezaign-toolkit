// The errors of the wireframes of the design (ADR-0001 D5): one factory per code; the code, the message and the params are those
// of 0.1.x (wireframes-store.mjs threw the message).
import { DesignError } from '../../core/errors.mjs';

export const wireframeExistsError = (id: string) => new DesignError('wireframe-exists', `${id} already exists`, { id });
