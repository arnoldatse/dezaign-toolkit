// The rows of the two canvas lists as what a document can show.
import type { DiagramRow } from '../../../tools/app/diagrams/use-cases.mjs';
import type { WireframeRow } from '../../../tools/app/wireframes/use-cases.mjs';
import type { EmbedChoice } from '../../app/documents/ports.js';

export const toDiagramChoice = ({ id, title }: DiagramRow): EmbedChoice => ({ kind: 'diagram', id, name: title });
export const toWireframeChoice = ({ id, title }: WireframeRow): EmbedChoice => ({ kind: 'wireframe', id, name: title });
