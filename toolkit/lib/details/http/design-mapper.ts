// What /__spaces describes, as the front-end reads it: a space and its files.
import type { DescribedSpace as DescribedSpaceAnswer } from '../../../tools/app/spaces/use-cases.mjs';
import type { DescribedSpace } from '../../app/design/ports.js';

export const toDescribedSpace = ({ id, files }: DescribedSpaceAnswer): DescribedSpace => ({ id, files });
